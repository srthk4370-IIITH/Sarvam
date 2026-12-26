"use client";

/**
 * Follow and Pull blocks (PRD 7.2, 7.9): opening card + "why this book" (2.1), rewind to the moment
 * (2.14), spoilers by choice (2.15), reader-signed cards (2.16), fold / filter (2.18), library brain
 * (2.24) and the guess-first fork (D3).
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ChevronRight, CornerUpLeft, Eye, Link2, Lock, Mic, PenLine, Search, Unlock } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  readingApi,
  type Card,
  type FoldMode,
  type FoldPage,
  type GuessResult,
  type LibraryLinks as LibraryLinksData,
  type Opening,
  type Rewind,
  type SpoilerUnlock as SpoilerUnlockData,
  type WhyLine,
} from "@/lib/api-reading";
import { Btn, Chip, Err, FadeIn, HoldMic, Kicker, Panel, Working, cn, easeOut, errorText, useCall, usePlayer } from "./kit";

// ---------- 2.1 Opening card ----------

const KIND_COLOR = { person: "var(--people)", place: "var(--places)", question: "var(--threads)" } as const;

/**
 * Three shadowed figures from chapter 1, each with a teasing hint; they come into the light (and
 * get their name) once the reader meets them. Below: "why this book?", recorded or typed, which
 * plays back on the last page. Mount as the Opening card before page 1, and re-open it from the
 * book menu (the silhouettes light as you read).
 */
export function OpeningCard({
  bookId,
  position = 0,
  title,
  onStart,
}: {
  bookId: string;
  position?: number;
  title?: string;
  onStart?: () => void;
}) {
  const call = useCall<Opening>();
  const { run } = call;
  const reduce = useReducedMotion();
  useEffect(() => {
    void run(() => readingApi.opening(bookId, position));
  }, [bookId, position, run]);
  const o = call.data;
  return (
    <Panel kicker="Before you begin" title={title}>
      {call.busy && <Working label="Looking at the first chapter…" />}
      {call.error && <Err>{call.error}</Err>}
      {o && (
        <>
          <p className="mb-4 text-sm text-text-2">Three you&rsquo;ll meet in the first chapter:</p>
          <ul className="grid gap-3 sm:grid-cols-3">
            {o.silhouettes.map((s, i) => (
              <motion.li
                key={s.index}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: easeOut, delay: i * 0.12 }}
                className={cn(
                  "relative flex min-h-[132px] flex-col justify-end overflow-hidden rounded-xl border p-3",
                  s.lit ? "border-white/15 bg-white/[0.04]" : "border-white/[0.06] bg-black/40",
                )}
              >
                {/* the figure: a soft shadow until met, then lit at its edge in its data colour */}
                <div
                  aria-hidden
                  className="absolute top-3 left-1/2 h-14 w-10 -translate-x-1/2 rounded-t-full transition-all duration-700"
                  style={{
                    background: s.lit ? `linear-gradient(180deg, ${KIND_COLOR[s.kind]}55, transparent)` : "linear-gradient(180deg, rgba(255,255,255,0.08), transparent)",
                    filter: s.lit ? "none" : "blur(3px)",
                  }}
                />
                <Kicker>{s.kind}</Kicker>
                {s.lit ? (
                  <>
                    <span className="mt-1 font-serif text-[15px] text-text italic">{s.name}</span>
                    {s.note && <span className="mt-1 line-clamp-2 text-xs text-text-2">{s.note}</span>}
                  </>
                ) : (
                  <span className="mt-1 font-serif text-[14px] text-text-2 italic">{s.hint}</span>
                )}
              </motion.li>
            ))}
          </ul>
          <div className="mt-6 border-t border-white/[0.07] pt-4">
            <WhyThisBook bookId={bookId} initial={o.why} />
          </div>
          {onStart && (
            <div className="mt-5">
              <Btn variant="primary" onClick={onStart}>
                Begin
              </Btn>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

/** "Why are you starting this book?" in the reader's own voice (or typed). It plays on the last page. */
export function WhyThisBook({ bookId, initial }: { bookId: string; initial?: WhyLine | null }) {
  const [why, setWhy] = useState<WhyLine | null>(initial ?? null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const player = usePlayer();

  async function save(input: { audio?: Blob; text?: string }) {
    setBusy(true);
    setErr("");
    try {
      setWhy(await readingApi.setWhy(bookId, input));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (why?.text || why?.has_audio)
    return (
      <div className="flex items-start gap-3">
        <Lock size={14} className="mt-1 text-glow" />
        <div className="flex-1">
          <Kicker>Why you started · kept for the last page</Kicker>
          {why.text && <p className="mt-1 font-serif text-[15px] text-text italic">“{why.text}”</p>}
          <div className="mt-2 flex gap-2">
            {why.has_audio && (
              <Btn variant="quiet" onClick={() => player.play([readingApi.whyAudioUrl(bookId)])}>
                Listen
              </Btn>
            )}
            <Btn variant="quiet" onClick={() => setWhy(null)}>
              Change
            </Btn>
          </div>
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-2">
      <Kicker>Why this book? · optional</Kicker>
      <div className="flex items-center gap-2">
        <HoldMic onAudio={(b) => void save({ audio: b })} disabled={busy} label="Hold and say why you're starting it" />
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) void save({ text });
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="A line for future you…"
            className="flex-1 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/50 focus:outline-none"
          />
          <Btn type="submit" variant="ghost" busy={busy} disabled={!text.trim()}>
            Keep
          </Btn>
        </form>
      </div>
      <p className="text-xs text-text-3">It plays back to you on the last page.</p>
      {err && <Err>{err}</Err>}
    </div>
  );
}

// ---------- 2.14 Rewind to the moment ----------

/**
 * "Go back to when she found the letter": finds the moment among pages already read and offers a
 * back chip to return. Mount in the `/` command bar and the Ask sheet ("Find a moment").
 */
export function RewindBox({
  bookId,
  position,
  onJump,
}: {
  bookId: string;
  position: number;
  onJump: (position: number, chapter: number, page: number) => void;
}) {
  const [query, setQuery] = useState("");
  const call = useCall<Rewind>();
  const [back, setBack] = useState<Rewind["back_to"] | null>(null);
  const r = call.data;
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) void call.run(() => readingApi.rewind(bookId, query, position));
        }}
      >
        <div className="flex flex-1 items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4">
          <Search size={14} className="text-text-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Go back to when…"
            className="flex-1 bg-transparent py-2 text-sm text-text placeholder:text-text-3 focus:outline-none"
          />
        </div>
        <Btn type="submit" variant="ghost" busy={call.busy} disabled={!query.trim()}>
          Find
        </Btn>
      </form>
      {call.error && <Err>{call.error}</Err>}
      {r && !call.busy && (
        <FadeIn>
          {r.found && r.position !== undefined ? (
            <button
              onClick={() => {
                setBack(r.back_to ?? null);
                onJump(r.position!, r.chapter!, r.page!);
              }}
              className="group flex w-full items-start gap-3 rounded-xl border border-white/10 p-3 text-left transition hover:border-glow/50"
            >
              <CornerUpLeft size={14} className="mt-1 text-glow" />
              <span className="flex-1">
                <Kicker>{r.chapter_title}</Kicker>
                <span className="mt-1 block font-serif text-[15px] text-text italic">“{r.quote}”</span>
              </span>
              <ChevronRight size={14} className="mt-1 text-text-3 group-hover:text-text" />
            </button>
          ) : (
            <p className="text-sm text-text-2">{r.message}</p>
          )}
        </FadeIn>
      )}
      {back && (
        <button
          onClick={() => {
            onJump(back.position, back.chapter, back.page);
            setBack(null);
          }}
          className="inline-flex w-fit items-center gap-1.5 rounded-full border border-glow/50 px-3 py-1 font-mono text-[11px] text-glow"
        >
          <ArrowLeft size={12} /> Back to where you were
        </button>
      )}
    </div>
  );
}

// ---------- 2.15 Spoilers by choice ----------

/**
 * When an answer would be a spoiler (ask returned a pin), the reader may unlock just that one,
 * after a clear warning. Logged. Mount under a "pin" answer in the Ask sheet.
 */
export function SpoilerUnlock({
  bookId,
  question,
  position,
  language = "en-IN",
}: {
  bookId: string;
  question: string;
  position: number;
  language?: string;
}) {
  const [stage, setStage] = useState<"idle" | "warn" | "open">("idle");
  const [warning, setWarning] = useState("");
  const call = useCall<SpoilerUnlockData>();

  async function first() {
    const r = await call.run(() => readingApi.unlockSpoiler(bookId, question, position, false, language));
    if (r?.needs_confirm) {
      setWarning(r.warning);
      setStage("warn");
    }
  }
  async function confirm() {
    const r = await call.run(() => readingApi.unlockSpoiler(bookId, question, position, true, language));
    if (r && !r.needs_confirm) setStage("open");
  }

  const r = call.data;
  return (
    <div className="flex flex-col gap-2">
      {stage === "idle" && (
        <button onClick={() => void first()} className="inline-flex w-fit items-center gap-1.5 font-mono text-[11px] text-text-3 hover:text-text">
          <Unlock size={12} /> Tell me anyway (spoiler)
        </button>
      )}
      {stage === "warn" && (
        <FadeIn className="flex flex-col gap-3 rounded-xl border border-seal/50 bg-seal/10 p-3">
          <p className="text-sm text-[#f1c9c2]">{warning}</p>
          <div className="flex gap-2">
            <Btn variant="danger" busy={call.busy} onClick={() => void confirm()}>
              <Eye size={14} /> Show me
            </Btn>
            <Btn variant="quiet" onClick={() => setStage("idle")}>
              Keep the surprise
            </Btn>
          </div>
        </FadeIn>
      )}
      {stage === "open" && r && !r.needs_confirm && (
        <FadeIn className="flex flex-col gap-2 rounded-xl border border-white/10 p-3">
          <Kicker>Unlocked · this one answer</Kicker>
          <p className="font-serif text-[15px] text-text">{r.answer}</p>
          {r.sources.slice(0, 1).map((s) => (
            <p key={s.position} className="font-serif text-sm text-text-3 italic">
              {s.chapter_title}: “{s.text.slice(0, 160)}…”
            </p>
          ))}
        </FadeIn>
      )}
      {call.error && <Err>{call.error}</Err>}
    </div>
  );
}

// ---------- 2.16 Reader-signed cards ----------

/**
 * The people you've met (never anyone ahead). Confirm a card, give a nickname of your own (it then
 * works in ask, talk, rewind and voice commands) and a private note. Mount in the Brain page's
 * People layer and the "who's in this scene" popover.
 */
export function CharacterCards({ bookId, position }: { bookId: string; position: number }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [nick, setNick] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    readingApi
      .cards(bookId, position)
      .then((r) => setCards(r.cards))
      .catch((e) => setErr(errorText(e)))
      .finally(() => setLoading(false));
  }, [bookId, position]);

  async function sign(c: Card, opts: { confirmed?: boolean; nickname?: string | null; note?: string | null }) {
    setErr("");
    try {
      const r = await readingApi.signCard(bookId, c.name, position, {
        confirmed: opts.confirmed ?? c.confirmed,
        nickname: opts.nickname !== undefined ? opts.nickname : c.nickname,
        note: opts.note !== undefined ? opts.note : c.note,
      });
      setCards((prev) => prev.map((x) => (x.name === c.name ? { ...x, ...r, about: x.about, aliases: x.aliases, first_chapter: x.first_chapter } : x)));
      setEditing(null);
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <Panel kicker={`${cards.filter((c) => c.confirmed || c.nickname).length} signed · ${cards.length} met`} title="People you've met">
      {loading && <Working label="Gathering the people you've met…" />}
      {err && <Err>{err}</Err>}
      <ul className="flex flex-col gap-2">
        {cards.map((c) => (
          <li key={c.name} className={cn("rounded-xl border p-3", c.confirmed ? "border-white/15" : "border-white/[0.06]")}>
            <div className="flex items-start gap-3">
              <span className="mt-1.5 h-[7px] w-[7px] shrink-0 rotate-45 border" style={{ borderColor: "var(--people)", background: c.confirmed ? "var(--people)" : "transparent" }} />
              <div className="flex-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-serif text-[15px] text-text">{c.name}</span>
                  {c.nickname && <span className="font-mono text-[11px] text-glow">“{c.nickname}”</span>}
                </div>
                <p className="mt-0.5 text-sm text-text-2">{c.about}</p>
                {c.note && <p className="mt-1 text-xs text-text-3 italic">Your note: {c.note}</p>}
              </div>
              <div className="flex shrink-0 gap-1">
                {!c.confirmed && (
                  <Chip onClick={() => void sign(c, { confirmed: true })} title="That's right">
                    sign
                  </Chip>
                )}
                <button
                  aria-label={`Name ${c.name}`}
                  onClick={() => {
                    setEditing(editing === c.name ? null : c.name);
                    setNick(c.nickname ?? "");
                    setNote(c.note ?? "");
                  }}
                  className="rounded-full p-1.5 text-text-3 hover:text-text"
                >
                  <PenLine size={13} />
                </button>
              </div>
            </div>
            <AnimatePresence>
              {editing === c.name && (
                <motion.form
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="mt-3 flex flex-col gap-2 overflow-hidden"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sign(c, { confirmed: true, nickname: nick.trim() || null, note: note.trim() || null });
                  }}
                >
                  <input value={nick} onChange={(e) => setNick(e.target.value)} placeholder="Your nickname for them" className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-sm text-text focus:border-glow/50 focus:outline-none" />
                  <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="A private note" className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-sm text-text focus:border-glow/50 focus:outline-none" />
                  <div>
                    <Btn type="submit" variant="primary">
                      Keep
                    </Btn>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------- 2.18 Fold / filter ----------

const FOLD_LABEL: Record<FoldMode, string> = {
  descriptions: "Fold long descriptions",
  context: "Fold background",
  ideas: "Just the ideas",
  arguments: "Just the arguments",
  steps: "Just the steps",
};

/** Fold labels for one page; off by default. Use with <FoldablePassage>. */
export function useFold(bookId: string, chapter: number, page: number, version = 0) {
  const [data, setData] = useState<FoldPage | null>(null);
  useEffect(() => {
    let alive = true;
    readingApi
      .fold(bookId, chapter, page)
      .then((d) => alive && setData(d))
      .catch(() => alive && setData(null));
    return () => {
      alive = false;
    };
  }, [bookId, chapter, page, version]);
  const byStart = new Map((data?.passages ?? []).map((p) => [p.start, p]));
  return { data, get: (start: number) => (data?.enabled ? byStart.get(start) : undefined) };
}

/** The switch (and mode) for fold/filter. Mount in the reader's "Aa" settings. */
export function FoldToggle({
  bookId,
  modes = ["descriptions"],
  onChange,
}: {
  bookId: string;
  modes?: FoldMode[];
  onChange?: (enabled: boolean, mode: FoldMode) => void;
}) {
  const [state, setState] = useState<{ enabled: boolean; mode: FoldMode }>({ enabled: false, mode: modes[0] });
  const [err, setErr] = useState("");
  async function set(enabled: boolean, mode: FoldMode) {
    setErr("");
    try {
      const r = await readingApi.setFold(bookId, enabled, mode);
      setState(r);
      onChange?.(r.enabled, r.mode);
    } catch (e) {
      setErr(errorText(e));
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        <Chip active={!state.enabled} onClick={() => void set(false, state.mode)}>
          Full text
        </Chip>
        {modes.map((m) => (
          <Chip key={m} active={state.enabled && state.mode === m} onClick={() => void set(true, m)}>
            {FOLD_LABEL[m]}
          </Chip>
        ))}
      </div>
      <p className="text-xs text-text-3">Nothing is removed: tap any folded line to read or hear it in full.</p>
      {err && <Err>{err}</Err>}
    </div>
  );
}

/** A passage that shows as a one-line stub when folded; always expandable to the full text. */
export function FoldablePassage({
  fold,
  children,
}: {
  fold?: { fold: boolean; label: string | null; seconds: number };
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!fold?.fold || open) return <>{children}</>;
  return (
    <button
      onClick={() => setOpen(true)}
      className="my-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-white/10 px-3 py-2 text-left font-mono text-[11px] text-text-3 transition hover:border-white/25 hover:text-text"
      aria-label={`Folded: ${fold.label}. Tap to read in full`}
    >
      <ChevronRight size={12} /> {fold.label} · {fold.seconds} s
    </button>
  );
}

// ---------- 2.24 Library brain ----------

/**
 * Links between your books (shared themes, people, places, contrasts), drawn only from the parts
 * you've read. Mount on the You / Library page, and as a quiet line in the Brain page of a book.
 */
export function LibraryLinks({
  bookId,
  position,
  books,
}: {
  bookId?: string;
  position?: number;
  books?: { book_id: string; position: number }[];
}) {
  const call = useCall<LibraryLinksData>();
  const { run } = call;
  const key = JSON.stringify([bookId, position, books]);
  useEffect(() => {
    void run(() => (bookId && position !== undefined ? readingApi.bookLinks(bookId, position) : readingApi.libraryLinks(books ?? [])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, run]);
  const d = call.data;
  const title = (id: string) => d?.books.find((b) => b.book_id === id)?.title ?? id;
  return (
    <Panel kicker="Across your books" title="Threads between books">
      {call.busy && <Working label="Looking for threads between your books…" />}
      {call.error && <Err>{call.error}</Err>}
      {d && d.links.length === 0 && <p className="text-sm text-text-3">{d.message ?? "No links yet."}</p>}
      <ul className="flex flex-col gap-3">
        {d?.links.map((l, i) => (
          <li key={i} className="flex items-start gap-3">
            <Link2 size={14} className="mt-1 text-glow" />
            <div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-sm text-text">{l.label}</span>
                <Kicker>{l.kind}</Kicker>
              </div>
              <p className="mt-0.5 text-sm text-text-2">{l.why}</p>
              <p className="mt-0.5 font-mono text-[10px] text-text-3">{l.books.map(title).join("  ·  ")}</p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------- D3 Guess-first fork ----------

/**
 * For "why" questions: "Let me guess first" or "Just tell me". A guess is compared with the book's
 * answer (Prism closeness); if the book hasn't answered yet, it offers to seal the guess.
 * Mount in the Ask sheet: render it when the question is typed, before calling ask.
 */
export function GuessFirst({
  bookId,
  question,
  position,
  language = "en-IN",
  onJustTell,
  onSeal,
}: {
  bookId: string;
  question: string;
  position: number;
  language?: string;
  onJustTell: () => void;
  onSeal?: (question: string, guess: string) => void;
}) {
  const [offer, setOffer] = useState<boolean | null>(null);
  const [guessing, setGuessing] = useState(false);
  const [guess, setGuess] = useState("");
  const call = useCall<GuessResult>();

  useEffect(() => {
    let alive = true;
    readingApi
      .guessOffer(question)
      .then((r) => {
        if (!alive) return;
        setOffer(r.offer);
        if (!r.offer) onJustTell();
      })
      .catch(() => alive && onJustTell());
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question]);

  if (offer !== true) return null;
  const r = call.data;
  return (
    <div className="flex flex-col gap-3">
      {!guessing && !r && (
        <div className="flex flex-wrap gap-2">
          <Btn variant="primary" onClick={() => setGuessing(true)}>
            <Mic size={14} /> Let me guess first
          </Btn>
          <Btn variant="ghost" onClick={onJustTell}>
            Just tell me
          </Btn>
        </div>
      )}
      {guessing && !r && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (guess.trim()) void call.run(() => readingApi.guessCheck(bookId, question, guess, position, language));
          }}
        >
          <input
            autoFocus
            value={guess}
            onChange={(e) => setGuess(e.target.value)}
            placeholder="Your guess…"
            className="flex-1 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/50 focus:outline-none"
          />
          <Btn type="submit" variant="primary" busy={call.busy} disabled={!guess.trim()}>
            Check
          </Btn>
        </form>
      )}
      {call.error && <Err>{call.error}</Err>}
      {r && (
        <FadeIn className="flex flex-col gap-2">
          <Kicker className={r.verdict === "called_it" ? "text-glow" : ""}>{r.message}</Kicker>
          {r.closeness !== undefined && (
            <div className="h-px w-40 bg-white/10">
              <motion.div className="h-full bg-glow" initial={{ width: 0 }} animate={{ width: `${Math.round(r.closeness * 100)}%` }} transition={{ duration: 0.8, ease: easeOut }} />
            </div>
          )}
          {r.verdict !== "later" && <p className="font-serif text-[15px] leading-relaxed text-text">{r.answer}</p>}
          {r.verdict === "later" && r.seal_suggestion && onSeal && (
            <Btn variant="primary" onClick={() => onSeal(r.seal_suggestion!.question, r.seal_suggestion!.guess)}>
              Seal my guess
            </Btn>
          )}
        </FadeIn>
      )}
    </div>
  );
}
