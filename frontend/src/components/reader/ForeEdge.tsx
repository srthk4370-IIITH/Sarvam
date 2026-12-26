"use client";

import { AnimatePresence, motion } from "motion/react";
import { Lock } from "lucide-react";
import { useRef, useState } from "react";
import type { BookContents } from "@/lib/api";
import type { LooseThread } from "@/lib/threads";
import { GlowDefs } from "@/components/sutra";
import { cx } from "@/components/ui";

/**
 * The fore-edge: the closed book's page edges as a slim strip at the right. Top = start, bottom = end.
 * The read part is lit; the unread part is dark: the spoiler wall made visible.
 * Marks: chapter ticks; hmm pins as tabs (vermilion open, gold answered); sealed predictions as knots;
 * open questions as filaments that start where they were raised and run down into the dark, fading
 * (the book answers them, never where). Hover a mark for a card; click to jump. Drag to scrub within
 * read pages only.
 */
export function ForeEdge({
  book,
  position,
  threads,
  stop,
  onJump,
  paper,
}: {
  book: BookContents;
  position: number;
  threads: LooseThread[];
  /** soft stop marker for today's sitting, as a position */
  stop?: number | null;
  onJump: (position: number) => void;
  paper: "night" | "day";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ y: number; title: string; body: string; tone: "glow" | "gold" | "plain" | "lock" } | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const total = Math.max(book.total_positions, 1);
  const H = 1000;
  // A gentle loupe: early in a book the read part still gets at least 30% of the edge, so the
  // reader's marks have room. Order is kept; lit stays above dark.
  const f = Math.min(1, Math.max(0, position / total));
  const split = Math.max(f, Math.min(0.3, f * 6 + 0.08)) * H;
  const yOf = (p: number) => {
    const q = Math.max(0, Math.min(p, total));
    return q <= position ? (q / Math.max(position, 1)) * split : split + ((q - position) / Math.max(total - position, 1)) * (H - split);
  };
  const readY = yOf(position);

  const posFromEvent = (clientY: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return 0;
    const y = ((clientY - r.top) / r.height) * H;
    return Math.round(y <= split ? (y / Math.max(split, 1)) * position : position + ((y - split) / Math.max(H - split, 1)) * (total - position));
  };

  const day = paper === "day";
  const marks = threads.filter((t) => t.position !== null && t.position <= position);

  return (
    <div
      ref={ref}
      className="fixed top-16 right-1 bottom-24 z-20 hidden w-9 md:block"
      role="slider"
      aria-label="Where you are in the book. Lit pages are read; dark pages are not yet."
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={position}
      tabIndex={0}
      onKeyDown={(e) => {
        const prev = book.toc.filter((c) => c.start < position - 1).pop();
        if (e.key === "ArrowUp" && prev) onJump(prev.start);
      }}
      onPointerDown={(e) => {
        const p = posFromEvent(e.clientY);
        if (p <= position) {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setScrub(p);
        }
      }}
      onPointerMove={(e) => {
        const p = posFromEvent(e.clientY);
        const r = ref.current!.getBoundingClientRect();
        const y = e.clientY - r.top;
        if (scrub !== null) setScrub(Math.min(Math.max(p, 0), position));
        else if (p > position) setHover({ y, title: "Not read yet", body: "The rest of the book stays dark until you get there.", tone: "lock" });
        else {
          const ch = book.toc.find((c) => p >= c.start && p <= c.end);
          setHover((h) => (h && h.tone !== "lock" && h.tone !== "plain" ? h : { y, title: ch?.title ?? "", body: "Drag to go back here", tone: "plain" }));
        }
      }}
      onPointerUp={() => {
        if (scrub !== null) onJump(scrub);
        setScrub(null);
      }}
      onPointerLeave={() => {
        if (scrub === null) setHover(null);
      }}
    >
      <svg viewBox={`0 0 36 ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <GlowDefs id="edge-glow" />
        <defs>
          <linearGradient id="edge-read" x1="0" x2="1">
            <stop offset="0" stopColor={day ? "#d8cfbd" : "#3a352d"} />
            <stop offset="1" stopColor={day ? "#efe7d6" : "#5a5245"} />
          </linearGradient>
          <linearGradient id="fade-down" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--glow)" stopOpacity="0.9" />
            <stop offset="1" stopColor="var(--glow)" stopOpacity="0" />
          </linearGradient>
          <pattern id="leaves" width="36" height="3" patternUnits="userSpaceOnUse">
            <rect width="36" height="1" fill="rgba(0,0,0,0.18)" />
          </pattern>
        </defs>
        {/* the page block: read part lit, unread part dark */}
        <rect x={18} y={0} width={14} height={H} rx={2} fill={day ? "#2b2822" : "#0a0a0c"} stroke="rgba(255,255,255,0.08)" />
        <rect x={18} y={0} width={14} height={readY} rx={2} fill="url(#edge-read)" />
        <rect x={18} y={0} width={14} height={readY} fill="url(#leaves)" />
        {/* chapter ticks */}
        {book.toc.length <= 150 &&
          book.toc.map((c) => (
            <line
              key={c.index}
              x1={14}
              x2={18}
              y1={yOf(c.start)}
              y2={yOf(c.start)}
              stroke={c.start <= position ? (day ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.4)") : "rgba(255,255,255,0.12)"}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        {/* open-question filaments run into the dark and fade: the book answers them, never where */}
        {marks
          .filter((t) => !t.closed && t.kind !== "knot")
          .map((t, i) => {
            const y0 = yOf(t.position!);
            const y1 = Math.min(H, readY + 90 + (i % 3) * 30);
            return (
              <path
                key={`f-${t.id}`}
                d={`M${t.kind === "pin" ? 12 : 16} ${y0} C 4 ${(y0 + readY) / 2}, 10 ${readY}, ${8 + (i % 4) * 2} ${y1}`}
                stroke="url(#fade-down)"
                strokeOpacity={t.kind === "pin" ? 1 : 0.45}
                strokeWidth={t.kind === "pin" ? 1.2 : 0.8}
                fill="none"
                filter="url(#edge-glow)"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        {/* where you are */}
        <line x1={10} x2={36} y1={readY} y2={readY} stroke="var(--glow)" strokeWidth={1.5} filter="url(#edge-glow)" vectorEffect="non-scaling-stroke" />
        {/* today's soft stop */}
        {stop !== null && stop !== undefined && stop > position && (
          <line x1={18} x2={32} y1={yOf(stop)} y2={yOf(stop)} stroke="var(--glow)" strokeOpacity={0.6} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
        )}
      </svg>

      {/* marks as real elements, so they keep their shape and can be hovered and clicked */}
      {marks.map((t) => {
        const top = `${(yOf(t.position!) / H) * 100}%`;
        const gold = t.closed;
        const card = {
          y: 0,
          title: t.kind === "pin" ? (gold ? "Answered: your question" : "Your question") : t.kind === "knot" ? (gold ? "Opened prediction" : "Sealed prediction") : "The book asked",
          body: t.text,
          tone: (gold ? "gold" : t.kind === "question" ? "plain" : "glow") as "glow" | "gold" | "plain",
        };
        return (
          <button
            key={t.id}
            className="absolute -translate-y-1/2"
            style={{ top, left: t.kind === "pin" ? 4 : t.kind === "knot" ? 6 : 12 }}
            aria-label={`${card.title}: ${t.text}. Jump there.`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onJump(t.position!)}
            onMouseEnter={(e) => {
              const r = ref.current!.getBoundingClientRect();
              setHover({ ...card, y: e.currentTarget.getBoundingClientRect().top - r.top });
            }}
            onMouseLeave={() => setHover(null)}
          >
            {t.kind === "pin" ? (
              <span
                className={cx("block h-2 w-3.5 rounded-l-sm", gold ? "bg-gold" : "bg-glow shadow-[0_0_8px_var(--glow)]")}
              />
            ) : t.kind === "knot" ? (
              <span
                className={cx(
                  "grid h-3 w-3 place-items-center rounded-full border",
                  gold ? "border-gold" : "border-glow bg-glow/30 shadow-[0_0_8px_var(--glow)]",
                )}
              >
                <span className={cx("h-1 w-1 rounded-full", gold ? "bg-gold" : "bg-glow")} />
              </span>
            ) : (
              <span className="block h-1 w-1 rounded-full bg-glow/60" />
            )}
          </button>
        );
      })}

      <AnimatePresence>
        {(hover || scrub !== null) && (
          <motion.div
            initial={{ opacity: 0, x: 6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            className="glass pointer-events-none absolute right-11 w-60 -translate-y-1/2 rounded-lg px-3 py-2 text-left"
            style={{ top: scrub !== null ? `${(yOf(scrub) / H) * 100}%` : hover!.y }}
          >
            {scrub !== null ? (
              <>
                <div className="label mb-0.5">Go back to</div>
                <div className="text-[13px] text-text">{book.toc.find((c) => scrub >= c.start && scrub <= c.end)?.title}</div>
              </>
            ) : (
              <>
                <div
                  className={cx(
                    "label mb-0.5 flex items-center gap-1.5",
                    hover!.tone === "glow" && "text-glow",
                    hover!.tone === "gold" && "text-gold",
                  )}
                >
                  {hover!.tone === "lock" && <Lock size={10} />}
                  {hover!.title}
                </div>
                <div className="font-serif text-[14px] leading-snug text-text">{hover!.body}</div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
