import { motion, useReducedMotion } from "motion/react";
import { local } from "@/lib/local";
import { ErrorBoundary } from "./ErrorBoundary";
import { cx } from "./kit";

/** What the reader page leaves behind for the cover (LC1): where the story is for this reader. */
export type CoverState = { mood?: string; place?: string | null; time?: string | null; chapter: number; chapters: number; people: string[]; fav?: string | null; progress: number };
export function saveCoverState(bookId: string, st: CoverState) {
  local.set(`cover:${bookId}`, st);
}
const MOOD_TINT: Record<string, string> = {
  calm: "rgba(255,236,236,0.05)", joyful: "rgba(255,214,190,0.12)", romantic: "rgba(var(--glow),0.18)", tense: "rgba(var(--glow),0.28)",
  sad: "rgba(90,110,150,0.16)", mysterious: "rgba(70,40,90,0.22)", eerie: "rgba(40,60,70,0.25)", grand: "rgba(255,220,180,0.14)",
};

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
// A colour family for each category, so a row of books never reads as placeholders (improvements 35).
const CLOTH: Record<string, [string, string, string]> = {
  fiction: ["#5a1524", "#17060b", "rgb(var(--glow))"],
  life_history: ["#4a3416", "#140d05", "rgb(222,170,90)"],
  self_help: ["#14443a", "#051410", "rgb(96,196,164)"],
  academic: ["#1b3050", "#070d17", "rgb(120,160,220)"],
  ideas: ["#35245a", "#0e0919", "rgb(170,140,230)"],
  poetry_plays: ["#4c1d48", "#150713", "rgb(220,120,200)"],
  children: ["#7a3a12", "#220f04", "rgb(245,160,80)"],
};
const GROUNDS = [
  ["#22325a", "#0b1222"],
  ["#1a2238", "#070a14"],
  ["#2c3a63", "#0e1428"],
  ["#1f2a44", "#090d1a"],
  ["#30344a", "#0c0e18"],
];

/**
 * A generated cover for any book: cloth ground, one ornament drawn from the title (rings, rays,
 * a horizon or stacked rules), a chrome title and a mono author line. Same title, same cover.
 */
export function Cover(p: Props) {
  // a cover that can't be drawn leaves a plain cloth block, never a blank app
  return (
    <ErrorBoundary fallback={<div className={cx("rounded-[6px] bg-[#1a2238]", p.className)} />}>
      <CoverArt {...p} />
    </ErrorBoundary>
  );
}
type Props = { title: string; author?: string | null; className?: string; small?: boolean; bookId?: string; category?: string | null };

function CoverArt({ title, author, className, small = false, bookId, category }: Props) {
  const reduce = useReducedMotion();
  const live = bookId ? local.get<CoverState | null>(`cover:${bookId}`, null) : null;
  const h = hash(title);
  const families = Object.values(CLOTH);
  // no category known: the title still picks a family
  const [a, b, accent] = CLOTH[category ?? ""] ?? (h % 2 ? families[(h >>> 9) % families.length] : [...GROUNDS[h % GROUNDS.length], "rgb(var(--glow))"]);
  const kind = (h >>> 3) % 4;
  const n = 3 + ((h >>> 6) % 5);
  return (
    <div className={cx("relative overflow-hidden rounded-[6px]", className)} style={{ background: `linear-gradient(160deg, ${a}, ${b})`, boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06), inset 6px 0 10px -6px rgba(0,0,0,0.8)" }}>
      <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
        {kind === 0 && Array.from({ length: n }, (_, i) => <circle key={i} cx="100" cy="128" r={22 + i * 14} fill="none" stroke="rgba(255,240,236,0.18)" strokeWidth={i === 0 ? 1.4 : 0.7} />)}
        {kind === 1 && Array.from({ length: n * 3 }, (_, i) => { const t = (i / (n * 3)) * Math.PI; return <line key={i} x1="100" y1="200" x2={100 + Math.cos(t) * 130} y2={200 - Math.sin(t) * 130} stroke="rgba(255,240,236,0.13)" strokeWidth="0.7" />; })}
        {kind === 2 && (
          <>
            <ellipse cx="100" cy="300" rx="170" ry="120" fill="#050203" stroke="rgba(255,246,244,0.7)" strokeWidth="0.8" />
            <ellipse cx="100" cy="300" rx="170" ry="126" fill="none" stroke="rgba(var(--glow),0.35)" strokeWidth="6" style={{ filter: "blur(4px)" }} />
          </>
        )}
        {kind === 3 && Array.from({ length: n + 3 }, (_, i) => <line key={i} x1="30" x2="170" y1={70 + i * 12} y2={70 + i * 12} stroke="rgba(255,240,236,0.14)" strokeWidth={i % 3 === 0 ? 1.2 : 0.5} />)}
        <circle cx="100" cy={kind === 0 ? 128 : 40} r="4" fill={accent} />
        <rect x="24" y="14" width="164" height="272" fill="none" stroke={accent} strokeOpacity="0.35" strokeWidth="0.8" />
      </svg>
      {/* LC1 living cover: the story so far, for this reader */}
      {live && (
        <>
          <motion.div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(90% 70% at 50% 35%, ${MOOD_TINT[live.mood ?? "calm"] ?? MOOD_TINT.calm}, transparent 75%)` }} animate={reduce ? {} : { opacity: [0.7, 1, 0.7] }} transition={{ duration: 7, repeat: Infinity }} />
          <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
            {(live.people ?? []).slice(0, 14).map((p, i, arr) => {
              const ph = hash(p);
              const x = 30 + (ph % 140), y = 40 + ((ph >>> 8) % 150);
              const fav = p === live.fav;
              const next = arr[i + 1];
              const nh = next ? hash(next) : 0;
              return (
                <g key={p}>
                  {next && <line x1={x} y1={y} x2={30 + (nh % 140)} y2={40 + ((nh >>> 8) % 150)} stroke="rgba(255,240,236,0.08)" strokeWidth="0.5" />}
                  <motion.circle cx={x} cy={y} r={fav ? 2.6 : 1.4} fill={fav ? "rgb(var(--glow))" : "rgba(255,246,244,0.75)"} animate={reduce ? {} : { opacity: [0.5, 1, 0.5] }} transition={{ duration: 2.5 + (ph % 30) / 10, repeat: Infinity, delay: (ph % 20) / 10 }} />
                </g>
              );
            })}
          </svg>
          {!reduce && <motion.span aria-hidden className="absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" initial={{ left: "-40%" }} animate={{ left: "140%" }} transition={{ duration: 3.5, repeat: Infinity, repeatDelay: 6 }} />}
          {/* progress along the spine */}
          <span className="absolute top-0 left-[7%] w-[2px] bg-maroon-3/80 shadow-[0_0_8px_rgba(var(--glow),0.8)]" style={{ height: `${Math.round((live.progress || 0) * 100)}%` }} />
        </>
      )}
      <div className={cx("absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent", small ? "p-2.5" : "p-4")}>
        {live && !small && (
          <div className="mb-1.5 font-mono text-[8.5px] tracking-[0.16em] text-maroon-3 uppercase">
            ch {live.chapter}
            {live.place ? ` · ${live.place}` : ""}
            {live.time && live.time !== "unknown" ? ` · ${live.time}` : ""}
          </div>
        )}
        <div className={cx("chrome font-serif leading-[1.05]", small ? "text-[13px]" : "text-[22px]")}>{title}</div>
        {author && <div className={cx("mt-1 font-mono tracking-wide text-ivory-3 uppercase", small ? "text-[7px]" : "text-[9px]")}>{author}</div>}
      </div>
      <span className="absolute inset-y-0 left-[7%] w-px bg-black/40" />
      <span className="absolute inset-y-0 left-[7.6%] w-px bg-white/[0.06]" />
    </div>
  );
}
