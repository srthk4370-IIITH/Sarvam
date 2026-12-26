"use client";

/**
 * G6 library constellation, drawn as a LOOM (the Sutra thread concept): each book is a vertical
 * spine; the part you've read is lit, the rest is a dark hairline with nothing on it (spoiler wall,
 * made visible). People, places and ideas are knots on the spine where you met them; people who
 * shared a scene are tied by short arcs; open questions hang as loose threads (only reading ties
 * them off). A name or idea met in two books is a filament woven across between spines.
 *
 * Mount on the You tab or Library: <Constellation height={520} onOpenBook={(id) => router.push(`/read/${id}`)} />
 * (`LibraryLoom` is the same component.)
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { youApi, type Constellation as Graph, type StarLink, type StarNode } from "@/lib/api-you";
import { Alert, Btn, Count, Loading, cn } from "./kit";

type Kind = StarNode["type"];
type Node = StarNode & { at?: number };
const DATA: Record<Exclude<Kind, "book">, string> = {
  person: "var(--people, #7cc4ff)",
  place: "var(--places, #5fd3b0)",
  question: "var(--threads, #c49bff)",
  idea: "var(--ideas, #ffd166)",
};
const OWN = "var(--glow, #e4572e)"; // vermilion: what the reader owns / now

type Placed = Node & { x: number; y: number; side: 1 | -1 };

const TOP = 92;
const BOTTOM_PAD = 64;
const MIN_SPINE_GAP = 190;

export function Constellation({
  height = 520,
  onOpenBook,
  className,
}: {
  height?: number;
  onOpenBook?: (bookId: string) => void;
  className?: string;
}) {
  const { t } = useT();
  const reduce = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [hidden, setHidden] = useState<Set<Kind>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);

  const load = useCallback((ai = false) => {
    setError(null);
    if (ai) setAiBusy(true);
    youApi
      .constellation(ai)
      .then(setGraph)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't weave your library."))
      .finally(() => setAiBusy(false));
  }, []);
  useEffect(() => load(false), [load]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => {
    if (!graph) return null;
    const books = graph.nodes.filter((n) => n.type === "book") as Node[];
    const spineH = height - TOP - BOTTOM_PAD;
    const gap = Math.max(MIN_SPINE_GAP, books.length > 1 ? (width - 160) / (books.length - 1) : 0);
    const totalW = books.length > 1 ? 160 + gap * (books.length - 1) : width;
    const spines = new Map<string, { x: number; lit: number; book: Node }>();
    books.forEach((b, i) => {
      const x = books.length === 1 ? Math.min(width * 0.32, 260) : 80 + i * gap;
      // Lit length: the read part. Never shorter than 30% so knots have room; the real % is printed.
      const lit = spineH * Math.max(0.3, Math.min(1, b.progress ?? 0));
      spines.set(b.book_id, { x, lit, book: b });
    });
    const placed: Placed[] = [];
    const perBook = new Map<string, Node[]>();
    for (const n of graph.nodes as Node[]) {
      if (n.type === "book") continue;
      perBook.set(n.book_id, [...(perBook.get(n.book_id) ?? []), n]);
    }
    for (const [bookId, list] of perBook) {
      const sp = spines.get(bookId);
      if (!sp) continue;
      const prog = Math.max(0.0001, sp.book.progress ?? 1);
      const sorted = [...list].sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
      let lastY = -99;
      sorted.forEach((n, i) => {
        let y = TOP + Math.min(1, (n.at ?? 0) / prog) * sp.lit;
        if (y - lastY < 14) y = lastY + 14; // keep knots legible
        y = Math.min(y, TOP + sp.lit);
        lastY = y;
        placed.push({ ...n, x: sp.x, y, side: i % 2 === 0 ? 1 : -1 });
      });
    }
    const byId = new Map(placed.map((p) => [p.id, p]));
    return { spines, placed, byId, totalW: Math.max(width, totalW), spineH };
  }, [graph, width, height]);

  const links = useMemo(() => {
    if (!graph || !layout) return { met: [], cross: [] };
    const met: { a: Placed; b: Placed }[] = [];
    const cross: { a: Placed; b: Placed; kind: StarLink["kind"]; label?: string }[] = [];
    for (const l of graph.links) {
      const a = layout.byId.get(l.source);
      const b = layout.byId.get(l.target);
      if (!a || !b) continue;
      if (l.kind === "met") met.push({ a, b });
      if (l.kind === "same" || l.kind === "echo") cross.push({ a, b, kind: l.kind, label: l.label });
    }
    return { met, cross };
  }, [graph, layout]);

  const connected = useMemo(() => {
    if (!focus || !graph) return null;
    const s = new Set([focus]);
    for (const l of graph.links) {
      if (l.source === focus) s.add(l.target);
      if (l.target === focus) s.add(l.source);
    }
    return s;
  }, [focus, graph]);

  const counts = graph?.counts ?? {};
  const show = (k: Kind) => !hidden.has(k);
  const dim = (id: string) => (connected && !connected.has(id) ? 0.18 : 1);
  const focused = focus && layout ? layout.byId.get(focus) : null;
  const draw = reduce ? { initial: false as const } : { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 } };

  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.035] to-white/[0.01] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-xl",
        className,
      )}
      aria-label={t("constellation.title")}
    >
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between px-5 pt-4">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-3">{t("constellation.kicker")}</div>
          <h3 className="mt-1 font-serif text-xl italic text-text">{t("constellation.title")}</h3>
          {graph && (
            <div className="mt-1 flex gap-3 font-mono text-[11px] tabular-nums text-text-2">
              <span><Count value={counts.book ?? 0} /> {t("constellation.legend_book").toLowerCase()}</span>
              <span><Count value={counts.person ?? 0} /> {t("constellation.legend_person").toLowerCase()}</span>
              <span><Count value={counts.question ?? 0} /> {t("constellation.legend_question").toLowerCase()}</span>
            </div>
          )}
        </div>
        <div className="pointer-events-auto">
          <Btn variant="ghost" className="!py-1.5 text-xs" disabled={aiBusy || (counts.book ?? 0) < 2} onClick={() => load(true)}>
            {aiBusy ? <Loading label="" /> : <Sparkles size={13} />} {t("constellation.find_echoes")}
          </Btn>
        </div>
      </header>

      <div ref={wrap} className="scrollbar-thin relative w-full overflow-x-auto" style={{ height }}>
        {layout && (
          <svg width={layout.totalW} height={height} role="img" aria-label={graph?.readout} className="block">
            <defs>
              <linearGradient id="loom-lit" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#e4572e" stopOpacity="0.15" />
                <stop offset="1" stopColor="#e4572e" stopOpacity="0.9" />
              </linearGradient>
            </defs>

            {/* cross-book filaments, behind everything */}
            {links.cross.map(({ a, b, kind, label }, i) => {
              if (!show(a.type) || !show(b.type)) return null;
              const mx = (a.x + b.x) / 2;
              const d = `M${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
              const lit = connected && connected.has(a.id) && connected.has(b.id);
              return (
                <g key={`x${i}`} opacity={connected ? (lit ? 1 : 0.12) : 0.8}>
                  <motion.path
                    d={d}
                    fill="none"
                    stroke={a.type === "book" ? "#fff" : DATA[a.type as Exclude<Kind, "book">]}
                    strokeWidth={lit ? 1.6 : 1}
                    strokeDasharray={kind === "echo" ? "4 5" : undefined}
                    {...draw}
                    transition={{ duration: 1.4, delay: 0.4 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                  />
                  {label && lit && (
                    <text x={mx} y={(a.y + b.y) / 2 - 6} textAnchor="middle" className="fill-text-2 font-mono text-[10px]">
                      {label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* spines */}
            {[...layout.spines.values()].map(({ x, lit, book }, i) => (
              <g
                key={book.id}
                className={onOpenBook ? "cursor-pointer" : undefined}
                onClick={() => onOpenBook?.(book.book_id)}
                opacity={connected ? (connected.has(book.id) || [...connected].some((id) => id.includes(book.book_id)) ? 1 : 0.35) : 1}
              >
                <text x={x} y={TOP - 34} textAnchor="middle" className="fill-text font-serif text-[15px] italic">
                  {book.label.length > 26 ? `${book.label.slice(0, 24)}…` : book.label}
                </text>
                <text x={x} y={TOP - 18} textAnchor="middle" className="fill-text-3 font-mono text-[10px]">
                  {Math.round((book.progress ?? 0) * 100)}% · {book.finished ? "tied off" : "reading"}
                </text>
                {/* unread: a dark, empty hairline */}
                <line x1={x} y1={TOP} x2={x} y2={TOP + layout.spineH} stroke="rgba(255,255,255,0.08)" strokeDasharray="2 4" />
                {/* read: lit */}
                <motion.line
                  x1={x}
                  y1={TOP}
                  x2={x}
                  y2={TOP + lit}
                  stroke="url(#loom-lit)"
                  strokeWidth={2}
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1.1, delay: i * 0.12, ease: [0.22, 1, 0.36, 1] }}
                />
                {/* you are here */}
                {!book.finished && (
                  <g>
                    <circle cx={x} cy={TOP + lit} r={4} fill={OWN} />
                    <circle cx={x} cy={TOP + lit} r={9} fill="none" stroke={OWN} strokeOpacity={0.35} className={reduce ? undefined : "breathe"} />
                  </g>
                )}
              </g>
            ))}

            {/* shared-scene arcs beside each spine */}
            {links.met.map(({ a, b }, i) => {
              if (!show("person")) return null;
              const bulge = 26 + Math.abs(b.y - a.y) * 0.15;
              const d = `M${a.x} ${a.y} C ${a.x - bulge} ${a.y}, ${b.x - bulge} ${b.y}, ${b.x} ${b.y}`;
              return (
                <path key={`m${i}`} d={d} fill="none" stroke="rgba(124,196,255,0.28)" strokeWidth={1} opacity={dim(a.id) * dim(b.id) > 0.5 ? 1 : 0.15} />
              );
            })}

            {/* knots */}
            {layout.placed.map((n, i) => {
              if (!show(n.type)) return null;
              const col = DATA[n.type as Exclude<Kind, "book">];
              const tx = n.x + n.side * 16;
              const isQ = n.type === "question";
              const labelled = focus === n.id || (n.type === "person" && n.weight >= 2) || layout.placed.length < 18;
              return (
                <motion.g
                  key={n.id}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: dim(n.id) }}
                  transition={{ delay: reduce ? 0 : 0.5 + i * 0.015 }}
                  onPointerEnter={() => setFocus(n.id)}
                  onPointerLeave={() => setFocus(null)}
                  onFocus={() => setFocus(n.id)}
                  onBlur={() => setFocus(null)}
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.label}${n.about ? `: ${n.about}` : ""}`}
                  className="cursor-default outline-none"
                >
                  <line x1={n.x} y1={n.y} x2={n.x + n.side * 10} y2={n.y} stroke={col} strokeOpacity={0.5} />
                  {isQ ? (
                    // a loose thread: an open loop hanging off the spine
                    <path
                      d={`M${n.x + n.side * 10} ${n.y} q ${n.side * 10} 2 ${n.side * 8} 10 t ${n.side * 6} 10`}
                      fill="none"
                      stroke={col}
                      strokeWidth={1.2}
                      strokeLinecap="round"
                    />
                  ) : (
                    <circle cx={n.x + n.side * 10} cy={n.y} r={n.type === "person" ? 3.2 : 2.6} fill={col} />
                  )}
                  <rect x={Math.min(n.x, tx) - 4} y={n.y - 9} width={30} height={18} fill="transparent" />
                  {labelled && (
                    <text
                      x={tx + n.side * 6}
                      y={n.y + 3.5}
                      textAnchor={n.side === 1 ? "start" : "end"}
                      className={cn("font-mono text-[10.5px]", focus === n.id ? "fill-text" : "fill-text-2")}
                    >
                      {n.label.length > 30 ? `${n.label.slice(0, 28)}…` : n.label}
                    </text>
                  )}
                </motion.g>
              );
            })}
          </svg>
        )}

        {!graph && !error && (
          <div className="absolute inset-0 grid place-items-center">
            <Loading label={t("common.loading")} />
          </div>
        )}
        {graph && graph.nodes.length === 0 && (
          <div className="absolute inset-0 grid place-items-center text-sm text-text-3">{t("constellation.empty")}</div>
        )}
        {error && (
          <div className="absolute inset-x-6 bottom-16">
            <Alert onRetry={() => load(false)}>{error}</Alert>
          </div>
        )}
      </div>

      <AnimatePresence>
        {focused?.about && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute right-4 bottom-14 z-20 max-w-[300px] rounded-xl border border-white/[0.1] bg-[#0d0d10]/90 px-3.5 py-2.5 backdrop-blur-xl"
          >
            <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-text-3">{t(`constellation.legend_${focused.type}`)}</div>
            <div className="mt-0.5 text-sm text-text">{focused.label}</div>
            <div className="mt-1 text-xs leading-snug text-text-2">{focused.about}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* layers: data colours only where there is data */}
      <div className="absolute bottom-3 left-5 z-10 flex flex-wrap gap-1.5">
        {(["person", "place", "question", "idea"] as const).map((k) => (
          <button
            key={k}
            onClick={() =>
              setHidden((cur) => {
                const n = new Set(cur);
                if (n.has(k)) n.delete(k);
                else n.add(k);
                return n;
              })
            }
            aria-pressed={!hidden.has(k)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] tabular-nums transition",
              hidden.has(k) ? "border-white/[0.05] text-text-3/60" : "border-white/[0.1] text-text-2 hover:border-white/20",
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: hidden.has(k) ? "rgba(255,255,255,0.2)" : DATA[k] }} />
            {t(`constellation.legend_${k}`)} {counts[k] ?? 0}
          </button>
        ))}
      </div>
    </section>
  );
}

export { Constellation as LibraryLoom };
