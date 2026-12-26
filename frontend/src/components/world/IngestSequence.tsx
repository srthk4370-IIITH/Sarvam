"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { MetaConfirm } from "@/components/blocks/reading";
import { api, errorText, isComingSoon, uploadWithProgress, type BookContents, type BookSummary, type BrainView } from "@/lib/api";
import { worldApi } from "@/lib/api-world";
import { CountUp, Dust } from "@/components/sutra";
import { Button, EmberDot, ErrorNote, TickProgress, ease } from "@/components/ui";

type Stage = "sending" | "reading" | "waking" | "meeting" | "awake";

/** "the Bennets" when two or more people share a surname, else the first name met. */
function meetingLine(brain: BrainView | null): string {
  const people = brain?.people ?? [];
  if (!people.length) return "Meeting the first faces…";
  const surnames = new Map<string, number>();
  for (const p of people) {
    const parts = p.name.replace(/^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|Lord)\.?\s+/i, "").split(/\s+/);
    const last = parts[parts.length - 1];
    if (last && /^[A-Z]/.test(last) && parts.length >= 1) surnames.set(last, (surnames.get(last) ?? 0) + 1);
  }
  const fam = [...surnames.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0];
  if (fam) return `Meeting the ${fam[0]}${fam[0].endsWith("s") ? "es" : "s"}…`;
  return `Meeting ${people[0].name}…`;
}

const STAGE_PCT: Record<Stage, [number, number]> = {
  sending: [0, 0.22],
  reading: [0.22, 0.45],
  waking: [0.45, 0.8],
  meeting: [0.8, 0.98],
  awake: [1, 1],
};

/**
 * The cinematic ingest: upload → read the pages → wake the Book Brain for chapter 1 →
 * silhouettes light up as the first people are met. Every step is real and can fail visibly.
 */
export function IngestSequence({
  file,
  bookId,
  language,
  onAdded,
  onClose,
}: {
  /** upload this file… */
  file?: File;
  /** …or wake a book that is already uploaded (ShelfUpload / DigitiseFlow) */
  bookId?: string;
  language: string;
  onAdded: (b: BookSummary) => void;
  onClose: () => void;
}) {
  const [stage, setStage] = useState<Stage>("sending");
  const [sent, setSent] = useState(0);
  const [sub, setSub] = useState(0); // progress within the stage, 0..1
  const [book, setBook] = useState<BookContents | null>(null);
  const [brain, setBrain] = useState<BrainView | null>(null);
  const [error, setError] = useState<{ text: string; kind: "upload" | "wake" } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [built, setBuilt] = useState<string>("");
  const started = useRef(false);
  const t0 = useRef(0);

  useEffect(() => {
    t0.current = performance.now();
    const t = setInterval(() => setElapsed(performance.now() - t0.current), 250);
    return () => clearInterval(t);
  }, []);

  // A gentle creep inside long stages so the line never looks frozen.
  useEffect(() => {
    if (stage === "sending" || stage === "awake" || error) return;
    const t = setInterval(() => setSub((s) => Math.min(0.92, s + (0.92 - s) * 0.05)), 400);
    return () => clearInterval(t);
  }, [stage, error]);

  const wake = useCallback(async (b: BookContents) => {
    setError(null);
    setStage("waking");
    setSub(0);
    const first = b.toc.length > 1 ? 1 : 0;
    // Poll build progress if the server offers it.
    let polling = true;
    const poll = async () => {
      while (polling) {
        try {
          const p = await worldApi.brainProgress(b.id);
          if (p.total_chapters) setBuilt(`${p.built_chapters?.length ?? 0} of ${p.total_chapters} chapters understood`);
          if (p.stage) setBuilt(p.stage);
        } catch (e) {
          if (isComingSoon(e)) return;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    };
    void poll();
    try {
      await worldApi.buildBrain(b.id, first);
      polling = false;
      setStage("meeting");
      setSub(0);
      const end = b.toc[first]?.end ?? b.total_positions;
      const view = await worldApi.brainView(b.id, end);
      setBrain(view);
      // let the stars light one by one before declaring the world awake
      setTimeout(() => setStage("awake"), Math.min(400 + view.people.length * 140, 3200));
    } catch (e) {
      polling = false;
      setError({ text: errorText(e, "The Book Brain couldn't wake."), kind: "wake" });
    }
  }, []);

  const upload = useCallback(async () => {
    setError(null);
    setStage("sending");
    setSent(0);
    try {
      if (!file) return;
      const summary = await uploadWithProgress(file, language, (f) => {
        setSent(f);
        if (f >= 1) {
          setStage("reading");
          setSub(0);
        }
      });
      onAdded(summary);
      const full = await api.book(summary.id);
      setBook(full);
      void wake(full);
    } catch (e) {
      setError({ text: errorText(e, "Upload failed."), kind: "upload" });
    }
  }, [file, language, onAdded, wake]);

  const wakeExisting = useCallback(async () => {
    if (!bookId) return;
    setError(null);
    setStage("reading");
    setSub(0.5);
    try {
      const full = await api.book(bookId);
      setBook(full);
      void wake(full);
    } catch (e) {
      setError({ text: errorText(e, "Couldn't open the new book."), kind: "upload" });
    }
  }, [bookId, wake]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    queueMicrotask(() => void (bookId ? wakeExisting() : upload()));
  }, [upload, wakeExisting, bookId]);

  const [lo, hi] = STAGE_PCT[stage];
  const pct = stage === "sending" ? lo + (hi - lo) * sent : lo + (hi - lo) * sub;
  const people = brain?.people.length ?? 0;
  const places = brain?.places.length ?? 0;
  const threads = brain?.threads.filter((t) => !t.resolved).length ?? 0;
  const isScan = file ? /\.(jpe?g|png|tiff?|zip|pdf)$/i.test(file.name) : false;

  const line =
    stage === "sending"
      ? `Sending the pages… ${Math.round(sent * 100)}%`
      : stage === "reading"
        ? isScan
          ? "Reading the pages… scans are read by Sarvam Vision"
          : "Reading the pages…"
        : stage === "waking"
          ? "Waking the Brain…"
          : stage === "meeting"
            ? meetingLine(brain)
            : "The world is awake.";
  const secs = Math.floor(elapsed / 1000);

  return (
    <motion.div
      className="texture fixed inset-0 z-[95] bg-ink"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6, ease }}
      role="dialog"
      aria-modal="true"
      aria-label="Adding your book"
    >
      <Dust count={60} />

      <button
        onClick={onClose}
        aria-label="Close"
        className="glass absolute top-4 right-4 z-10 grid h-9 w-9 place-items-center rounded-full text-text-3 hover:text-text"
      >
        <X size={16} />
      </button>

      <div className="relative z-10 flex flex-col items-center px-6 pt-[9vh] text-center">
        <div className="mb-5 grid h-9 w-9 place-items-center rounded-full border border-line-2">
          <EmberDot pulse={stage !== "awake"} />
        </div>
        <p className="mb-2 max-w-md truncate text-sm text-text-2">{book?.title ?? file?.name ?? "Your book"}</p>
        <p className="readout mb-3 text-[13px] text-text">{Math.round(pct * 100)}%</p>
        <TickProgress value={pct} ticks={44} label="Adding your book" />
        <AnimatePresence mode="wait">
          <motion.h2
            key={line}
            initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.5, ease }}
            className="display mt-8 text-2xl font-semibold text-text sm:text-4xl"
            aria-live="polite"
          >
            {line}
          </motion.h2>
        </AnimatePresence>
        {built && stage === "waking" && <p className="readout mt-3 text-text-3">{built}</p>}
        {/* the work, shown (labor illusion): every real step with a live count */}
        <ol className="mt-8 w-full max-w-sm space-y-2 text-left">
          {(
            [
              ["sending", "Sending the pages", file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : "done"],
              ["reading", "Reading the pages", book ? `${book.toc.length} chapters` : isScan ? "Sarvam Vision" : ""],
              ["waking", "Waking the Brain", "chapter 1"],
              ["meeting", meetingLine(brain).replace("…", ""), brain ? `${people} people` : ""],
            ] as [Stage, string, string][]
          ).map(([k, label, count]) => {
            const order: Stage[] = ["sending", "reading", "waking", "meeting", "awake"];
            const state = order.indexOf(stage) > order.indexOf(k) ? "done" : stage === k ? "now" : "next";
            return (
              <li key={k} className="flex items-center gap-3">
                <span
                  className={
                    state === "done"
                      ? "h-1.5 w-1.5 rounded-full bg-text-2"
                      : state === "now"
                        ? "breathe h-1.5 w-1.5 rounded-full bg-glow shadow-[0_0_8px_var(--glow)]"
                        : "h-1.5 w-1.5 rounded-full border border-line-2"
                  }
                />
                <span className={state === "next" ? "flex-1 text-sm text-text-3" : "flex-1 text-sm text-text"}>{label}</span>
                <span className="label normal-case tracking-normal">{state !== "next" ? count : ""}</span>
              </li>
            );
          })}
        </ol>
        {/* names found by the Brain, inked in vermilion */}
        {brain && brain.people.length > 0 && (
          <div className="mt-6 flex max-w-xl flex-wrap justify-center gap-x-4 gap-y-1">
            {brain.people.slice(0, 18).map((p, i) => (
              <motion.span
                key={p.name}
                initial={{ opacity: 0, y: 6, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ delay: 0.14 * i, duration: 0.6, ease }}
                className="glow-text font-serif text-lg italic"
              >
                {p.name}
              </motion.span>
            ))}
          </div>
        )}
        {stage === "waking" && !built && (
          <p className="readout mt-3 text-text-3">Sarvam 105B is reading chapter 1 so you can start in about a minute.</p>
        )}
        {error && (
          <div className="mt-6 w-full max-w-md text-left">
            <ErrorNote onRetry={() => (error.kind === "wake" && book ? void wake(book) : bookId ? void wakeExisting() : void upload())}>{error.text}</ErrorNote>
            {book && (
              <Link href={`/read/${book.id}`} className="mt-3 inline-block text-xs text-glow">
                Open the book anyway →
              </Link>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {stage === "awake" && book && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease }}
            className="absolute inset-x-0 bottom-20 z-10 flex flex-col items-center gap-3 px-6"
          >
            <div className="w-full max-w-md">
              <MetaConfirm bookId={book.id} onConfirmed={(title, author) => setBook({ ...book, title, author })} />
            </div>
            <p className="max-w-md text-center text-sm text-text-2">
              {people ? `${people} people are waiting in chapter 1.` : "Chapter 1 is ready."} The rest wakes as you read, never
              ahead of you.
            </p>
            <div className="flex gap-2">
              <Link
                href={`/read/${book.id}`}
                className="inline-flex items-center gap-2 rounded-full bg-glow px-5 py-2.5 text-sm font-medium text-ink shadow-[0_0_30px_-6px_var(--glow)] hover:bg-glow-2"
              >
                Open the book <ArrowRight size={15} />
              </Link>
              <Button variant="ghost" onClick={onClose}>
                Back to the shelf
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between px-5 py-4">
        <span className="readout flex items-center gap-2 text-text-2">
          <span className="breathe h-1.5 w-1.5 rounded-full bg-text" />
          {stage === "awake" ? "Ready" : line.replace(/….*/, "")}
          <span className="text-text-3">
            {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
          </span>
        </span>
        <span className="readout flex gap-4 text-text-3">
          <span>
            <CountUp value={people} className="text-people" /> people
          </span>
          <span>
            <CountUp value={places} className="text-places" /> places
          </span>
          <span>
            <CountUp value={threads} className="text-threads" /> open questions
          </span>
        </span>
      </div>
    </motion.div>
  );
}
