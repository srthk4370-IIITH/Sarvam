"use client";

/**
 * P1 Expressive recital: a poem (whole short chapter) or the passage at a line, read slowly by Bulbul.
 * Pace is the reader's to set (hand them the controls). Only what has been read is recited.
 */

import { Pause, Play } from "lucide-react";
import { useState } from "react";
import { studyApi, type Recital as R } from "@/lib/api-study";
import { Button } from "@/components/ui";
import { Failure, Panel, Thinking, useAsync, useClips, type StudyProps } from "./kit";

const PACES = [
  { v: 0.75, label: "Slow" },
  { v: 0.85, label: "Recital" },
  { v: 1.0, label: "Natural" },
];

export function Recital({
  bookId,
  position,
  chapter,
  language,
  linePosition,
  wholeChapter = true,
}: StudyProps & { linePosition?: number; wholeChapter?: boolean }) {
  const [pace, setPace] = useState(0.85);
  const rec = useAsync<R>();
  const { play, stop, playing } = useClips();

  async function go() {
    if (playing) return stop();
    const r =
      rec.data && rec.data.pace === pace
        ? rec.data
        : await rec.run(() =>
            studyApi.recite(bookId, {
              reader_position: position,
              chapter: wholeChapter ? chapter : undefined,
              position: wholeChapter ? undefined : linePosition ?? position,
              language,
              pace,
            }),
          );
    if (r) void play(r.audios);
  }

  return (
    <Panel kicker="Recital · Bulbul" title="Hear it read slowly">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={() => void go()} disabled={rec.busy}>
          {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Pause" : "Recite"}
        </Button>
        <div role="radiogroup" aria-label="Pace" className="flex gap-1">
          {PACES.map((p) => (
            <button
              key={p.v}
              role="radio"
              aria-checked={pace === p.v}
              onClick={() => setPace(p.v)}
              className={`rounded-full px-3 py-1 font-mono text-[11px] uppercase tracking-wider ${pace === p.v ? "bg-surface-2 text-text" : "text-text-3 hover:text-text"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {rec.busy && <Thinking label="Preparing the voice" steps={["Taking the lines you've read", "Bulbul is reciting"]} />}
      <Failure error={rec.error} onRetry={rec.retry} />
      {rec.data && (
        <div className="mt-4 space-y-2 font-serif text-[17px] leading-relaxed text-text-2">
          {rec.data.spoken_text.split("\n").map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </div>
      )}
    </Panel>
  );
}
