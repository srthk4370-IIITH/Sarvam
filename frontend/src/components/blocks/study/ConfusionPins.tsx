"use client";

/**
 * A4 Confusion pins. "??" on a paragraph pins it (with an optional note). Nothing is explained on the spot
 * (desirable difficulty): as the reader moves on, Prism watches later passages and flags the pin resolved when
 * one clears it up. Unresolved pins resurface after a day; resolved ones surface once with the passage that explained them.
 */

import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, CircleHelp, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { studyApi, type ConfusionPin, type Confusions } from "@/lib/api-study";
import { Button, cx, ease } from "@/components/ui";
import { Failure, Panel, SourceChip, Thinking, useAsync, type StudyProps } from "./kit";

/** The "??" button for a paragraph. Mount next to each passage (or in the selection menu). */
export function ConfusionMark({
  bookId,
  position,
  onPinned,
  className,
}: {
  bookId: string;
  /** Any sentence position inside the paragraph. */
  position: number;
  onPinned?: (pin: ConfusionPin) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function pin() {
    setState("busy");
    try {
      const p = await studyApi.confuse(bookId, position, note.trim() || undefined);
      setState("done");
      setOpen(false);
      onPinned?.(p);
    } catch {
      setState("error");
    }
  }

  return (
    <span className={cx("relative inline-block", className)}>
      <button
        onClick={() => (state === "done" ? null : setOpen((o) => !o))}
        aria-label={state === "done" ? "Confusion pinned" : "Pin this paragraph as confusing"}
        title="Confusing? Pin it, the book may clear it up later"
        className={cx(
          "rounded-full px-1.5 font-mono text-[11px] transition",
          state === "done" ? "text-[#e4572e]" : "text-text-3 hover:bg-surface-2 hover:text-[#e4572e]",
        )}
      >
        ??
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ ease, duration: 0.2 }}
            className="glass absolute right-0 z-30 mt-1 w-64 rounded-xl p-3"
          >
            <input
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void pin()}
              placeholder="What's confusing? (optional)"
              aria-label="What's confusing?"
              className="w-full border-b border-line-2 bg-transparent py-1 text-sm text-text placeholder:text-text-3 focus:border-[#e4572e]/60 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[11px] text-text-3">{state === "error" ? "Couldn't pin. Try again." : "We'll watch for the answer."}</span>
              <Button variant="ghost" onClick={pin} disabled={state === "busy"}>
                Pin
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </span>
  );
}

/** The list of pins with their status; also the source of "resurface" items for Today. */
export function ConfusionPins({ bookId, position, onJump, refreshKey }: StudyProps & { refreshKey?: number }) {
  const list = useAsync<Confusions>();
  const load = list.run;
  useEffect(() => {
    void load(() => studyApi.confusions(bookId, position));
  }, [bookId, position, refreshKey, load]);

  async function act(pin: ConfusionPin, action: "seen" | "resolve" | "reopen" | "delete") {
    await studyApi.actConfusion(bookId, pin.id, action).catch(() => null);
    void load(() => studyApi.confusions(bookId, position));
  }

  const d = list.data;
  const pins = d ? [...d.pins].sort((a, b) => Number(b.resurface) - Number(a.resurface) || b.created - a.created) : [];
  return (
    <Panel
      kicker="Confusion pins"
      title="Still foggy"
      aside={d ? <span className="font-mono text-[11px] text-text-3">{d.open} open · {d.resolved} cleared</span> : null}
    >
      {list.busy && !d && <Thinking label="Checking whether later pages cleared things up" />}
      <Failure error={list.error} onRetry={list.retry} />
      {d && !pins.length && (
        <p className="py-6 text-center font-serif text-text-3 italic">Tap ?? on a paragraph that loses you. Often the book explains it a few pages on.</p>
      )}
      <ul className="space-y-3">
        {pins.map((p) => (
          <motion.li
            key={p.id}
            layout
            className={cx("rounded-xl border p-4", p.status === "resolved" ? "border-line-2 bg-surface" : "border-[#e4572e]/30", p.resurface && "ring-1 ring-[#e4572e]/40")}
          >
            <div className="mb-1 flex items-center justify-between">
              <span className={cx("label flex items-center gap-1.5", p.status === "resolved" ? "text-text-2" : "text-[#e4572e]")}>
                {p.status === "resolved" ? <CheckCircle2 size={11} /> : <CircleHelp size={11} />}
                {p.status === "resolved" ? (p.resolved_by?.by_reader ? "You cleared this" : "The book cleared this up") : "Waiting for the book"}
              </span>
              {p.resurface && <span className="font-mono text-[10px] text-[#e4572e] uppercase">back for you</span>}
            </div>
            {p.note && <p className="font-serif text-[16px] text-text">“{p.note}”</p>}
            <SourceChip source={{ text: p.text.length > 240 ? `${p.text.slice(0, 240)}…` : p.text, position: p.position }} onJump={onJump} compact />
            {p.status === "resolved" && p.resolved_by?.text && (
              <div className="mt-3">
                <div className="label mb-1">Explained here</div>
                <SourceChip source={{ text: p.resolved_by.text, position: p.resolved_by.position ?? p.position }} onJump={onJump} compact />
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-1">
              {p.status === "resolved" && !p.seen_resolution && (
                <Button variant="quiet" onClick={() => void act(p, "seen")}>Got it</Button>
              )}
              {p.status === "open" && (
                <Button variant="quiet" onClick={() => void act(p, "resolve")}>
                  <CheckCircle2 size={13} /> It makes sense now
                </Button>
              )}
              {p.status === "resolved" && (
                <Button variant="quiet" onClick={() => void act(p, "reopen")}>
                  <RotateCcw size={13} /> Still confused
                </Button>
              )}
              <Button variant="quiet" onClick={() => void act(p, "delete")}>
                <Trash2 size={13} />
              </Button>
            </div>
          </motion.li>
        ))}
      </ul>
    </Panel>
  );
}
