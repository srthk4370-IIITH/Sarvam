"use client";

import { motion } from "motion/react";
import { ArrowRight, BookmarkPlus, CornerDownLeft, Lightbulb, Quote } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { companionApi, errorText, isComingSoon, type AskResponse, type HelpLevel } from "@/lib/api";
import { local } from "@/lib/local";
import { Button, ComingSoon, Dots, ErrorNote, Segmented, Sheet, ease } from "@/components/ui";
import { MicButton } from "./MicButton";

type Msg = { id: number; question: string; res?: AskResponse; error?: string; level: HelpLevel };

const KIND_LABEL: Record<AskResponse["kind"], string> = {
  answer: "Answer",
  pointer: "Look here",
  hint: "A hint",
  pin: "The book answers this later",
};

/** Ask anything. The help dial decides where help starts on the recall ladder. */
export function AskSheet({
  open,
  onClose,
  bookId,
  position,
  language,
  onGoTo,
  onPinned,
  seed,
}: {
  open: boolean;
  onClose: () => void;
  bookId: string;
  position: number;
  language: string;
  onGoTo: (chapter: number, page: number) => void;
  onPinned: () => void;
  /** a question typed in the command bar; `n` changes each time so the same text can be re-asked */
  seed?: { q: string; n: number } | null;
}) {
  const [level, setLevel] = useState<HelpLevel>("companion");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [soon, setSoon] = useState(false);
  const [micError, setMicError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    const saved = local.get<HelpLevel>(`dial:${bookId}`, local.get<HelpLevel>("dial:default", "companion"));
    queueMicrotask(() => setLevel(saved));
  }, [bookId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs]);

  function changeLevel(l: HelpLevel) {
    setLevel(l);
    local.set(`dial:${bookId}`, l);
  }

  async function ask(question: string, lvl: HelpLevel = level) {
    const q = question.trim();
    if (!q || busy) return;
    const id = ++seq.current;
    setMsgs((m) => [...m, { id, question: q, level: lvl }]);
    setText("");
    setBusy(true);
    try {
      const res = await companionApi.ask(bookId, q, position, lvl, language);
      setMsgs((m) => m.map((x) => (x.id === id ? { ...x, res } : x)));
      if (res.kind === "pin") onPinned();
    } catch (e) {
      if (isComingSoon(e)) {
        setSoon(true);
        setMsgs((m) => m.filter((x) => x.id !== id));
      } else setMsgs((m) => m.map((x) => (x.id === id ? { ...x, error: errorText(e) } : x)));
    } finally {
      setBusy(false);
    }
  }

  const lastSeed = useRef(0);
  useEffect(() => {
    if (!open || !seed || seed.n === lastSeed.current) return;
    lastSeed.current = seed.n;
    queueMicrotask(() => void ask(seed.q));
    // run once per seed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seed]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Ask"
      kicker="Spoiler-safe, up to your page"
      width="min(480px, 100vw)"
      footer={
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(text);
          }}
          className="space-y-3"
        >
          {micError && <p className="text-xs text-[#f1c9c2]">{micError}</p>}
          <div className="flex items-center gap-2">
            <MicButton
              language={language}
              onText={(t) => {
                setMicError("");
                void ask(t);
              }}
              onError={setMicError}
            />
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Who is this again? Why did they…"
              aria-label="Your question"
              className="min-w-0 flex-1 rounded-full border border-line-2 bg-transparent px-4 py-2.5 text-sm text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!text.trim() || busy}
              aria-label="Ask"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-glow text-ink transition disabled:opacity-30"
            >
              <CornerDownLeft size={16} />
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className="label">Help starts at</span>
            <Segmented
              label="Help dial"
              value={level}
              onChange={changeLevel}
              options={[
                { value: "explorer", label: "Explorer", hint: "Hints first. You do the finding." },
                { value: "companion", label: "Companion", hint: "Points you to the passage first." },
                { value: "guide", label: "Guide", hint: "Straight answers." },
              ]}
            />
          </div>
        </form>
      }
    >
      {soon && <ComingSoon what="Ask" />}
      {!msgs.length && !soon && (
        <div className="space-y-3 pt-6">
          <p className="font-serif text-lg text-text-2 italic">Ask about anything you&apos;ve read so far.</p>
          <p className="text-sm text-text-3">
            Type or hold the mic and speak, in any language. Questions about what happens next become hmm pins.
          </p>
        </div>
      )}
      <div className="space-y-7 pt-2">
        {msgs.map((m) => (
          <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ease }}>
            <p className="mb-3 text-right text-sm text-text-2">
              <span className="inline-block rounded-2xl rounded-br-sm bg-surface-2 px-3.5 py-2 text-left text-text">
                {m.question}
              </span>
            </p>
            {!m.res && !m.error && <Dots label="Looking only at pages you've read…" />}
            {m.error && <ErrorNote onRetry={() => ask(m.question, m.level)}>{m.error}</ErrorNote>}
            {m.res && (
              <Reply
                res={m.res}
                onGoTo={onGoTo}
                onMore={m.res.kind === "hint" || m.res.kind === "pointer" ? () => ask(m.question, "guide") : undefined}
              />
            )}
          </motion.div>
        ))}
        <div ref={endRef} />
      </div>
    </Sheet>
  );
}

function Reply({
  res,
  onGoTo,
  onMore,
}: {
  res: AskResponse;
  onGoTo: (c: number, p: number) => void;
  onMore?: () => void;
}) {
  const Icon = res.kind === "hint" ? Lightbulb : res.kind === "pin" ? BookmarkPlus : res.kind === "pointer" ? Quote : null;
  return (
    <div className="space-y-3">
      <div className="label flex items-center gap-1.5 text-glow/80">
        {Icon && <Icon size={12} />}
        {KIND_LABEL[res.kind]}
      </div>
      <p className="font-serif text-[17px] leading-relaxed text-text">{res.text}</p>
      {res.kind === "pin" && res.pin && (
        <p className="rounded-xl border border-glow/25 bg-glow/5 px-3 py-2 text-sm text-glow-2">
          Saved as a hmm pin. It will chime when you reach the answer.
        </p>
      )}
      {res.sources?.map((s, i) => (
        <figure key={i} className="rounded-xl border border-line bg-surface p-4">
          <blockquote className="font-serif text-[15px] leading-relaxed text-text-2 italic">“{s.text}”</blockquote>
          <figcaption className="mt-2 flex items-center justify-between">
            <span className="font-mono text-[10px] text-text-3">
              ch {s.chapter} · p {s.page + 1}
            </span>
            <button
              onClick={() => onGoTo(s.chapter, s.page)}
              className="inline-flex items-center gap-1 text-xs text-glow hover:text-glow-2"
            >
              Go to passage <ArrowRight size={12} />
            </button>
          </figcaption>
        </figure>
      ))}
      {onMore && (
        <Button variant="quiet" onClick={onMore} className="px-0">
          Just tell me <ArrowRight size={13} />
        </Button>
      )}
    </div>
  );
}
