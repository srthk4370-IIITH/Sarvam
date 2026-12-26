"use client";

import { AnimatePresence, motion } from "motion/react";
import { BookmarkPlus, Check, RotateCcw } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type MemoryItem, type OldWord } from "@/lib/api-fiction";
import { Dots, ErrorNote, Segmented, cx, ease } from "@/components/ui";
import { Empty, LoadState, OutsideBadge, Panel, Stat, useLoad } from "./instrument";

// ---------- C1: tap a word (+ C6 add to word bank) ----------

/**
 * C1 Word card: the meaning of a tapped word in THIS sentence (dictionary, labelled outside the book),
 * a modern equivalent, the meaning in the reader's language, and "Keep this word" (C6 word bank).
 * Mount: inside the reader's word popover (on tap / long-press of a word). Registry: `old_words`.
 */
export function WordCard({
  bookId,
  word,
  position,
  language,
}: {
  bookId: string;
  word: string;
  position: number;
  language: string;
}) {
  const { data, state, error, reload } = useLoad(() => fictionApi.word(bookId, word, position, language), [bookId, word, position, language]);
  const [kept, setKept] = useState<"idle" | "saving" | "kept">("idle");
  return (
    <div className="w-72 rounded-2xl border border-white/10 bg-[#0c0c10]/95 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="font-serif text-xl italic text-text">{word}</span>
        {data?.part_of_speech && <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">{data.part_of_speech}</span>}
      </div>
      <LoadState state={state} error={error} label="Looking it up in this sentence…" what="Word meanings" onRetry={reload} />
      {data && (
        <>
          <p className="text-sm leading-snug text-text">{data.meaning}</p>
          {data.modern_word && <p className="mt-1 text-xs text-text-2">today: <span className="text-text">{data.modern_word}</span></p>}
          {data.meaning_translated && <p className="mt-1 text-sm text-text-2">{data.meaning_translated}</p>}
          <div className="mt-3 flex items-center justify-between gap-2">
            <OutsideBadge text="Dictionary · outside the book" />
            <button
              disabled={kept !== "idle"}
              onClick={async () => {
                setKept("saving");
                try {
                  await fictionApi.addWord(bookId, word, data.meaning, data.sentence, position);
                  setKept("kept");
                } catch {
                  setKept("idle");
                }
              }}
              className={cx(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition",
                kept === "kept" ? "border-glow/50 text-glow-2" : "border-white/15 text-text-2 hover:text-text",
              )}
            >
              {kept === "kept" ? <Check size={12} /> : <BookmarkPlus size={12} />} {kept === "kept" ? "Kept" : "Keep this word"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * C1 Old words on this page: the words a modern reader may stumble on (found once per chapter), so
 * the reader can underline them or tap one. `onWord` opens the WordCard. Off unless the reader wants it.
 */
export function useOldWords(bookId: string, chapter: number, page: number, enabled = true) {
  return useLoad<{ words: OldWord[] }>(enabled ? () => fictionApi.oldWords(bookId, chapter, page) : null, [bookId, chapter, page, enabled]);
}

export function OldWordsStrip({
  bookId,
  chapter,
  page,
  onWord,
}: {
  bookId: string;
  chapter: number;
  page: number;
  onWord: (w: OldWord) => void;
}) {
  const { data, state } = useOldWords(bookId, chapter, page);
  if (state === "loading") return <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">finding old words…</span>;
  if (!data?.words.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="label mr-1">old words</span>
      {data.words.map((w) => (
        <button
          key={w.word}
          onClick={() => onWord(w)}
          title={w.meaning}
          className="rounded-full border border-white/10 px-2.5 py-0.5 font-serif text-sm italic text-text-2 underline decoration-white/20 decoration-dotted underline-offset-4 transition hover:text-text"
        >
          {w.word}
        </button>
      ))}
    </div>
  );
}

// ---------- C2 / C3 / C4 / C5: the era lens ----------

type EraTab = "background" | "then" | "author";

/**
 * Era lens for classics (all labelled "outside the book", never plot):
 *  - Background (C2): this chapter's customs, explained historically, each tied to the line that shows it.
 *  - Then & now (C3 + C5): money and measures in today's rupees (approximate), and customs mapped to your city.
 *  - Author (C4): the author's world card.
 * Three tabs only (Hick's law). Mount: Brain page / lens panel; Author card also on the opening card.
 * Registry: `era_card` (C2) and `old_words` (classic).
 */
export function EraLens({
  bookId,
  chapter,
  position,
  language,
  city = "Bengaluru",
}: {
  bookId: string;
  chapter: number;
  position: number;
  language: string;
  city?: string;
}) {
  const [tab, setTab] = useState<EraTab>("background");
  return (
    <Panel
      kicker="the world back then"
      title={tab === "background" ? "What you'd have known" : tab === "then" ? "Then, and now" : "The author's world"}
      actions={
        <Segmented
          label="Era lens"
          value={tab}
          onChange={setTab}
          options={[
            { value: "background", label: "Background" },
            { value: "then", label: "Then & now" },
            { value: "author", label: "Author" },
          ]}
        />
      }
    >
      <div className="mb-3">
        <OutsideBadge />
      </div>
      {tab === "background" && <Background bookId={bookId} chapter={chapter} position={position} />}
      {tab === "then" && <ThenAndNow bookId={bookId} chapter={chapter} position={position} city={city} />}
      {tab === "author" && <AuthorCard bookId={bookId} language={language} />}
    </Panel>
  );
}

function Background({ bookId, chapter, position }: { bookId: string; chapter: number; position: number }) {
  const { data, state, error, reload } = useLoad(() => fictionApi.background(bookId, chapter, position), [bookId, chapter, position]);
  return (
    <>
      <LoadState state={state} error={error} label="Finding this chapter's customs…" what="Historical background" onRetry={reload} />
      {data && !data.notes.length && <Empty>No customs here that need explaining.</Empty>}
      <ul className="space-y-4">
        {data?.notes.map((n, i) => (
          <motion.li key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.06 }}>
            <div className="font-serif text-lg text-text">{n.custom}</div>
            {n.from_the_book && <div className="mb-1 font-serif text-sm italic text-text-3">in the book: “{n.from_the_book}”</div>}
            <p className="text-sm leading-relaxed text-text-2">{n.background}</p>
          </motion.li>
        ))}
      </ul>
    </>
  );
}

function ThenAndNow({ bookId, chapter, position, city }: { bookId: string; chapter: number; position: number; city: string }) {
  const money = useLoad(() => fictionApi.thenAndNow(bookId, chapter, position), [bookId, chapter, position]);
  const [cityName, setCityName] = useState(city);
  const [askCity, setAskCity] = useState<string | null>(null);
  const customs = useLoad(askCity ? () => fictionApi.thenVsCity(bookId, chapter, position, askCity) : null, [bookId, chapter, position, askCity]);
  return (
    <>
      <div className="label mb-2">money & measures · approximate</div>
      <LoadState state={money.state} error={money.error} label="Converting the sums…" what="Then-and-now" onRetry={money.reload} />
      {money.data && !money.data.items.length && <Empty>No sums of money or measures in this chapter.</Empty>}
      <ul className="mb-6 space-y-3">
        {money.data?.items.map((m, i) => (
          <li key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <span className="font-serif italic text-text">“{m.phrase}”</span>
            <span className="h-px w-8 bg-white/20" />
            <span>
              <span className="block text-text">≈ {m.today}</span>
              {m.comparison && <span className="block text-xs text-text-2">{m.comparison}</span>}
              {m.basis && <span className="block font-mono text-[10px] text-text-3">{m.basis}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div className="label mb-2">then vs your city</div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAskCity(cityName.trim() || "Bengaluru");
        }}
        className="mb-3 flex items-center gap-2"
      >
        <input value={cityName} onChange={(e) => setCityName(e.target.value)} maxLength={40} aria-label="Your city" className="w-40 border-b border-white/15 bg-transparent py-1 text-sm text-text focus:border-glow/60 focus:outline-none" />
        <button type="submit" className="rounded-full border border-white/15 px-3 py-1 text-xs text-text-2 hover:text-text">
          Map to {cityName || "my city"}
        </button>
      </form>
      <LoadState state={customs.state} error={customs.error} label={`Finding ${askCity}'s version…`} what="Then vs your city" onRetry={customs.reload} />
      <ul className="space-y-3">
        {customs.data?.pairs.map((p, i) => (
          <li key={i} className="rounded-xl border border-white/[0.06] p-3">
            <div className="mb-1 font-serif text-base text-text">{p.custom}</div>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p className="text-text-2"><span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">then · </span>{p.then}</p>
              <p className="text-text"><span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">{customs.data?.city} · </span>{p.now}</p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** C4 Author's world card. Also usable alone on the opening card. */
export function AuthorCard({ bookId, language }: { bookId: string; language: string }) {
  const { data, state, error, reload } = useLoad(() => fictionApi.authorCard(bookId, language), [bookId, language]);
  return (
    <>
      <LoadState state={state} error={error} label="Stepping into the author's time…" what="Author's world" onRetry={reload} />
      {data && (
        <div>
          <div className="mb-1 font-serif text-2xl italic text-text">{data.author}</div>
          <div className="mb-4 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">
            {[data.lived, data.place].filter(Boolean).join(" · ")}
          </div>
          {data.era && <p className="mb-3 text-sm text-text">{data.era}</p>}
          <ul className="mb-4 space-y-2">
            {data.world?.map((w, i) => (
              <li key={i} className="flex gap-3 text-sm text-text-2">
                <span className="mt-2 h-px w-3 shrink-0 bg-white/30" />
                {w}
              </li>
            ))}
          </ul>
          {data.life && <p className="mb-3 text-sm leading-relaxed text-text-2">{data.life}</p>}
          {data.read_with && <p className="font-serif text-base italic text-text">{data.read_with}</p>}
        </div>
      )}
    </>
  );
}

// ---------- C6: word bank ----------

/**
 * C6 Word bank: words you kept, as a spaced deck (1 → 3 → 7 → 14 → 30 days). Recall the meaning,
 * then flip; no scores. Items live in the fiction sidecar `memory_items` for Today to pick up.
 * Mount: Brain page (classics) and the Today review queue.
 */
export function WordBank({ bookId }: { bookId: string }) {
  const { data, state, error, reload, setData } = useLoad(() => fictionApi.words(bookId), [bookId]);
  const [flipped, setFlipped] = useState(false);
  const [i, setI] = useState(0);
  const [err, setErr] = useState("");
  const [now] = useState(() => Date.now() / 1000);
  const due = (data?.words ?? []).filter((w) => w.due <= now);
  const card: MemoryItem | undefined = due[i % Math.max(due.length, 1)];

  async function grade(remembered: boolean) {
    if (!card) return;
    try {
      const r = await fictionApi.reviewWord(bookId, card.id, remembered);
      setData({ ...data!, words: data!.words.map((w) => (w.id === card.id ? { ...w, level: r.level, due: now + r.next_in_days * 86400 } : w)) });
      setFlipped(false);
      setI((n) => n);
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <Panel
      kicker="word bank"
      title="Words you kept"
      readout={data && (
        <>
          <Stat n={data.total} label="kept" own />
          <Stat n={due.length} label="ready to recall" />
        </>
      )}
    >
      <LoadState state={state} error={error} label="Opening your word bank…" what="Word bank" onRetry={reload} />
      {err && <ErrorNote>{err}</ErrorNote>}
      {data && !data.total && <Empty>Tap an old word while reading and keep it. It comes back here when it&apos;s time.</Empty>}
      {data && data.total > 0 && !card && <Empty>Nothing to recall today. Your words come back when they&apos;re due.</Empty>}
      {card && (
        <div className="mx-auto max-w-md">
          <button
            onClick={() => setFlipped((f) => !f)}
            className="relative block min-h-[11rem] w-full rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center transition hover:border-white/20"
            aria-label={flipped ? "Show the word" : "Show the meaning"}
          >
            <AnimatePresence mode="wait">
              {!flipped ? (
                <motion.div key="front" initial={{ opacity: 0, rotateX: -20 }} animate={{ opacity: 1, rotateX: 0 }} exit={{ opacity: 0, rotateX: 20 }} transition={{ duration: 0.3, ease }}>
                  <div className="font-serif text-3xl italic text-text">{card.front}</div>
                  <p className="mt-3 text-xs text-text-3">What did it mean? Say it, then tap.</p>
                </motion.div>
              ) : (
                <motion.div key="back" initial={{ opacity: 0, rotateX: -20 }} animate={{ opacity: 1, rotateX: 0 }} exit={{ opacity: 0, rotateX: 20 }} transition={{ duration: 0.3, ease }}>
                  <div className="text-lg text-text">{card.back}</div>
                  {card.context && <p className="mt-3 font-serif text-sm italic text-text-2">“{card.context}”</p>}
                </motion.div>
              )}
            </AnimatePresence>
          </button>
          {flipped ? (
            <div className="mt-3 flex justify-center gap-2">
              <button onClick={() => grade(false)} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-1.5 text-sm text-text-2 hover:text-text">
                <RotateCcw size={13} /> Again soon
              </button>
              <button onClick={() => grade(true)} className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-4 py-1.5 text-sm text-text hover:border-white/40">
                <Check size={13} /> I remembered
              </button>
            </div>
          ) : (
            <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">
              {due.length} to go
            </p>
          )}
        </div>
      )}
      {state === "loading" && !data && <Dots label="…" />}
    </Panel>
  );
}
