import { motion, useReducedMotion } from "motion/react";
import { local } from "@/lib/local";
import { ErrorBoundary } from "./ErrorBoundary";
import { coverArt, hash } from "./coverEngine";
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

/**
 * The cover of any book: a cloth and gilt binding from the cover engine (the same book always looks
 * the same), with the reader's own story laid over it once they've started (LC1).
 */
export function Cover(p: Props) {
  // a cover that can't be drawn leaves a plain cloth block, never a blank app
  return (
    <ErrorBoundary fallback={<div className={cx("rounded-[4px] bg-[#24070b]", p.className)} />}>
      <CoverArt {...p} />
    </ErrorBoundary>
  );
}
type Props = { title: string; author?: string | null; className?: string; small?: boolean; bookId?: string; category?: string | null };

function CoverArt({ title, author, className, small = false, bookId, category }: Props) {
  const reduce = useReducedMotion();
  const live = bookId ? local.get<CoverState | null>(`cover:${bookId}`, null) : null;
  const art = coverArt(title, author, category);
  return (
    <div role="img" aria-label={author ? `${title}, ${author}` : title} className={cx("relative overflow-hidden rounded-[4px]", className)} style={{ boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06), inset 6px 0 10px -6px rgba(0,0,0,0.8)" }}>
      {art.cover}
      {/* LC1 living cover: the story so far, for this reader */}
      {live && (
        <>
          <motion.div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(90% 70% at 50% 35%, ${MOOD_TINT[live.mood ?? "calm"] ?? MOOD_TINT.calm}, transparent 75%)` }} animate={reduce ? {} : { opacity: [0.7, 1, 0.7] }} transition={{ duration: 7, repeat: Infinity }} />
          <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
            {(live.people ?? []).slice(0, 14).map((p) => {
              const ph = hash(p);
              const fav = p === live.fav;
              return <motion.circle key={p} cx={30 + (ph % 140)} cy={40 + ((ph >>> 8) % 220)} r={fav ? 2.2 : 1} fill={fav ? "rgb(var(--glow))" : "rgba(255,246,244,0.55)"} animate={reduce ? {} : { opacity: [0.3, 0.9, 0.3] }} transition={{ duration: 2.5 + (ph % 30) / 10, repeat: Infinity, delay: (ph % 20) / 10 }} />;
            })}
          </svg>
          {!reduce && <motion.span aria-hidden className="absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" initial={{ left: "-40%" }} animate={{ left: "140%" }} transition={{ duration: 3.5, repeat: Infinity, repeatDelay: 6 }} />}
          {/* progress along the spine */}
          <span className="absolute top-0 left-[6%] w-[2px] bg-[#e6c77c]/80" style={{ height: `${Math.round((live.progress || 0) * 100)}%` }} />
          {!small && (
            <div className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-3 py-1 text-center font-mono text-[8.5px] tracking-[0.16em] text-[#e6c77c] uppercase">
              ch {live.chapter}
              {live.place ? ` · ${live.place}` : ""}
              {live.time && live.time !== "unknown" ? ` · ${live.time}` : ""}
            </div>
          )}
        </>
      )}
      <span className="absolute inset-y-0 left-[5%] w-px bg-black/45" />
      <span className="absolute inset-y-0 left-[5.6%] w-px bg-white/[0.07]" />
    </div>
  );
}
