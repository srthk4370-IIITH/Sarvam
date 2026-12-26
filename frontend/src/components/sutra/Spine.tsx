"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { LooseThread } from "@/lib/threads";
import { cx } from "@/components/ui";
import { GlowDefs, Knot } from "./index";

function hue(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/**
 * A book as a tall spine on the shelf, with its loose threads hanging from the bottom:
 * one per open question the reader owns (pins), sealed prediction (knots) and question the
 * book has raised. Pull a thread (click, or drag it down) to open the book at that question.
 */
export function Spine({
  title,
  author,
  progress,
  chapterLabel,
  threads,
  pulledOut,
  onOpen,
  onPull,
  height = 280,
}: {
  title: string;
  author?: string | null;
  progress: number;
  chapterLabel?: string;
  threads: LooseThread[];
  pulledOut?: boolean;
  onOpen: () => void;
  onPull: (t: LooseThread) => void;
  height?: number;
}) {
  const h = hue(title);
  const [hover, setHover] = useState<LooseThread | null>(null);
  const shown = threads.filter((t) => !t.closed).slice(0, 5);
  const width = 64;
  return (
    <div className="relative flex flex-col items-center" style={{ width: width + 40 }}>
      <motion.button
        onClick={onOpen}
        aria-label={`Open ${title}${progress ? `, ${Math.round(progress * 100)}% read` : ""}`}
        className="group relative rounded-[3px] text-left outline-none"
        style={{ width, height }}
        initial={false}
        animate={{ y: pulledOut ? -16 : 0 }}
        whileHover={{ y: pulledOut ? -20 : -6 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
      >
        <div
          className={cx(
            "absolute inset-0 overflow-hidden rounded-[3px] border transition",
            pulledOut ? "border-glow/40 shadow-[0_0_40px_-10px_var(--glow)]" : "border-white/10 group-hover:border-white/20",
          )}
          style={{
            background: `linear-gradient(90deg, hsl(${h} 22% 7%) 0%, hsl(${h} 26% 15%) 18%, hsl(${h} 24% 11%) 60%, hsl(${h} 22% 6%) 100%)`,
          }}
        >
          {/* bands, like a cloth binding */}
          <div className="absolute inset-x-0 top-5 h-px bg-white/15" />
          <div className="absolute inset-x-0 top-7 h-px bg-white/10" />
          <div className="absolute inset-x-0 bottom-9 h-px bg-white/10" />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent_30%,rgba(255,255,255,0.06)_45%,transparent_60%)]" />
          <div className="absolute inset-x-0 top-10 bottom-12 flex items-center justify-center">
            <span className="max-h-full overflow-hidden font-serif text-[15px] whitespace-nowrap text-white/85 italic [writing-mode:vertical-rl] rotate-180">
              {title}
            </span>
          </div>
          {author && (
            <span className="absolute inset-x-0 bottom-3 truncate px-1 text-center font-mono text-[8px] tracking-wider text-white/40 uppercase">
              {author.split(" ").slice(-1)[0]}
            </span>
          )}
          {/* how far in: a lit edge */}
          {progress > 0 && (
            <div className="absolute top-0 right-0 w-[2px] bg-glow shadow-[0_0_8px_var(--glow)]" style={{ height: `${Math.max(progress * 100, 3)}%` }} />
          )}
        </div>
      </motion.button>

      {/* loose threads */}
      <svg width={width + 40} height={110} className="-mt-px overflow-visible" aria-hidden={!shown.length}>
        <GlowDefs id={`spine-glow-${h}`} />
        {shown.map((t, i) => {
          const x0 = shown.length === 1 ? 20 + width / 2 : 14 + (i * (width + 12)) / (shown.length - 1);
          const len = 56 + ((i * 37 + t.text.length * 7) % 44);
          const dx = (i % 2 ? 1 : -1) * (6 + (i * 5) % 9);
          const active = hover?.id === t.id;
          const opacity = t.kind === "question" ? 0.55 : 1;
          return (
            <g
              key={t.id}
              className="sway cursor-pointer"
              style={{ animationDelay: `${-i * 1.3}s`, transformOrigin: `${x0}px 0px`, transformBox: "view-box" }}
              onMouseEnter={() => setHover(t)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onPull(t)}
              role="button"
              tabIndex={0}
              aria-label={`Pull the thread: ${t.text}`}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPull(t)}
            >
              {/* generous invisible hit area (Fitts) */}
              <path d={`M${x0} 0 Q ${x0 + dx} ${len * 0.6} ${x0 + dx * 0.4} ${len}`} stroke="transparent" strokeWidth={14} fill="none" />
              <path
                d={`M${x0} 0 Q ${x0 + dx} ${len * 0.6} ${x0 + dx * 0.4} ${len + (active ? 8 : 0)}`}
                stroke="var(--glow)"
                strokeOpacity={active ? 1 : opacity}
                strokeWidth={active ? 1.6 : 1}
                fill="none"
                filter={`url(#spine-glow-${h})`}
                style={{ transition: "all 300ms" }}
              />
              {t.kind === "knot" ? (
                <foreignObject x={x0 + dx * 0.4 - 9} y={len - 4 + (active ? 8 : 0)} width={18} height={18}>
                  <Knot size={18} title="Sealed prediction" />
                </foreignObject>
              ) : t.kind === "pin" ? (
                <circle cx={x0 + dx * 0.4} cy={len + (active ? 8 : 0)} r={2.6} fill="var(--glow)" filter={`url(#spine-glow-${h})`} />
              ) : (
                <circle cx={x0 + dx * 0.4} cy={len + (active ? 8 : 0)} r={1.4} fill="var(--glow)" opacity={0.5} />
              )}
            </g>
          );
        })}
      </svg>
      <AnimatePresence>
        {hover && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="glass pointer-events-none absolute left-[calc(100%-8px)] z-30 w-56 rounded-lg px-3 py-2"
            style={{ top: height - 70 }}
          >
            <div className="label mb-0.5 text-glow">
              {hover.kind === "pin" ? "Your question" : hover.kind === "knot" ? "Sealed prediction" : "The book asks"}
            </div>
            <div className="font-serif text-[14px] leading-snug text-text">{hover.text}</div>
            <div className="label mt-1 normal-case tracking-normal">Pull to open the book here</div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-1 text-center">
        <div className="max-w-[104px] truncate text-[12px] text-text-2">{title}</div>
        <div className="label mt-0.5">
          {chapterLabel ?? (progress ? `${Math.round(progress * 100)}%` : "not started")}
          {shown.length ? ` · ${shown.length} loose` : ""}
        </div>
      </div>
    </div>
  );
}
