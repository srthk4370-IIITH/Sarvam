"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Lock, MessagesSquare } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { API, api, brainApi, type BrainView, type BookContents } from "@/lib/api";
import { fictionApi, type Relations, type WorldMap } from "@/lib/api-fiction";
import { local } from "@/lib/local";
import { cx, ease } from "@/components/ui";
import type { GLink, GNode } from "./Graph3D";

const Graph3D = dynamic(() => import("./Graph3D"), { ssr: false, loading: () => <Waking what="people" /> });

type Tab = "people" | "places" | "time" | "threads";
type Profile = { favourite_people?: string[]; open_curiosities?: string[] };

/**
 * The Book Brain as a room of its own (PRD 6.4): a 3D web of the people you've met, a map of
 * the places you've been, a timeline of what you've read, and your open threads. Everything
 * stops at the furthest point you've read; the dark beyond it is never drawn.
 */
export function BrainRoom() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<BookContents | null>(null);
  const [tab, setTab] = useState<Tab>("people");
  const [position, setPosition] = useState(0);
  const [view, setView] = useState<BrainView | null>(null);
  const [rel, setRel] = useState<Relations | null>(null);
  const [map, setMap] = useState<WorldMap | null>(null);
  const [profile, setProfile] = useState<Profile>({});
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const spot = local.spot(id);
    const at = Math.max(local.get<number>(`furthest:${id}`, 0), spot?.position ?? 0);
    queueMicrotask(() => setPosition(at));
    api.book(id).then(setBook).catch(() => {});
    brainApi.view(id, at).then(setView).catch(() => {});
    fictionApi.relations(id, at).then(setRel).catch(() => {});
    fictionApi.map(id, at).then(setMap).catch(() => {});
    fetch(`${API}/books/${id}/reader/profile`)
      .then((r) => (r.ok ? r.json() : {}))
      .then(setProfile)
      .catch(() => {});
  }, [id]);

  const chapterAt = useMemo(() => {
    if (!book) return 0;
    let c = 0;
    for (const t of book.toc) if (t.start <= position) c = t.index;
    return c;
  }, [book, position]);

  const graph = useMemo(() => {
    const fav = new Set((profile.favourite_people ?? []).map((n) => n.toLowerCase()));
    const people = rel?.nodes?.length
      ? rel.nodes.filter((n) => n.met !== false).map((n) => ({ id: n.name, about: n.about, first: n.first_chapter }))
      : (view?.people ?? []).map((p) => ({ id: p.name, about: p.about, first: p.first_chapter }));
    const degree = new Map<string, number>();
    const links: GLink[] = (rel?.links ?? [])
      .filter((l) => l.since_pos <= position)
      .map((l) => {
        degree.set(l.a, (degree.get(l.a) ?? 0) + 1);
        degree.set(l.b, (degree.get(l.b) ?? 0) + 1);
        return { source: l.a, target: l.b, kind: l.kind, label: l.label, weather: l.weather };
      });
    const ids = new Set(people.map((p) => p.id));
    const max = Math.max(1, ...degree.values());
    const nodes: GNode[] = people.map((p) => ({
      id: p.id,
      about: p.about,
      weight: (degree.get(p.id) ?? 0) / max,
      fav: fav.has(p.id.toLowerCase()),
      recent: p.first >= chapterAt - 1,
    }));
    return { nodes, links: links.filter((l) => ids.has(l.source) && ids.has(l.target)) };
  }, [rel, view, profile, position, chapterAt]);

  const sel = graph.nodes.find((n) => n.id === selected) ?? null;
  const selLinks = selected ? graph.links.filter((l) => l.source === selected || l.target === selected) : [];

  return (
    <main className="texture relative flex h-dvh flex-col overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="room-drift-a absolute top-[10%] left-[-10%] h-[50vw] w-[50vw] rounded-full bg-[rgba(143,163,255,0.08)] blur-[120px]" />
        <div className="room-drift-b absolute right-[-10%] bottom-[-10%] h-[50vw] w-[50vw] rounded-full bg-[rgba(255,90,54,0.07)] blur-[130px]" />
      </div>
      <header className="relative z-20 flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={`/read/${id}`} className="inline-flex items-center gap-2 text-sm text-text-3 hover:text-text">
            <ArrowLeft size={15} /> back to the page
          </Link>
          <span className="h-3 w-px bg-line-2" />
          <span className="readout truncate text-text-2">{book?.title ?? "…"}</span>
        </div>
        <span className="readout hidden items-center gap-1.5 text-text-3 sm:flex">
          <Lock size={11} /> up to {book?.toc[chapterAt]?.title ?? "your page"}, nothing beyond
        </span>
      </header>

      <div className="relative z-20 mx-auto mt-1 flex gap-1 rounded-full border border-line bg-ink-2/60 p-1 backdrop-blur">
        {(
          [
            ["people", `People · ${graph.nodes.length}`],
            ["places", `Places · ${map?.places.length ?? view?.places.length ?? 0}`],
            ["time", "Timeline"],
            ["threads", `Threads · ${view?.threads.filter((t) => !t.resolved).length ?? 0}`],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cx(
              "relative rounded-full px-4 py-1.5 text-sm transition",
              tab === t ? "text-ink" : "text-text-2 hover:text-text",
            )}
          >
            {tab === t && (
              <motion.span layoutId="brain-tab" className="absolute inset-0 rounded-full bg-glow shadow-[0_0_24px_-4px_var(--glow)]" transition={{ duration: 0.35, ease }} />
            )}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      <section className="relative flex-1">
        <AnimatePresence mode="wait">
          {tab === "people" && (
            <motion.div key="people" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
              {graph.nodes.length ? (
                <Graph3D nodes={graph.nodes} links={graph.links} selected={selected} onSelect={setSelected} />
              ) : (
                <Waking what="people" />
              )}
              <Legend />
              <AnimatePresence>
                {sel && (
                  <motion.aside
                    key={sel.id}
                    initial={{ opacity: 0, x: 24, filter: "blur(6px)" }}
                    animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, x: 24 }}
                    transition={{ duration: 0.4, ease }}
                    className="glass absolute top-6 right-6 z-20 w-[min(22rem,calc(100vw-3rem))] rounded-2xl p-5"
                  >
                    <div className="label">{sel.fav ? "someone you keep asking about" : "so far"}</div>
                    <h2 className="mt-1 font-serif text-2xl text-text">{sel.id}</h2>
                    <p className="mt-2 font-serif text-[15px] leading-relaxed text-text-2">{sel.about}</p>
                    {selLinks.length > 0 && (
                      <ul className="mt-4 space-y-1.5 border-t border-line pt-3">
                        {selLinks.slice(0, 6).map((l) => (
                          <li key={`${l.source}-${l.target}`} className="flex items-baseline gap-2 text-sm">
                            <span className="h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full" style={{ background: kindColor(l.kind) }} />
                            <span className="text-text">{l.source === sel.id ? l.target : l.source}</span>
                            <span className="truncate text-text-3">{l.label}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <Link
                      href={`/read/${id}?talk=${encodeURIComponent(sel.id)}`}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-glow px-3.5 py-1.5 text-sm text-ink shadow-[0_0_20px_-4px_var(--glow)]"
                    >
                      <MessagesSquare size={14} /> Talk to them
                    </Link>
                  </motion.aside>
                )}
              </AnimatePresence>
            </motion.div>
          )}
          {tab === "places" && (
            <motion.div key="places" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
              <InkMap map={map} fallback={view?.places ?? []} />
            </motion.div>
          )}
          {tab === "time" && (
            <motion.div key="time" className="absolute inset-0 overflow-y-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
              <Timeline view={view} book={book} />
            </motion.div>
          )}
          {tab === "threads" && (
            <motion.div key="threads" className="absolute inset-0 overflow-y-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
              <Threads view={view} curiosities={profile.open_curiosities ?? []} id={id} />
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </main>
  );
}

const KIND: [string, string][] = [
  ["family", "#d9b56f"],
  ["romance", "#ff6f8e"],
  ["friendship", "#6cc9b0"],
  ["rivalry", "#ff5a36"],
  ["acquaintance", "#8fa3ff"],
];
const kindColor = (k: string) => KIND.find(([n]) => n === k)?.[1] ?? "#7d7b86";

function Legend() {
  return (
    <div className="pointer-events-none absolute bottom-6 left-6 z-10 flex flex-wrap gap-3">
      {KIND.map(([k, c]) => (
        <span key={k} className="label inline-flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}` }} /> {k}
        </span>
      ))}
      <span className="label inline-flex items-center gap-1.5 text-glow/80">
        <span className="h-2 w-2 rounded-full bg-glow shadow-[0_0_8px_var(--glow)]" /> you keep asking about them
      </span>
    </div>
  );
}

function Waking({ what }: { what: string }) {
  return (
    <div className="grid h-full place-items-center">
      <span className="label breathe">gathering the {what} you&apos;ve met</span>
    </div>
  );
}

/** A hand-inked map: places laid out by their connections, journeys drawn as glowing paths. */
function InkMap({ map, fallback }: { map: WorldMap | null; fallback: { name: string; description: string }[] }) {
  const places = useMemo(
    () =>
      map?.places.length
        ? map.places.map((p) => ({ name: p.name, about: p.description, kind: p.kind }))
        : fallback.map((p) => ({ name: p.name, about: p.description, kind: "" })),
    [map, fallback],
  );
  const edges = useMemo(() => map?.edges ?? [], [map]);
  const [hover, setHover] = useState<string | null>(null);
  const layout = useMemo(() => {
    // deterministic spring layout (no randomness between visits)
    const pts = places.map((p, i) => {
      const a = (i / Math.max(places.length, 1)) * Math.PI * 2 + hash(p.name) * 0.6;
      const r = 0.28 + (hash(p.name + "r") * 0.14);
      return { x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r * 0.8 };
    });
    const idx = new Map(places.map((p, i) => [p.name, i]));
    for (let it = 0; it < 220; it++) {
      for (let i = 0; i < pts.length; i++)
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[j].x - pts[i].x, dy = pts[j].y - pts[i].y;
          const d2 = Math.max(dx * dx + dy * dy, 0.0004);
          const f = 0.00012 / d2;
          pts[i].x -= dx * f; pts[i].y -= dy * f; pts[j].x += dx * f; pts[j].y += dy * f;
        }
      for (const e of edges) {
        const a = idx.get(e.a), b = idx.get(e.b);
        if (a == null || b == null) continue;
        const dx = pts[b].x - pts[a].x, dy = pts[b].y - pts[a].y;
        const d = Math.hypot(dx, dy) || 0.001;
        const f = (d - 0.18) * 0.02;
        pts[a].x += (dx / d) * f; pts[a].y += (dy / d) * f; pts[b].x -= (dx / d) * f; pts[b].y -= (dy / d) * f;
      }
      for (const p of pts) { p.x = Math.min(0.92, Math.max(0.08, p.x)); p.y = Math.min(0.88, Math.max(0.12, p.y)); }
    }
    return { pts, idx };
  }, [places, edges]);

  if (!places.length) return <Waking what="places" />;
  const journeys = map?.journeys ?? [];
  return (
    <div className="absolute inset-0 px-4 pb-6">
      <svg viewBox="0 0 1000 640" className="h-full w-full" preserveAspectRatio="xMidYMid meet">
        <defs>
          <filter id="ink-glow"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <radialGradient id="parch" cx="50%" cy="45%" r="65%">
            <stop offset="0%" stopColor="rgba(255,214,170,0.07)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="rgba(255,255,255,0.025)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="1000" height="640" fill="url(#grid)" />
        <ellipse cx="500" cy="320" rx="480" ry="300" fill="url(#parch)" />
        {edges.map((e, i) => {
          const a = layout.idx.get(e.a), b = layout.idx.get(e.b);
          if (a == null || b == null) return null;
          const p = layout.pts[a], q = layout.pts[b];
          return (
            <motion.path
              key={i}
              d={curve(p.x * 1000, p.y * 640, q.x * 1000, q.y * 640)}
              fill="none"
              stroke={e.kind === "route" ? "rgba(108,201,176,0.45)" : "rgba(255,255,255,0.12)"}
              strokeDasharray={e.kind === "route" ? "0" : "3 6"}
              strokeWidth={1.2}
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.6, delay: 0.2 + i * 0.05, ease }}
            />
          );
        })}
        {journeys.slice(0, 3).map((j, ji) =>
          j.steps.map((s, si) => {
            const a = layout.idx.get(s.from), b = layout.idx.get(s.to);
            if (a == null || b == null) return null;
            const p = layout.pts[a], q = layout.pts[b];
            return (
              <motion.path
                key={`${ji}-${si}`}
                d={curve(p.x * 1000, p.y * 640, q.x * 1000, q.y * 640, 0.35 + ji * 0.1)}
                fill="none"
                stroke="#ff5a36"
                strokeWidth={1.6}
                filter="url(#ink-glow)"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.85 }}
                transition={{ duration: 1.4, delay: 1 + si * 0.6 + ji * 0.3, ease }}
              />
            );
          }),
        )}
        {places.map((p, i) => {
          const pt = layout.pts[i];
          const on = hover === p.name;
          return (
            <g key={p.name} transform={`translate(${pt.x * 1000} ${pt.y * 640})`} onMouseEnter={() => setHover(p.name)} onMouseLeave={() => setHover(null)} style={{ cursor: "default" }}>
              <motion.circle r={on ? 7 : 4.5} fill="#6cc9b0" filter="url(#ink-glow)" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.1 + i * 0.04, duration: 0.6, ease }} />
              <text y={-12} textAnchor="middle" fill="rgba(236,235,230,0.9)" style={{ font: "italic 15px Georgia, serif" }}>{p.name}</text>
              {p.kind && <text y={22} textAnchor="middle" fill="rgba(165,163,168,0.7)" style={{ font: "9px ui-monospace, monospace", letterSpacing: "0.14em", textTransform: "uppercase" }}>{p.kind}</text>}
            </g>
          );
        })}
      </svg>
      <AnimatePresence>
        {hover && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass absolute bottom-8 left-1/2 w-[min(28rem,90vw)] -translate-x-1/2 rounded-2xl p-4">
            <div className="font-serif text-lg text-text">{hover}</div>
            <p className="mt-1 text-sm text-text-2">{places.find((p) => p.name === hover)?.about}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Timeline({ view, book }: { view: BrainView | null; book: BookContents | null }) {
  if (!view) return <Waking what="moments" />;
  const byCh = new Map<number, string[]>();
  for (const e of view.events) byCh.set(e.chapter, [...(byCh.get(e.chapter) ?? []), e.summary]);
  const chapters = [...byCh.keys()].sort((a, b) => a - b);
  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <div className="relative border-l border-line-2 pl-8">
        {chapters.map((c, i) => (
          <motion.div key={c} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05, duration: 0.5, ease }} className="relative mb-9">
            <span className="absolute top-1.5 -left-[2.3rem] h-2.5 w-2.5 rounded-full bg-glow shadow-[0_0_10px_var(--glow)]" />
            <div className="label">{book?.toc[c]?.title ?? `Chapter ${c}`}</div>
            <ul className="mt-2 space-y-1.5">
              {byCh.get(c)!.map((s, k) => (
                <li key={k} className="font-serif text-[16px] leading-relaxed text-text-2">{s}</li>
              ))}
            </ul>
          </motion.div>
        ))}
        <div className="relative">
          <span className="absolute top-1 -left-[2.25rem] h-2 w-2 rounded-full border border-text-3" />
          <p className="font-serif text-text-3 italic">The rest is still dark.</p>
        </div>
      </div>
    </div>
  );
}

function Threads({ view, curiosities, id }: { view: BrainView | null; curiosities: string[]; id: string }) {
  if (!view) return <Waking what="threads" />;
  const open = view.threads.filter((t) => !t.resolved);
  const closed = view.threads.filter((t) => t.resolved);
  return (
    <div className="mx-auto max-w-2xl space-y-10 px-6 py-10">
      {curiosities.length > 0 && (
        <section>
          <div className="label mb-3 text-glow/80">what you keep wondering</div>
          <div className="flex flex-wrap gap-2">
            {curiosities.map((c) => (
              <span key={c} className="rounded-full border border-glow/30 px-3 py-1 font-serif text-sm text-glow-2 italic">{c}</span>
            ))}
          </div>
        </section>
      )}
      <section>
        <div className="label mb-3">open in the book</div>
        <ul className="space-y-3">
          {open.map((t, i) => (
            <motion.li key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link href={`/read/${id}?at=${t.position ?? ""}`} className="group flex items-center gap-3">
                <span className="h-px w-8 bg-gradient-to-r from-glow to-transparent shadow-[0_0_6px_var(--glow)] transition-all group-hover:w-14" />
                <span className="font-serif text-[17px] text-text group-hover:text-glow-2">{t.question}</span>
              </Link>
            </motion.li>
          ))}
          {!open.length && <p className="font-serif text-text-3 italic">No loose threads yet.</p>}
        </ul>
      </section>
      {closed.length > 0 && (
        <section>
          <div className="label mb-3 text-gold/80">tied off</div>
          <ul className="space-y-2">
            {closed.map((t, i) => (
              <li key={i} className="font-serif text-text-3 line-through decoration-gold/40">{t.question}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
function curve(x1: number, y1: number, x2: number, y2: number, bend = 0.18) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const nx = -(y2 - y1) * bend, ny = (x2 - x1) * bend;
  return `M${x1} ${y1} Q${mx + nx} ${my + ny} ${x2} ${y2}`;
}
