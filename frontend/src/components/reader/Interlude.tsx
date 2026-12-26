"use client";

import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { MomentHost } from "@/components/blocks/reading";
import { Button, TickProgress, ease } from "@/components/ui";

/**
 * A breath mark between chapters: the only place the app speaks up unasked.
 * PRD 4.2a: at most ONE moment shows, in priority order envelope reveal > echo > prediction > wrap-up.
 * The choice is made on the server (GET /books/{id}/moment) and rendered by MomentHost.
 * "Continue" is always the biggest thing on screen.
 */
export function Interlude({
  bookId,
  chapter,
  chapterTitle,
  nextTitle,
  position,
  chapters,
  language,
  onContinue,
}: {
  bookId: string;
  chapter: number;
  chapterTitle: string;
  nextTitle: string | null;
  position: number;
  chapters: number;
  language: string;
  onContinue: () => void;
}) {
  const [dismissed, setDismissed] = useState(false);
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, ease }}
      className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center py-16"
      aria-label="End of chapter"
    >
      <div className="label mb-4 text-center">
        Breath mark · chapter {chapter} of {chapters - 1}
      </div>
      <h2 className="display text-center text-3xl font-semibold text-text">{chapterTitle}</h2>
      <div className="mx-auto my-8">
        <TickProgress value={chapter / Math.max(chapters - 1, 1)} ticks={Math.min(Math.max(chapters - 1, 8), 60)} label="Chapters read" />
      </div>

      {!dismissed && (
        <div className="moment-inline">
        <MomentHost
          bookId={bookId}
          position={position}
          chapter={chapter}
          event={nextTitle ? "chapter_end" : "book_end"}
          trigger={`${bookId}:${chapter}`}
          language={language}
          onClose={() => setDismissed(true)}
          onOneMore={() => onContinue()}
        />
        </div>
      )}
      <p className="mt-4 text-center text-[11px] text-text-3">One moment per break. Anything else waits for Today.</p>

      <div className="mt-10 flex justify-center">
        {nextTitle ? (
          <Button variant="primary" onClick={onContinue} className="px-6 py-3">
            Continue to {nextTitle.length > 30 ? "the next chapter" : nextTitle} <ArrowRight size={15} />
          </Button>
        ) : (
          <p className="font-serif text-xl text-text-2 italic">The end.</p>
        )}
      </div>
    </motion.section>
  );
}
