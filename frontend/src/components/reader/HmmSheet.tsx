"use client";

import { motion } from "motion/react";
import { CornerDownLeft } from "lucide-react";
import { useState } from "react";
import type { Pin } from "@/lib/api";
import { ComingSoon, ErrorNote, Sheet, cx, ease } from "@/components/ui";

/** Hmm pins: questions the reader owns. They chime when the book answers them. */
export function HmmSheet({
  open,
  onClose,
  pins,
  soon,
  onPin,
}: {
  open: boolean;
  onClose: () => void;
  pins: Pin[];
  soon: boolean;
  onPin: (question: string) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const open_ = pins.filter((p) => !p.answered);
  const answered = pins.filter((p) => p.answered);

  return (
    <Sheet open={open} onClose={onClose} title="Hmm…" kicker="Questions you're carrying" width="min(400px, 100vw)">
      {soon ? (
        <ComingSoon what="Hmm pins" />
      ) : (
        <>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!q.trim()) return;
              setBusy(true);
              setErr("");
              try {
                await onPin(q.trim());
                setQ("");
              } catch (x) {
                setErr(x instanceof Error ? x.message : "Couldn't pin that.");
              } finally {
                setBusy(false);
              }
            }}
            className="mb-2 flex items-center gap-2 border-b border-line-2 pb-2 focus-within:border-glow/60"
          >
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="What are you wondering?"
              aria-label="What are you wondering?"
              className="min-w-0 flex-1 bg-transparent py-2 font-serif text-lg text-text placeholder:text-text-3 focus:outline-none"
            />
            <button type="submit" disabled={!q.trim() || busy} aria-label="Pin question" className="text-glow disabled:opacity-30">
              <CornerDownLeft size={16} />
            </button>
          </form>
          <p className="mb-6 text-xs text-text-3">We won&apos;t answer it. The book will, and you&apos;ll hear a chime.</p>
          {err && <ErrorNote>{err}</ErrorNote>}

          <ul className="space-y-2">
            {[...answered, ...open_].map((p) => (
              <motion.li
                key={p.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ease }}
                className={cx(
                  "flex items-start gap-3 rounded-xl border px-4 py-3",
                  p.answered ? "border-glow/30 bg-glow/5" : "border-line",
                )}
              >
                <span
                  className={cx("mt-2 h-1.5 w-1.5 shrink-0 rounded-full", p.answered ? "bg-glow" : "bg-text-3")}
                  aria-hidden
                />
                <div>
                  <p className="font-serif text-[16px] text-text">{p.question}</p>
                  <p className={cx("mt-0.5 font-mono text-[10px]", p.answered ? "text-glow" : "text-text-3")}>
                    {p.answered ? "the book has answered this" : "waiting for the book"}
                  </p>
                </div>
              </motion.li>
            ))}
          </ul>
          {!pins.length && (
            <p className="py-6 text-center font-serif text-text-3 italic">Nothing pinned yet. Wonder out loud.</p>
          )}
        </>
      )}
    </Sheet>
  );
}
