"use client";

import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { fictionApi, type ThreadItem } from "@/lib/api-fiction";
import { Segmented, cx } from "@/components/ui";
import type { BlockProps } from "@/components/BlockHost";
import { Bare, Empty, INK, LoadState, Panel, Stat, useLoad } from "./instrument";

type Filter = "open" | "yours" | "all";

/**
 * F9 Open threads board (Sutra): every open question is a thread running from the page where it
 * opened to your page. Your own questions (pins, predictions) are vermilion; a sealed prediction is a
 * knot on its thread; a resolved thread ends tied off. Nothing beyond your page exists on the board.
 * Mount: Brain page / lens panel; "Before" moment of a session. Registry feature: `threads_board`.
 */
export function ThreadsBoard({
  bookId,
  position,
  onJump,
}: {
  bookId: string;
  position: number;
  onJump?: (position: number) => void;
}) {
  const { data, state, error, reload } = useLoad(() => fictionApi.threads(bookId, position), [bookId, position]);
  const [filter, setFilter] = useState<Filter>("open");
  const [hover, setHover] = useState<string | null>(null);
  const reduce = useReducedMotion();

  const items = useMemo(() => {
    const all = data?.items ?? [];
    if (filter === "open") return all.filter((t) => t.status === "open");
    if (filter === "yours") return all.filter((t) => t.yours);
    return all;
  }, [data, filter]);

  const W = 760;
  const L = 16;
  const R = 70;
  const ROW = 30;
  const H = Math.max(items.length, 1) * ROW + 40;
  const first = Math.min(...(data?.items.map((t) => t.opened_pos) ?? [0]), position);
  const x = (pos: number) => L + ((pos - first) / Math.max(position - first, 1)) * (W - L - R);
  const active = items.find((t) => t.id === hover) ?? null;

  return (
    <Panel
      kicker="open threads"
      title="What the book still owes you"
      readout={data && (
        <>
          <Stat n={data.counts.open} label="open" />
          <Stat n={data.counts.yours} label="yours" own />
          <Stat n={data.counts.resolved} label="tied off" />
        </>
      )}
      actions={
        <Segmented
          label="Which threads"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "open", label: "Open" },
            { value: "yours", label: "Yours" },
            { value: "all", label: "All" },
          ]}
        />
      }
    >
      <LoadState state={state} error={error} label="Gathering the loose threads up to your page…" what="Open threads" onRetry={reload} />
      {data && !items.length && <Empty>{filter === "yours" ? "Pin a question or seal a guess and it becomes your thread." : "No loose threads right now."}</Empty>}
      {data && items.length > 0 && (
        <>
          <div className="scrollbar-thin overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[560px]" role="img" aria-label="Open questions as threads from where they opened to your page">
              {/* your page: the "now" line */}
              <line x1={x(position)} x2={x(position)} y1={8} y2={H - 18} stroke={INK.own} strokeOpacity={0.5} strokeDasharray="2 4" />
              <text x={x(position) + 6} y={H - 6} fill={INK.own} fontSize={9} fontFamily="var(--font-geist-mono)" letterSpacing="0.14em">
                YOUR PAGE
              </text>
              {items.map((t, i) => (
                <Thread
                  key={t.id}
                  t={t}
                  y={24 + i * ROW}
                  x0={x(Math.min(t.opened_pos, position))}
                  x1={x(position)}
                  dim={hover !== null && hover !== t.id}
                  delay={reduce ? 0 : i * 0.05}
                  onHover={setHover}
                  onClick={() => onJump?.(t.opened_pos)}
                />
              ))}
            </svg>
          </div>
          <div className="mt-3 min-h-[3.5rem] rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
            {active ? (
              <>
                <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">
                  {active.kind === "pin" ? "your question" : active.kind === "envelope" ? "your sealed guess" : active.yours ? "the book's question · you guessed" : "the book's question"} · ch {active.chapter} ·{" "}
                  {active.status === "open" ? "still open" : "tied off"}
                </div>
                <p className={cx("font-serif text-[15px] leading-snug", active.yours ? "text-glow-2" : "text-text")}>{active.question}</p>
              </>
            ) : (
              <p className="text-sm text-text-3">Hover a thread to read its question. Tap to go to where it began.</p>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

function Thread({
  t,
  y,
  x0,
  x1,
  dim,
  delay,
  onHover,
  onClick,
}: {
  t: ThreadItem;
  y: number;
  x0: number;
  x1: number;
  dim: boolean;
  delay: number;
  onHover: (id: string | null) => void;
  onClick: () => void;
}) {
  const colour = t.yours ? INK.own : INK.threads;
  const end = t.status === "resolved" ? INK.gold : colour; // a closed loop turns gold
  const open = t.status === "open";
  // a gentle hand-drawn sag so threads read as fibre, not as bars
  const mid = (x0 + x1) / 2;
  const sag = Math.min(6, (x1 - x0) / 40);
  const d = `M ${x0} ${y} Q ${mid} ${y + sag} ${x1} ${y}`;
  const knotX = x0 + (x1 - x0) * 0.35;
  return (
    <g
      opacity={dim ? 0.25 : 1}
      style={{ cursor: "pointer", transition: "opacity .25s" }}
      onMouseEnter={() => onHover(t.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(t.id)}
      onBlur={() => onHover(null)}
      onClick={onClick}
      tabIndex={0}
      role="button"
      aria-label={t.question}
    >
      <rect x={x0 - 4} y={y - 12} width={x1 - x0 + 60} height={24} fill="transparent" />
      <circle cx={x0} cy={y} r={2.5} fill={colour} />
      <motion.path
        d={d}
        fill="none"
        stroke={colour}
        strokeWidth={t.yours ? 1.4 : 1}
        strokeOpacity={open ? 0.9 : 0.4}
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
      />
      {open ? (
        // loose end past your page: frayed, because only reading can close it
        <g stroke={colour} strokeOpacity={0.55} strokeWidth={0.8}>
          <path d={`M ${x1} ${y} q 10 -3 18 -6`} fill="none" />
          <path d={`M ${x1} ${y} q 11 0 20 1`} fill="none" />
          <path d={`M ${x1} ${y} q 9 3 16 7`} fill="none" />
        </g>
      ) : (
        // tied off: a small loop at the end
        <path d={`M ${x1 - 1} ${y} c 6 -7 12 -2 6 3 c -5 4 -8 -2 -6 -3`} fill="none" stroke={end} strokeOpacity={0.9} strokeWidth={1.2} />
      )}
      {t.envelope && (
        // a sealed prediction is a knot on the thread
        <g transform={`translate(${knotX} ${y + sag * 0.6})`}>
          <circle r={4.5} fill="#08090c" stroke={INK.own} strokeWidth={1.4} />
          <circle r={1.6} fill={t.envelope.status === "sealed" ? INK.own : INK.gold} />
        </g>
      )}
      <text x={x1 + 34} y={y + 3} fill={t.yours ? INK.own : INK.text3} fontSize={9} fontFamily="var(--font-geist-mono)">
        ch {t.chapter}
      </text>
    </g>
  );
}

/** BlockHost entry for `threads_board`. */
export default function ThreadsBoardBlock({ bookId, position }: BlockProps) {
  return (
    <Bare>
      <ThreadsBoard bookId={bookId} position={position} />
    </Bare>
  );
}
