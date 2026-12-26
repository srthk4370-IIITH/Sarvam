"use client";

import { AnimatePresence, motion } from "motion/react";
import { CornerUpLeft, X } from "lucide-react";
import { useEffect, useState } from "react";
import { fictionApi, type Cliff } from "@/lib/api-fiction";
import { ease } from "@/components/ui";

/** F6: call when listening stops (pause, app hidden, end of session). Fire-and-forget. */
export function saveCliff(bookId: string, position: number): Promise<Cliff | null> {
  return fictionApi.saveCliff(bookId, position).catch(() => null);
}

/**
 * F6 Cliff bookmark: on return, offer to resume one beat before where the audio stopped,
 * with the lead-in lines shown so the reader re-enters mid-thought. Mount on reader open.
 */
export function CliffResume({
  bookId,
  currentPosition,
  onJump,
}: {
  bookId: string;
  currentPosition?: number;
  onJump: (chapter: number, page: number, position: number) => void;
}) {
  const [cliff, setCliff] = useState<Cliff | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    fictionApi.cliff(bookId).then(setCliff).catch(() => setCliff(null));
  }, [bookId]);

  const show =
    !hidden && cliff?.stopped_at != null && cliff.chapter != null && cliff.page != null && cliff.resume_at != null &&
    (currentPosition == null || Math.abs(currentPosition - cliff.stopped_at) > 1);

  return (
    <AnimatePresence>
      {show && cliff && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          transition={{ duration: 0.4, ease }}
          className="relative max-w-md rounded-2xl border border-white/10 bg-[#08090c]/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl"
        >
          <button onClick={() => setHidden(true)} aria-label="Dismiss" className="absolute right-3 top-3 text-text-3 hover:text-text">
            <X size={14} />
          </button>
          <div className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-text-3">
            <span className="h-1.5 w-1.5 rounded-full bg-glow" /> you stopped listening here
          </div>
          {cliff.lead_in && <p className="mb-3 line-clamp-3 font-serif text-[15px] italic leading-relaxed text-text-2">“{cliff.lead_in}”</p>}
          <button
            onClick={() => {
              onJump(cliff.chapter!, cliff.page!, cliff.resume_at!);
              setHidden(true);
            }}
            className="inline-flex items-center gap-2 rounded-full border border-glow/50 px-3 py-1.5 text-sm text-glow-2 transition hover:bg-glow/10"
          >
            <CornerUpLeft size={14} /> Pick up one beat before
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
