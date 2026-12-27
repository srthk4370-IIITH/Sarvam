import { AnimatePresence, motion } from "motion/react";
import { Pin, Trash2 } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi } from "@/lib/api-fiction";
import { Count } from "@/ui/fx";
import { Block, Button, Card, Empty, ErrorLine, Field, Kicker, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** M1: clues the reader pins, laid along the book up to their page. */
export default function ClueBoard({ bookId, position, chapter, selection, onJump }: FeatureProps) {
  const state = useLoad(() => fictionApi.clues(bookId, position), [bookId, position]);
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState(selection?.text.slice(0, 400) ?? "");
  const [suspect, setSuspect] = useState("");
  const [hover, setHover] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function add() {
    if (!note.trim() || busy) return;
    setBusy(true);
    setErr("");
    try {
      const c = await fictionApi.addClue(bookId, note.trim(), selection?.position ?? position, quote.trim() || undefined, suspect.trim() || undefined);
      state.setData([...(state.data ?? []), c]);
      setNote("");
      setQuote("");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    try {
      await fictionApi.deleteClue(bookId, id);
      state.setData((state.data ?? []).filter((c) => c.id !== id));
    } catch (e) {
      setErr(errorText(e));
    }
  }
  const x = (p: number) => 10 + (p / Math.max(position, 1)) * 360;

  return (
    <Loaded state={state} label="laying out your clues…">
      {(clues) => (
        <Block
          kicker="CLUE TRACKER"
          title="What you've noticed"
          aside={
            <div className="text-right">
              <Count value={clues.length} className="font-mono text-2xl text-maroon-3" />
              <Kicker>pinned</Kicker>
            </div>
          }
        >
          <div className="rounded-xl border border-line bg-room-2 p-2">
            <svg viewBox="0 0 380 74" className="w-full" role="img" aria-label="Your clues along the book">
              {Array.from({ length: 37 }, (_, i) => (
                <line key={i} x1={10 + i * 10} x2={10 + i * 10} y1={52} y2={i % 6 === 0 ? 62 : 57} className="stroke-ivory-3/40" />
              ))}
              <line x1={10} x2={370} y1={52} y2={52} className="stroke-ivory-3/40" />
              <motion.line x1={370} x2={370} y1={8} y2={64} className="stroke-maroon-3" strokeDasharray="2 3" animate={{ opacity: [1, 0.35, 1] }} transition={{ duration: 2.4, repeat: Infinity }} />
              {clues.map((c, i) => (
                <motion.g
                  key={c.id}
                  initial={{ opacity: 0, y: -14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...spring, delay: Math.min(i, 10) * 0.04 }}
                  onMouseEnter={() => setHover(c.id)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => onJump(c.position)}
                  className="cursor-pointer"
                >
                  <line x1={x(c.position)} x2={x(c.position)} y1={52} y2={24 - (i % 2) * 10} className="stroke-maroon-3" />
                  <circle cx={x(c.position)} cy={24 - (i % 2) * 10} r={hover === c.id ? 6 : 4} className="fill-maroon-3" />
                </motion.g>
              ))}
              <text x={10} y={72} className="fill-ivory-3 font-mono text-[8px]">START</text>
              <text x={370} y={72} textAnchor="end" className="fill-maroon-3 font-mono text-[8px]">YOU, CH {chapter}</text>
            </svg>
          </div>

          {!clues.length && <Empty>Pin anything that feels off: a lie, a letter, a strange silence.</Empty>}
          <div className="space-y-2">
            <AnimatePresence>
              {clues.map((c, i) => (
                <motion.div key={c.id} exit={{ opacity: 0, x: -20 }}>
                  <Card i={i} tone="yours" className={hover === c.id ? "border-maroon-3" : undefined}>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <button onClick={() => onJump(c.position)} className="readout hover:text-ivory">CH {c.chapter} · GO THERE</button>
                        <p className="font-serif text-[16px] text-ivory">{c.text}</p>
                        {c.quote && <p className="font-serif text-sm text-ivory-3 italic">“{c.quote}”</p>}
                        {c.suspect && <p className="readout mt-1 text-maroon-3">POINTS AT {c.suspect.toUpperCase()}</p>}
                      </div>
                      <button aria-label="Delete clue" onClick={() => void remove(c.id)} className="text-ivory-3 hover:text-ivory">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </Card>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <div className="space-y-2 border-t border-line pt-3">
            <Field value={note} onChange={setNote} placeholder="What did you notice?" onSubmit={() => void add()} />
            <Field value={quote} onChange={setQuote} placeholder="The exact words (optional)" onSubmit={() => void add()} />
            <Field value={suspect} onChange={setSuspect} placeholder="Points at… (optional)" onSubmit={() => void add()} />
            {err && <ErrorLine>{err}</ErrorLine>}
            <Button tone="wax" disabled={!note.trim() || busy} onClick={() => void add()}>
              <Pin size={14} /> Pin clue
            </Button>
          </div>
        </Block>
      )}
    </Loaded>
  );
}
