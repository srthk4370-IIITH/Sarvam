import type { ReactNode } from "react";
import { local } from "@/lib/local";
import { classicArt, type Art } from "./ClassicCovers";

/**
 * The cover engine: every book gets a cloth-and-gilt binding of one family with the two hand-drawn
 * ClassicCovers. Procedural SVG, the same book always gets the same cover: cloth, border, motif (chosen
 * from the category), divider and layout come from an unsigned hash of title and author. Titles are
 * HTML over the art, so long and Indic titles wrap and shape properly. Original artwork only.
 */

/** A cover carries the title, not the subtitle. */
export function coverTitle(t: string) {
  const short = t.split(/\s*[:;(]\s*|,\s+(?:or|being)\s+/i)[0].trim() || t.trim();
  const chars = [...short];
  return chars.length > 60 ? chars.slice(0, 58).join("").replace(/\s+\S*$/, "") + "…" : short;
}

export function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Categories seen on the shelf, so a book has the same motif on screens that don't pass one.
const CATS = "cover:categories";
let known: Record<string, string> | null = null;
const keyOf = (title: string) => coverTitle(title).toLowerCase();
const cats = () => (known ??= local.get<Record<string, string>>(CATS, {}) ?? {});
export function rememberCategories(books: { title: string; genre?: { primary?: string | null } | null }[]) {
  let changed = false;
  for (const b of books) {
    const c = b.genre?.primary;
    if (c && cats()[keyOf(b.title)] !== c) {
      cats()[keyOf(b.title)] = c;
      changed = true;
    }
  }
  if (changed) local.set(CATS, cats());
}

// [light, dark] book cloths
const CLOTHS = {
  oxblood: ["#6b1d29", "#24070b"],
  claret: ["#5c1736", "#1e0612"],
  bottle: ["#24524c", "#0f2724"],
  moss: ["#3f4a22", "#161b0a"],
  navy: ["#22385c", "#0b1426"],
  aubergine: ["#42244f", "#170a1d"],
  tobacco: ["#5c3b1c", "#211307"],
  rust: ["#7a3618", "#2a1006"],
  slate: ["#35424c", "#11171c"],
  teal: ["#14505a", "#051d22"],
} as const;
type Cloth = keyof typeof CLOTHS;
const BY_CATEGORY: Record<string, Cloth[]> = {
  fiction: ["oxblood", "claret", "bottle", "aubergine", "navy"],
  life_history: ["tobacco", "oxblood", "moss", "slate"],
  self_help: ["teal", "bottle", "rust", "navy"],
  academic: ["navy", "slate", "bottle", "claret"],
  ideas: ["aubergine", "oxblood", "slate", "moss"],
  poetry_plays: ["claret", "aubergine", "teal", "oxblood"],
  children: ["rust", "teal", "claret", "moss"],
};

const INK = "#e6c77c";
type Draw = (gilt: string, h: number) => ReactNode;
const line = (gilt: string, width = 1) => ({ fill: "none", stroke: gilt, strokeWidth: width, strokeLinecap: "round" as const });
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const around = (n: number, f: (deg: number, i: number) => ReactNode) => range(n).map((i) => f((360 / n) * i, i));

// motifs, drawn around (0,0) inside a circle of radius 50
const laurel: Draw = (g) => (
  <>
    {([1, -1] as const).map((side) =>
      range(9).map((i) => {
        const phi = ((28 + i * 15) * Math.PI) / 180;
        const x = side * 42 * Math.sin(phi), y = 42 * Math.cos(phi);
        const a = (Math.atan2(side * Math.cos(phi), Math.sin(phi)) * 180) / Math.PI + side * 28;
        return <ellipse key={`${side}${i}`} cx={x} cy={y} rx="3" ry="8" transform={`rotate(${a} ${x} ${y})`} fill={g} />;
      }),
    )}
    <circle r="12" {...line(g, 0.7)} />
    <circle r="3" fill={g} />
  </>
);
const rosette: Draw = (g, h) => (
  <>
    {around(8 + (h % 3) * 2, (d) => <path key={d} d="M0 -8 C 14 -20 10 -40 0 -46 C -10 -40 -14 -20 0 -8 Z" transform={`rotate(${d})`} {...line(g, 0.9)} />)}
    <circle r="8" fill={g} />
    <circle r="48" {...line(g, 0.4)} />
  </>
);
const fan: Draw = (g) => (
  <g transform="translate(0 34)">
    {range(9).map((i) => {
      const a = -72 + i * 18;
      return (
        <g key={i} transform={`rotate(${a})`}>
          <line y2="-58" {...line(g, 0.6)} />
          <ellipse cy="-66" rx="6" ry="9" {...line(g, 0.9)} />
          <ellipse cy="-65" rx="2" ry="3.5" fill={g} />
        </g>
      );
    })}
    <circle r="7" fill={g} />
  </g>
);
const sunrise: Draw = (g) => (
  <g transform="translate(0 16)">
    {range(15).map((i) => {
      const t = Math.PI * (i / 14);
      const r = i % 2 ? 44 : 56;
      return <line key={i} x1={-Math.cos(t) * 24} y1={-Math.sin(t) * 24} x2={-Math.cos(t) * r} y2={-Math.sin(t) * r} {...line(g, i % 2 ? 0.7 : 1.3)} />;
    })}
    <path d="M-18 0 A18 18 0 0 1 18 0 Z" fill={g} />
    <path d="M-56 6 H56 M-40 13 H40 M-22 20 H22" {...line(g, 0.8)} />
  </g>
);
const compass: Draw = (g) => (
  <>
    <circle r="46" {...line(g, 1)} />
    <circle r="38" {...line(g, 0.4)} />
    {around(24, (d) => <line key={d} y1="-46" y2="-41" transform={`rotate(${d})`} {...line(g, 0.6)} />)}
    {around(4, (d) => <path key={d} d="M0 -36 L6 -6 L0 0 L-6 -6 Z" transform={`rotate(${d})`} fill={g} />)}
    {around(4, (d) => <path key={d} d="M0 -24 L4 -4 L-4 -4 Z" transform={`rotate(${d + 45})`} {...line(g, 0.7)} />)}
  </>
);
const orrery: Draw = (g, h) => (
  <>
    {[0, 60, 120].map((d) => <ellipse key={d} rx="48" ry="17" transform={`rotate(${d + (h % 30)})`} {...line(g, 0.8)} />)}
    <circle r="9" fill={g} />
    <circle cx="44" cy="-22" r="3" fill={g} />
    <circle cx="-38" cy="27" r="2.2" fill={g} />
  </>
);
const lyre: Draw = (g) => (
  <>
    <path d="M-14 34 C -44 14 -36 -22 -20 -30 C -8 -36 -18 -46 -28 -40 M14 34 C 44 14 36 -22 20 -30 C 8 -36 18 -46 28 -40" {...line(g, 2)} />
    <path d="M-24 -22 H24 M-18 34 H18 M-10 42 H10" {...line(g, 1.6)} />
    {[-9, -3, 3, 9].map((x) => <line key={x} x1={x} x2={x} y1="-22" y2="34" {...line(g, 0.6)} />)}
  </>
);
const moonStars: Draw = (g, h) => (
  <>
    <path d="M10 -32 A34 34 0 1 0 30 22 A27 27 0 1 1 10 -32 Z" fill={g} />
    {range(7).map((i) => {
      const x = 8 + ((h >>> i) % 34), y = -44 + i * 13;
      return <path key={i} d={`M${x} ${y - 5} L${x + 1.4} ${y - 1.4} L${x + 5} ${y} L${x + 1.4} ${y + 1.4} L${x} ${y + 5} L${x - 1.4} ${y + 1.4} L${x - 5} ${y} L${x - 1.4} ${y - 1.4} Z`} fill={g} opacity={i % 2 ? 0.6 : 1} />;
    })}
  </>
);
const tree: Draw = (g) => (
  <>
    <path d="M0 46 V-8 M0 14 L-20 -6 M0 6 L22 -14 M0 -8 L-12 -26 M0 -8 L10 -30 M-18 46 H18" {...line(g, 1.6)} />
    {([[-24, -10], [26, -18], [-15, -31], [12, -36], [0, -22], [-30, 6], [30, 2], [-4, -42], [18, -2], [-14, 2]] as const).map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={i % 3 ? 5 : 7} {...line(g, 0.9)} />
    ))}
  </>
);
const MOTIFS: Record<string, Draw[]> = {
  fiction: [fan, rosette, tree],
  life_history: [compass, laurel, tree],
  self_help: [sunrise, tree, compass],
  academic: [orrery, compass, rosette],
  ideas: [laurel, orrery, sunrise],
  poetry_plays: [lyre, rosette, moonStars],
  children: [moonStars, sunrise, tree],
};
const ALL_MOTIFS = [rosette, fan, laurel, tree, compass, sunrise];

function border(kind: number, g: string): ReactNode {
  const outer = <rect x="10" y="10" width="180" height="280" {...line(g, 1.2)} />;
  const inner = <rect x="15" y="15" width="170" height="270" {...line(g, 0.4)} />;
  const corners = [[15, 15, 1, 1], [185, 15, -1, 1], [15, 285, 1, -1], [185, 285, -1, -1]] as const;
  if (kind === 0) return <>{outer}{inner}{corners.map(([x, y]) => <rect key={`${x}${y}`} x={x - 3} y={y - 3} width="6" height="6" transform={`rotate(45 ${x} ${y})`} fill={g} />)}</>;
  if (kind === 1) return <>{outer}{inner}{corners.map(([x, y, sx, sy]) => <path key={`${x}${y}`} d={`M${x} ${y + sy * 26} Q ${x + sx * 4} ${y + sy * 4} ${x + sx * 26} ${y} M${x + sx * 5} ${y + sy * 14} A 9 9 0 0 ${sx * sy > 0 ? 0 : 1} ${x + sx * 14} ${y + sy * 5}`} {...line(g, 0.9)} />)}</>;
  if (kind === 2)
    return (
      <>
        <rect x="9" y="9" width="182" height="282" {...line(g, 0.6)} />
        <rect x="14" y="14" width="172" height="272" fill="none" stroke={g} strokeWidth="2.4" strokeDasharray="0.1 6.4" strokeLinecap="round" />
        <rect x="19" y="19" width="162" height="262" {...line(g, 0.6)} />
      </>
    );
  return <><path d="M12 290 V44 Q12 12 44 12 H156 Q188 12 188 44 V290 Z" {...line(g, 1.2)} /><path d="M18 284 V46 Q18 18 46 18 H154 Q182 18 182 46 V284 Z" {...line(g, 0.4)} /></>;
}

function divider(kind: number, y: number, g: string): ReactNode {
  if (kind === 0) return <><path d={`M58 ${y} H90 M110 ${y} H142`} {...line(g, 0.7)} /><path d={`M100 ${y - 4} L105 ${y} L100 ${y + 4} L95 ${y} Z`} fill={g} /></>;
  if (kind === 1) return <path d={`M66 ${y} q 8 -7 17 0 t 17 0 t 17 0 t 17 0`} {...line(g, 0.8)} />;
  return <><path d={`M70 ${y} H130`} {...line(g, 0.7)} />{[92, 100, 108].map((x) => <circle key={x} cx={x} cy={y + 5} r="1.4" fill={g} />)}</>;
}

/** Where things sit, per layout: title box (% of height), author line (%), motif centre and scale, divider y. */
const LAYOUTS = [
  { title: [9, 28], author: 39, motif: [100, 200, 1], rule: 136, panel: true },
  { title: [52, 29], author: 87, motif: [100, 90, 1], rule: 252, panel: true },
  { title: [13, 30], author: 87, motif: [100, 192, 0.95], rule: 136, panel: false },
] as const;

// A binding never changes once a reader has seen it, even if the book's category is only worked out later.
let looks: Record<string, string> | null = null;
function firstSeen(key: string, category: string) {
  looks ??= local.get<Record<string, string>>("cover:looks", {});
  if (looks[key] === undefined) {
    looks[key] = category;
    local.set("cover:looks", looks);
  }
  return looks[key];
}

/** A long name is cut off on a cover: the surname alone fits. */
const coverAuthor = (a: string) => (a.length > 18 ? (a.includes(",") ? a.split(",")[0] : a.split(/\s+/).pop()!) : a);

function generated(title: string, author: string | null | undefined, category: string | null | undefined): Art {
  const h = hash(`${title.toLowerCase()}|${(author ?? "").toLowerCase().trim()}`);
  const cat = firstSeen(keyOf(title), category ?? cats()[keyOf(title)] ?? "");
  const names = BY_CATEGORY[cat] ?? (Object.keys(CLOTHS) as Cloth[]);
  const [light, dark] = CLOTHS[names[h % names.length]];
  const motifs = MOTIFS[cat] ?? ALL_MOTIFS;
  const motif = motifs[(h >>> 4) % motifs.length];
  const layout = LAYOUTS[(h >>> 8) % LAYOUTS.length];
  const frame = (h >>> 12) % 4;
  const rule = (h >>> 16) % 3;
  const weave = (h >>> 20) % 3; // linen, ribbed or grained
  const len = [...title].length;
  // in cqw, so it scales with the cover; capped so the longest word never breaks
  const indic = /[\u0900-\u0DFF\u0600-\u06FF]/.test(title);
  const word = Math.max(...title.split(/\s+/).map((w) => [...w].length), 1);
  const size = Math.min(len <= 10 ? 15 : len <= 20 ? 12.5 : len <= 34 ? 10.5 : 8.5, (indic ? 75 : 118) / word, indic ? 11 : 15);
  // ids carry the colours and weave, so two covers sharing an id share the same paint
  const id = `cv${h.toString(36)}`;
  const gilt = `url(#${id}g)`;
  const [ty, th] = layout.title;
  return {
    spine: { ground: `linear-gradient(90deg,${dark},${light} 45%,${dark})`, ink: INK },
    back: `linear-gradient(160deg,${light},${dark})`,
    cover: (
      <>
        <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="300">
              <stop offset="0" stopColor="#f6e3a6" />
              <stop offset="0.35" stopColor="#c9984a" />
              <stop offset="0.6" stopColor="#f1d68f" />
              <stop offset="1" stopColor="#a87a32" />
            </linearGradient>
            <radialGradient id={`${id}c`} cx="0.42" cy="0.32" r="0.95">
              <stop offset="0" stopColor={light} />
              <stop offset="1" stopColor={dark} />
            </radialGradient>
            <pattern id={`${id}w`} width="3" height="3" patternUnits="userSpaceOnUse">
              {weave !== 1 && <path d="M0 0.5 H3" stroke="#000" strokeOpacity="0.28" strokeWidth="0.6" />}
              {weave !== 0 && <path d="M0.5 0 V3" stroke="#000" strokeOpacity="0.22" strokeWidth="0.6" />}
              <circle cx="2" cy="2" r="0.45" fill="#fff" fillOpacity="0.09" />
            </pattern>
          </defs>
          <rect width="200" height="300" fill={`url(#${id}c)`} />
          <rect width="200" height="300" fill={`url(#${id}w)`} />
          {border(frame, gilt)}
          {layout.panel && (
            <>
              <rect x="24" y={ty * 3} width="152" height={th * 3} rx="8" fill={dark} stroke={gilt} strokeWidth="1" />
              <rect x="28" y={ty * 3 + 4} width="144" height={th * 3 - 8} rx="6" {...line(gilt, 0.4)} />
            </>
          )}
          <g transform={`translate(${layout.motif[0]} ${layout.motif[1]}) scale(${layout.motif[2]})`}>{motif(gilt, h)}</g>
          {divider(rule, layout.rule, gilt)}
        </svg>
        <div aria-hidden className="absolute inset-0 text-center [container-type:inline-size]" style={{ color: INK }}>
          <div className="absolute inset-x-[16%] flex items-center justify-center overflow-hidden" style={{ top: `${ty}%`, height: `${th}%` }}>
            <span className="line-clamp-4 font-serif leading-[1.15] text-balance [overflow-wrap:anywhere]" style={{ fontSize: `${size}cqw` }}>{title}</span>
          </div>
          {author && (
            <div className="absolute inset-x-[13%] truncate font-serif leading-none tracking-[0.14em] uppercase" style={{ top: `${layout.author}%`, fontSize: "5cqw" }}>
              {coverAuthor(author)}
            </div>
          )}
        </div>
      </>
    ),
  };
}

/** The binding of any book: front board, spine and back, for flat covers and the 3D book alike. */
export function coverArt(title: string, author?: string | null, category?: string | null): Art {
  return classicArt(title) ?? generated(coverTitle(title), author, category);
}
