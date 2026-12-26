"use client";

/**
 * B1 "What was happening then" + B2 Era mind-mashup + B3 Mind in its time (PRD 7.4).
 * Feature id: `era_card` (offered "before" a chapter in the session loop).
 *
 * Two sides, never mixed: the person's state FROM THE BOOK (with its own line), and the era
 * OUTSIDE THE BOOK (model knowledge, labelled, with a confidence). The comparison between them
 * ("mind in its time") sits between the two, and only uses the book side as the book gives it.
 * The book side of the current chapter appears once the reader finishes that chapter.
 */

import { useEffect, useState } from "react";
import { nfApi, type EraCard as Era } from "@/lib/api-nonfiction";
import { cx } from "@/components/ui";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { BookBadge, Glass, LoadState, Micro, NF, OutsideBadge, Quote, useJump, useLoad } from "./kit";

const FELT: { key: keyof Era["felt_like"]; label: string }[] = [
  { key: "sights_and_sounds", label: "Sights & sounds" },
  { key: "everyday_life", label: "Everyday life" },
  { key: "worries", label: "What people feared" },
  { key: "hopes_and_beliefs", label: "What people hoped" },
  { key: "how_news_travelled", label: "How news travelled" },
];

export default function EraCard({ bookId, position, chapter, onJump }: NonfictionBlockProps) {
  const [ch, setCh] = useState(chapter);
  useEffect(() => setCh(chapter), [chapter]);
  const { data, state, error, reload } = useLoad(() => nfApi.era(bookId, ch, position), [bookId, ch, position]);
  const jump = useJump(bookId, onJump);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCh((c) => Math.max(0, c - 1))}
            disabled={ch <= 0}
            className="rounded-full border border-white/[0.08] px-2 py-0.5 font-mono text-[10px] text-text-3 hover:text-text"
            aria-label="Earlier chapter"
          >
            ←
          </button>
          <span className="px-2 font-mono text-[10px] uppercase tracking-[0.14em] text-text-2">ch {ch}</span>
          <button
            onClick={() => setCh((c) => Math.min(chapter, c + 1))}
            disabled={ch >= chapter}
            className="rounded-full border border-white/[0.08] px-2 py-0.5 font-mono text-[10px] text-text-3 hover:text-text disabled:opacity-30"
            aria-label="Later chapter"
          >
            →
          </button>
        </div>
        {data?.years && (
          <span className="font-mono text-[11px] tabular-nums text-[#d9b56f]">
            {data.years[0] === data.years[1] ? data.years[0] : `${data.years[0]}–${data.years[1]}`}
            {data.years_approx && " ≈"}
          </span>
        )}
      </div>

      <LoadState
        state={state}
        error={error}
        hasData={!!data}
        onRetry={reload}
        what="The era card"
        lines={["Finding the years the book gives…", "Gathering what the wider world was doing…", "Keeping the book and the world apart…"]}
      />

      {data && (
        <div className={cx("space-y-3 transition-opacity", state === "loading" && "opacity-50")}>
          <div>
            <Micro className="mb-1">{data.title.replace(/^Chapter\s+[IVXLC\d]+\.\s*/i, "")}</Micro>
            <h3 className="font-serif text-xl italic leading-snug text-text">{data.headline}</h3>
          </div>

          {/* B3: from the book */}
          <Glass>
            <div className="mb-2 flex items-center justify-between">
              <Micro>{data.subject} · in the book</Micro>
              <BookBadge />
            </div>
            {data.book_side ? (
              <>
                <p className="text-sm leading-relaxed text-text-2">{data.book_side.state}</p>
                <Quote evidence={data.book_side.evidence} onJump={jump} className="mt-3" />
              </>
            ) : (
              <p className="text-sm text-text-3">Their state of mind here shows once you finish this chapter.</p>
            )}
          </Glass>

          {/* B3: mind in its time */}
          {data.contrast && (
            <div className="relative px-4 py-1">
              <span aria-hidden className="absolute bottom-0 left-4 top-0 w-px bg-gradient-to-b from-white/20 via-white/10 to-white/20" />
              <div className="pl-4">
                <Micro className="mb-1">Mind in its time</Micro>
                <p className="font-serif text-[0.98rem] italic leading-relaxed text-text">{data.contrast}</p>
              </div>
            </div>
          )}

          {/* B1 + B2: outside the book */}
          <Glass className="border-dashed">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <Micro>The world around them</Micro>
              <OutsideBadge confidence={data.confidence} />
            </div>
            {!!data.happening.length && (
              <ul className="mb-4 space-y-2">
                {data.happening.map((h, i) => (
                  <li key={i} className="flex gap-3 text-sm leading-snug text-text-2">
                    <span className="w-12 shrink-0 pt-0.5 font-mono text-[9px] uppercase tracking-[0.14em]" style={{ color: NF.outside }}>
                      {h.scope}
                    </span>
                    <span>{h.text}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.06]">
              {FELT.filter((f) => data.felt_like[f.key]).map((f) => (
                <div key={f.key} className="bg-[#0a0a0e] px-3 py-2">
                  <Micro className="mb-0.5">{f.label}</Micro>
                  <p className="text-[13px] leading-snug text-text-2">{data.felt_like[f.key]}</p>
                </div>
              ))}
            </div>
            {data.climate && (
              <div className="mt-3">
                <Micro className="mb-1">The mood of the time</Micro>
                <p className="text-sm leading-relaxed text-text-2">{data.climate}</p>
              </div>
            )}
            <p className="mt-3 text-[11px] leading-snug text-text-3">{data.outside_label}</p>
          </Glass>
        </div>
      )}
    </div>
  );
}
