"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { readingApi, type LibraryLink } from "@/lib/api-reading";
import { ease } from "@/components/ui";

const KIND_COLOR: Record<string, string> = {
  theme: "#c3a0ff",
  person: "#8fa3ff",
  place: "#6cc9b0",
  idea: "#e8c66a",
  contrast: "#ff5a36",
};

/**
 * The library brain (PRD 6.4): threads between the spines of books that share a theme, a kind
 * of person, a place or an idea, built only from the parts you've read. Hover a thread to see
 * why; the list below says it in words.
 */
export function LibraryBrain({
  started,
  shelf,
  spineEls,
}: {
  started: { book_id: string; position: number }[];
  shelf: RefObject<HTMLElement | null>;
  spineEls: RefObject<Map<string, HTMLElement>>;
}) {
  const [links, setLinks] = useState<LibraryLink[]>([]);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [hover, setHover] = useState<number | null>(null);
  const [geo, setGeo] = useState<{ w: number; h: number; at: Record<string, { x: number; y: number }> } | null>(null);
  const key = started.map((s) => `${s.book_id}:${s.position}`).join(",");

  useEffect(() => {
    if (started.length < 2) return;
    let off = false;
    readingApi
      .libraryLinks(started)
      .then((r) => {
        if (off) return;
        setLinks(r.links.filter((l) => l.books.length >= 2).slice(0, 8));
        setTitles(Object.fromEntries(r.books.map((b) => [b.book_id, b.title])));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
    // the started list changes identity every render; its content is the key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useLayoutEffect(() => {
    if (!links.length) return;
    const measure = () => {
      const box = shelf.current?.getBoundingClientRect();
      if (!box) return;
      const at: Record<string, { x: number; y: number }> = {};
      for (const [id, el] of spineEls.current) {
        const r = el.getBoundingClientRect();
        at[id] = { x: r.left - box.left + r.width / 2, y: r.top - box.top + 18 };
      }
      setGeo({ w: box.width, h: box.height, at });
    };
    measure();
    window.addEventListener("resize", measure);
    const t = setTimeout(measure, 900); // after the spines finish rising in
    return () => {
      window.removeEventListener("resize", measure);
      clearTimeout(t);
    };
  }, [links, shelf, spineEls]);

  if (!links.length) return null;
  return (
    <>
      {geo && (
        <svg className="pointer-events-none absolute inset-0 z-10 overflow-visible" width={geo.w} height={geo.h} aria-hidden>
          <defs>
            <filter id="lib-glow">
              <feGaussianBlur stdDeviation="2.5" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {links.map((l, i) => {
            const [a, b] = l.books.map((id) => geo.at[id]);
            if (!a || !b) return null;
            const lift = 40 + Math.abs(b.x - a.x) * 0.25 + i * 6;
            const d = `M${a.x} ${a.y} C${a.x} ${a.y - lift}, ${b.x} ${b.y - lift}, ${b.x} ${b.y}`;
            const col = KIND_COLOR[l.kind] ?? "#ffffff";
            return (
              <g key={i} style={{ pointerEvents: "stroke" }} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <path d={d} stroke="transparent" strokeWidth={14} fill="none" />
                <motion.path
                  d={d}
                  fill="none"
                  stroke={col}
                  strokeWidth={hover === i ? 2 : 1.1}
                  strokeOpacity={hover === null || hover === i ? 0.75 : 0.18}
                  filter="url(#lib-glow)"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1.8, delay: 0.6 + i * 0.25, ease }}
                />
              </g>
            );
          })}
        </svg>
      )}
      <div className="relative z-10 mt-10">
        <div className="label mb-3">your books, talking to each other</div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {links.map((l, i) => (
            <motion.li
              key={i}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.8 + i * 0.08, duration: 0.5, ease }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              className="rounded-xl border border-line bg-surface px-4 py-3 transition hover:border-line-2"
            >
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-4 rounded-full" style={{ background: KIND_COLOR[l.kind], boxShadow: `0 0 8px ${KIND_COLOR[l.kind]}` }} />
                <span className="font-serif text-[15px] text-text">{l.label}</span>
              </div>
              <AnimatePresence initial={false}>
                <p className="mt-1 text-xs text-text-3">
                  {l.books.map((id) => titles[id] ?? "a book").join(" · ")} — {l.why}
                </p>
              </AnimatePresence>
            </motion.li>
          ))}
        </ul>
      </div>
    </>
  );
}
