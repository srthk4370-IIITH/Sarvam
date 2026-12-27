import { cx } from "./kit";

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
const GROUNDS = [
  ["#3a0d17", "#12060a"],
  ["#1c1416", "#070405"],
  ["#4a1220", "#160609"],
  ["#2a1115", "#0b0507"],
  ["#331a1e", "#0e0708"],
];

/**
 * A generated cover for any book: cloth ground, one ornament drawn from the title (rings, rays,
 * a horizon or stacked rules), a chrome title and a mono author line. Same title, same cover.
 */
export function Cover({ title, author, className, small = false }: { title: string; author?: string | null; className?: string; small?: boolean }) {
  const h = hash(title);
  const [a, b] = GROUNDS[h % GROUNDS.length];
  const kind = (h >> 3) % 4;
  const n = 3 + ((h >> 6) % 5);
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
        <circle cx="100" cy={kind === 0 ? 128 : 40} r="3" fill="rgb(226,100,120)" />
      </svg>
      <div className={cx("absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent", small ? "p-2.5" : "p-4")}>
        <div className={cx("chrome font-serif leading-[1.05]", small ? "text-[13px]" : "text-[22px]")}>{title}</div>
        {author && <div className={cx("mt-1 font-mono tracking-wide text-ivory-3 uppercase", small ? "text-[7px]" : "text-[9px]")}>{author}</div>}
      </div>
      <span className="absolute inset-y-0 left-[7%] w-px bg-black/40" />
      <span className="absolute inset-y-0 left-[7.6%] w-px bg-white/[0.06]" />
    </div>
  );
}
