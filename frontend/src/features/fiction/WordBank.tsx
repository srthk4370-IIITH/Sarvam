import { AnimatePresence, motion } from "motion/react";
import { Check, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi } from "@/lib/api-fiction";
import { Count, Ticks } from "@/ui/fx";
import { Block, Button, Empty, ErrorLine, Kicker, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { readingLanguage, target } from "../you/common";

/** C6: kept words come back on a spaced deck (recall, then flip). No scores. */
export default function WordBank(props: Partial<FeatureProps>) {
  // Today mounts this with no book: fall back to the one read last
  const { bookId } = target(props.bookId ?? "", 0);
  const { language = readingLanguage(), selection, onJump } = props;
  const state = useLoad(() => fictionApi.words(bookId), [bookId]);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [now] = useState(() => Date.now() / 1000);

  if (!bookId) return <Empty>Start a book and the words you keep come back here.</Empty>;
  return (
    <div className="space-y-4">
    {selection && <NewWord bookId={bookId} word={selection.text} position={selection.position} language={language} onKept={state.reload} />}
    <Loaded state={state} label="opening your word bank…">
      {(d) => {
        const due = d.words.filter((w) => w.due <= now);
        const card = due[0];
        async function grade(remembered: boolean) {
          if (!card || busy) return;
          setBusy(true);
          setErr("");
          try {
            const r = await fictionApi.reviewWord(bookId, card.id, remembered);
            // "again soon" goes to the back of the pile
            const rest = d.words.filter((w) => w.id !== card.id);
            state.setData({ ...d, words: [...rest, { ...card, level: r.level, due: now + r.next_in_days * 86400 }] });
            setFlipped(false);
          } catch (e) {
            setErr(errorText(e));
          } finally {
            setBusy(false);
          }
        }
        async function remove(id: string) {
          try {
            await fictionApi.deleteWord(bookId, id);
            state.setData({ ...d, total: d.total - 1, words: d.words.filter((w) => w.id !== id) });
            setFlipped(false);
          } catch (e) {
            setErr(errorText(e));
          }
        }
        return (
          <Block
            kicker="WORD BANK"
            title="Words you kept"
            aside={
              <div className="text-right">
                <Count value={due.length} className="font-mono text-2xl text-maroon-3" />
                <Kicker>{`ready of ${d.total}`}</Kicker>
              </div>
            }
          >
            {err && <ErrorLine>{err}</ErrorLine>}
            {!d.total && <Empty>No words yet. While reading, hold a line, choose "Keep this word" and tap the word. It comes back here when it's time.</Empty>}
            {d.total > 0 && !card && <Empty>Nothing to recall today. Your words come back when they're due.</Empty>}
            {card && (
              <div className="space-y-3" style={{ perspective: 900 }}>
                <AnimatePresence mode="wait">
                  <motion.button
                    key={`${card.id}-${flipped}`}
                    initial={{ opacity: 0, rotateY: -70 }}
                    animate={{ opacity: 1, rotateY: 0 }}
                    exit={{ opacity: 0, rotateY: 70 }}
                    transition={{ duration: 0.22 }}
                    onClick={() => setFlipped((f) => !f)}
                    className="flex min-h-44 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-line-2 bg-room-2 p-6 text-center"
                  >
                    {flipped ? (
                      <>
                        <span className="font-serif text-xl text-ivory">{card.back}</span>
                        {card.context && <span className="font-serif text-sm text-ivory-3 italic">“{card.context}”</span>}
                      </>
                    ) : (
                      <>
                        <span className="font-serif text-4xl text-ivory">{card.front}</span>
                        <span className="text-xs text-ivory-3">What did it mean? Say it, then tap.</span>
                      </>
                    )}
                    <Ticks value={card.level / 5} count={5} />
                  </motion.button>
                </AnimatePresence>
                {flipped && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex flex-wrap items-center gap-2">
                    <Button disabled={busy} onClick={() => void grade(false)}>
                      <RotateCcw size={13} /> Again soon
                    </Button>
                    <Button tone="wax" disabled={busy} onClick={() => void grade(true)}>
                      <Check size={13} /> I remembered
                    </Button>
                    <button onClick={() => (onJump ? onJump(card.source_position) : window.location.assign(`/read/${bookId}`))} className="readout hover:text-ivory">GO THERE</button>
                    <button aria-label="Remove word" onClick={() => void remove(card.id)} className="ml-auto text-ivory-3 hover:text-ivory">
                      <Trash2 size={13} />
                    </button>
                  </motion.div>
                )}
              </div>
            )}
          </Block>
        );
      }}
    </Loaded>
    </div>
  );
}

/** The word the page just offered: what it means in this sentence, and one tap to keep it. */
export function NewWord({ bookId, word, position, language, onKept }: { bookId: string; word: string; position: number; language: string; onKept: () => void }) {
  const state = useLoad(() => fictionApi.word(bookId, word, position, language), [bookId, word, position, language]);
  const [kept, setKept] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Loaded state={state} label={`looking up “${word}”…`}>
      {(w) => (
        <Block kicker="FROM THIS PAGE" title={w.word}>
          <p className="font-serif text-[17px] leading-relaxed text-ivory">{language.startsWith("en") ? w.meaning : w.meaning_translated || w.meaning}</p>
          <p className="font-serif text-[14px] text-ivory-3 italic">“{w.sentence}”</p>
          <p className="readout normal-case">{w.label}</p>
          {err && <ErrorLine>{err}</ErrorLine>}
          <Button
            tone="wax"
            disabled={kept || !w.meaning}
            onClick={() =>
              void fictionApi
                .addWord(bookId, w.word, w.meaning, w.sentence, position)
                .then(() => {
                  setKept(true);
                  onKept();
                })
                .catch((e) => setErr(errorText(e)))
            }
          >
            {kept ? "Kept: it comes back tomorrow" : "Keep this word"}
          </Button>
        </Block>
      )}
    </Loaded>
  );
}
