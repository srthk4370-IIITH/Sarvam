import type { ReactNode } from "react";

/**
 * Designed covers for the books we demo, drawn after the old cloth-bound editions: a cloth or
 * leather ground with a woven texture, gilt stamping (foil gradient), and the title in a gilt
 * cartouche. Original artwork; no publisher's trade dress. Other books keep the generated Cover.
 */

type Art = { cover: ReactNode; spine: { ground: string; ink: string }; back: string };

const GILT = (id: string) => (
  <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stopColor="#f6e3a6" />
    <stop offset="0.35" stopColor="#c9984a" />
    <stop offset="0.6" stopColor="#f1d68f" />
    <stop offset="1" stopColor="#a87a32" />
  </linearGradient>
);

const WEAVE = (id: string, alpha = 0.22) => (
  <filter id={id} x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9 0.35" numOctaves="2" seed="7" result="n" />
    <feColorMatrix in="n" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${alpha} 0`} />
    <feComposite in2="SourceGraphic" operator="in" />
  </filter>
);

/** One peacock eye: nested gilt ovals and a fan of barbs, pointing up from (x, y). */
function Eye({ x, y, a, s }: { x: number; y: number; a: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${a}) scale(${s})`}>
      {Array.from({ length: 9 }, (_, i) => {
        const t = -0.9 + (i / 8) * 1.8;
        return <path key={i} d={`M0 26 Q ${t * 9} 6 ${t * 14} -14`} fill="none" stroke="url(#pp-gilt)" strokeWidth="0.45" opacity="0.7" />;
      })}
      <ellipse cx="0" cy="-12" rx="9" ry="12" fill="#163a35" stroke="url(#pp-gilt)" strokeWidth="1" />
      <ellipse cx="0" cy="-10.5" rx="5.6" ry="7.6" fill="none" stroke="url(#pp-gilt)" strokeWidth="0.8" />
      <ellipse cx="0" cy="-9.5" rx="2.8" ry="3.8" fill="url(#pp-gilt)" />
      <line x1="0" y1="26" x2="0" y2="0" stroke="url(#pp-gilt)" strokeWidth="0.7" />
    </g>
  );
}

function PrideAndPrejudice(): Art {
  // a peacock's tail fanning up from the foot of the cover
  const eyes: { x: number; y: number; a: number; s: number }[] = [];
  [
    { r: 78, n: 5, s: 0.95 },
    { r: 122, n: 7, s: 1.05 },
    { r: 166, n: 9, s: 1.12 },
  ].forEach(({ r, n, s }) => {
    for (let i = 0; i < n; i++) {
      const t = Math.PI * (0.12 + (0.76 * i) / (n - 1));
      eyes.push({ x: 100 - Math.cos(t) * r, y: 318 - Math.sin(t) * r * 0.92, a: -(90 - (t * 180) / Math.PI), s });
    }
  });
  return {
    spine: { ground: "linear-gradient(90deg,#0f2724,#1d4440 45%,#12302c)", ink: "#e6c77c" },
    back: "linear-gradient(160deg,#1d4440,#0f2724)",
    cover: (
      <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
        <defs>
          {GILT("pp-gilt")}
          {WEAVE("pp-weave", 0.28)}
          <linearGradient id="pp-cloth" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#24524c" />
            <stop offset="1" stopColor="#0f2724" />
          </linearGradient>
        </defs>
        <rect width="200" height="300" fill="url(#pp-cloth)" />
        <rect width="200" height="300" fill="#fff" filter="url(#pp-weave)" opacity="0.5" />
        <rect x="9" y="9" width="182" height="282" fill="none" stroke="url(#pp-gilt)" strokeWidth="0.9" />
        <rect x="13" y="13" width="174" height="274" fill="none" stroke="url(#pp-gilt)" strokeWidth="0.4" />
        <g clipPath="inset(0)">{eyes.map((e, i) => <Eye key={i} {...e} />)}</g>
        {/* the cartouche */}
        <path d="M40 30 H160 Q170 30 170 40 V86 Q170 96 160 96 H40 Q30 96 30 86 V40 Q30 30 40 30 Z" fill="#0f2724" stroke="url(#pp-gilt)" strokeWidth="1.1" />
        <path d="M44 35 H156 Q165 35 165 44 V82 Q165 91 156 91 H44 Q35 91 35 82 V44 Q35 35 44 35 Z" fill="none" stroke="url(#pp-gilt)" strokeWidth="0.4" />
        <text x="100" y="57" textAnchor="middle" fill="url(#pp-gilt)" fontFamily="'Libre Baskerville', Baskerville, serif" fontStyle="italic" fontSize="17">Pride and</text>
        <text x="100" y="77" textAnchor="middle" fill="url(#pp-gilt)" fontFamily="'Libre Baskerville', Baskerville, serif" fontStyle="italic" fontSize="17">Prejudice</text>
        <text x="100" y="114" textAnchor="middle" fill="url(#pp-gilt)" fontFamily="'Libre Baskerville', Baskerville, serif" fontSize="7.5" letterSpacing="2.5">JANE AUSTEN</text>
      </svg>
    ),
  };
}

function Meditations(): Art {
  // a laurel wreath: leaves along an arc each side, tips pointing up and outward
  const leaves = (side: 1 | -1) =>
    Array.from({ length: 10 }, (_, i) => {
      const phi = ((28 + i * 14) * Math.PI) / 180;
      const x = 100 + side * 50 * Math.sin(phi);
      const y = 168 + 50 * Math.cos(phi);
      const ang = (Math.atan2(side * Math.cos(phi), Math.sin(phi)) * 180) / Math.PI + side * 28;
      return <ellipse key={i} cx={x} cy={y} rx="3.6" ry="9" transform={`rotate(${ang} ${x} ${y})`} fill="url(#md-gilt)" />;
    });
  return {
    spine: { ground: "linear-gradient(90deg,#2a080d,#5a1823 45%,#33090f)", ink: "#e6c77c" },
    back: "linear-gradient(160deg,#4f1520,#24070b)",
    cover: (
      <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
        <defs>
          {GILT("md-gilt")}
          {WEAVE("md-grain", 0.35)}
          <radialGradient id="md-leather" cx="0.45" cy="0.35" r="0.9">
            <stop offset="0" stopColor="#6b1d29" />
            <stop offset="1" stopColor="#24070b" />
          </radialGradient>
        </defs>
        <rect width="200" height="300" fill="url(#md-leather)" />
        <rect width="200" height="300" fill="#000" filter="url(#md-grain)" opacity="0.8" />
        <rect x="10" y="10" width="180" height="280" fill="none" stroke="url(#md-gilt)" strokeWidth="1.2" />
        <rect x="15" y="15" width="170" height="270" fill="none" stroke="url(#md-gilt)" strokeWidth="0.4" />
        {[[15, 15], [185, 15], [15, 285], [185, 285]].map(([x, y]) => (
          <rect key={`${x}${y}`} x={x - 3} y={y - 3} width="6" height="6" transform={`rotate(45 ${x} ${y})`} fill="url(#md-gilt)" />
        ))}
        <text x="100" y="62" textAnchor="middle" fill="url(#md-gilt)" fontFamily="'Libre Baskerville', Baskerville, serif" fontSize="19" letterSpacing="1">Meditations</text>
        <line x1="70" x2="130" y1="74" y2="74" stroke="url(#md-gilt)" strokeWidth="0.6" />
        {/* laurel wreath */}
        <g>
          {leaves(1)}
          {leaves(-1)}
          <path d="M76 210 Q100 226 124 210 M100 219 L91 234 M100 219 L109 234" fill="none" stroke="url(#md-gilt)" strokeWidth="1.4" />
        </g>
        <circle cx="100" cy="168" r="15" fill="none" stroke="url(#md-gilt)" strokeWidth="0.6" />
        <text x="100" y="174" textAnchor="middle" fill="url(#md-gilt)" fontFamily="'Libre Baskerville', Baskerville, serif" fontSize="16">M</text>
        <text x="100" y="266" textAnchor="middle" fill="url(#md-gilt)" fontFamily="'Libre Baskerville', Baskerville, serif" fontSize="7.5" letterSpacing="2.5">MARCUS AURELIUS</text>
      </svg>
    ),
  };
}

/** The designed cover for a title, if we drew one. */
export function classicArt(title: string): Art | null {
  if (/pride\s+and\s+prejudice/i.test(title)) return PrideAndPrejudice();
  if (/^meditations\b/i.test(title.trim())) return Meditations();
  return null;
}
