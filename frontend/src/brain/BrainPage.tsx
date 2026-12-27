import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, MessagesSquare, Pause, Play } from "lucide-react";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, brainApi, companionApi, errorText, type BookContents, type BrainView, type Envelope, type Pin } from "@/lib/api";
import { fictionApi, type RelKind, type RelLink, type Relations, type WorldMap } from "@/lib/api-fiction";
import { local } from "@/lib/local";
import { Count, Scramble } from "@/ui/fx";
import { ErrorLine, Ink, cx, softSpring, spring } from "@/ui/kit";
import { Room } from "@/ui/Room";

/**
 * The Book Brain (PRD 6.3, R4): everything the book has told you, and nothing it hasn't.
 * Web: the people and how they're bound, laid out once, then revealed in story order; drag the
 * scrubber (or press play) to watch the web grow chapter by chapter. Map: the places, with
 * journeys travelling between them. Threads: what the book has left open, and what you're
 * waiting on. Timeline: what happened, chapter by chapter.
 */

type Tab = "web" | "map" | "threads" | "timeline";
const TABS: { id: Tab; label: string }[] = [
  { id: "web", label: "The web" },
  { id: "map", label: "The map" },
  { id: "threads", label: "Open threads" },
  { id: "timeline", label: "Timeline" },
];

const KIND: Record<RelKind, { stroke: string; dash?: string; label: string }> = {
  romance: { stroke: "rgba(226,100,120,0.95)", label: "romance" },
  family: { stroke: "rgba(255,248,246,0.75)", label: "family" },
  friendship: { stroke: "rgba(255,248,246,0.45)", label: "friendship" },
  rivalry: { stroke: "rgba(226,100,120,0.8)", dash: "5 5", label: "rivalry" },
  acquaintance: { stroke: "rgba(255,248,246,0.2)", dash: "2 4", label: "acquaintance" },
  work: { stroke: "rgba(255,248,246,0.35)", dash: "8 3", label: "work" },
  other: { stroke: "rgba(255,248,246,0.22)", label: "other" },
};

export function BrainPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const [book, setBook] = useState<BookContents | null>(null);
  const [tab, setTab] = useState<Tab>("web");
  const [rel, setRel] = useState<Relations | null>(null);
  const [map, setMap] = useState<WorldMap | null>(null);
  const [view, setView] = useState<BrainView | null>(null);
  const [pins, setPins] = useState<Pin[]>([]);
  const [envs, setEnvs] = useState<Envelope[]>([]);
  const [err, setErr] = useState("");
  const position = local.spot(id)?.position ?? 0;

  useEffect(() => {
    api.book(id).then(setBook).catch(() => {});
    fictionApi.relations(id, position).then(setRel).catch((e) => setErr(errorText(e, "The Brain couldn't load the people.")));
    fictionApi.map(id, position).then(setMap).catch(() => {});
    brainApi.view(id, position).then(setView).catch(() => {});
    companionApi.pins(id, position).then(setPins).catch(() => {});
    companionApi.envelopes(id, position).then(setEnvs).catch(() => {});
  }, [id, position]);

  const chapter = rel?.chapter ?? 0;
  const chTitle = rel?.chapters.find((c) => c.index === chapter)?.title ?? "";

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <Room />
      <header className="relative z-20 flex items-start justify-between gap-6 px-6 pt-5 sm:px-10">
        <div>
          <Link to={`/read/${id}`} className="readout inline-flex items-center gap-2 hover:text-ivory">
            <ArrowLeft size={12} /> BACK TO THE PAGE
          </Link>
          <h1 className="chrome chrome-sweep mt-2 font-serif text-4xl leading-none tracking-tight sm:text-5xl" data-text="The Book Brain">
            The Book Brain
          </h1>
          <div className="mt-2 font-serif text-lg text-ivory-3 italic">{book?.title}</div>
        </div>
        <div className="readout hidden space-y-1 text-right sm:block">
          <div className="flex items-center justify-end gap-2 text-maroon-3">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-maroon-3" />
            <Scramble text={`AS FAR AS YOU'VE READ · CH ${chapter}`} />
          </div>
          <div>{chTitle.toUpperCase()}</div>
          <div>NOTHING AHEAD IS SHOWN</div>
        </div>
      </header>

      <nav className="relative z-20 mt-4 flex gap-1 px-6 sm:px-10">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={cx("relative rounded-full px-4 py-1.5 text-sm transition-colors", tab === t.id ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
            {tab === t.id && <motion.span layoutId="brain-tab" className="absolute inset-0 rounded-full border border-line-2 bg-white/[0.06]" transition={spring} />}
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </nav>

      {err && (
        <div className="relative z-20 mx-10 mt-6 max-w-lg">
          <ErrorLine>{err}</ErrorLine>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.main key={tab} initial={{ opacity: 0, y: 14, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -8, filter: "blur(6px)" }} transition={softSpring} className="relative z-10">
          {tab === "web" && (rel ? <Web rel={rel} onTalk={(n) => nav(`/read/${id}?talk=${encodeURIComponent(n)}`)} /> : !err && <Loading label="gathering everyone you've met…" />)}
          {tab === "map" && (map ? <InkMap map={map} chapter={chapter} /> : <Loading label="drawing the places…" />)}
          {tab === "threads" && <Threads view={view} pins={pins} envs={envs} onGo={(p) => nav(`/read/${id}?at=${p}`)} />}
          {tab === "timeline" && (view ? <Timeline view={view} chapters={rel?.chapters ?? []} /> : <Loading label="remembering what happened…" />)}
        </motion.main>
      </AnimatePresence>
    </div>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div className="grid h-[60vh] place-items-center">
      <Ink label={label} />
    </div>
  );
}

// ---------------- the web ----------------

type N = SimulationNodeDatum & { id: string; about: string; first_pos: number; first_chapter: number; deg: number };

function initials(n: string) {
  const t = n.match(/^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|Lord|Colonel|Captain)\.?\s+/i);
  const w = n.slice(t?.[0].length ?? 0).split(/\s+/);
  if (t && w.length === 1) return `${t[1]} ${w[0][0]}`;
  return (w[0]?.[0] ?? "") + (w.length > 1 ? w[w.length - 1][0] : "");
}

/** Stretch a laid-out graph to fill the frame. */
function fit<T extends SimulationNodeDatum>(ns: T[], W: number, H: number, px: number, py: number, maxScale = 3) {
  if (!ns.length) return;
  const xs = ns.map((n) => n.x!), ys = ns.map((n) => n.y!);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((W - 2 * px) / Math.max(x1 - x0, 1), (H - 2 * py) / Math.max(y1 - y0, 1), maxScale);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (const n of ns) {
    n.x = W / 2 + (n.x! - cx) * k;
    n.y = H / 2 + (n.y! - cy) * k;
  }
}

function Web({ rel, onTalk }: { rel: Relations; onTalk: (n: string) => void }) {
  const W = 1300, H = 600;
  const [hover, setHover] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const maxPos = rel.position;
  const minPos = Math.min(...rel.nodes.map((n) => n.first_pos), maxPos);
  const [at, setAt] = useState(maxPos);
  const [playing, setPlaying] = useState(false);

  // lay everything out once, so the web grows in place as time moves
  const nodes = useMemo(() => {
    const deg: Record<string, number> = {};
    for (const l of rel.links) {
      deg[l.a] = (deg[l.a] ?? 0) + 1;
      deg[l.b] = (deg[l.b] ?? 0) + 1;
    }
    const ns: N[] = rel.nodes.map((n, i) => ({ id: n.name, about: n.about, first_pos: n.first_pos, first_chapter: n.first_chapter, deg: deg[n.name] ?? 0, x: W / 2 + Math.cos(i) * 200, y: H / 2 + Math.sin(i) * 200 }));
    const links = rel.links.filter((l) => ns.some((n) => n.id === l.a) && ns.some((n) => n.id === l.b)).map((l) => ({ source: l.a, target: l.b }));
    const sim = forceSimulation(ns)
      .force("link", forceLink<N, { source: string; target: string }>(links).id((d) => d.id).distance(180).strength(0.4))
      .force("charge", forceManyBody().strength(-1200))
      .force("center", forceCenter(W / 2, H / 2))
      .force("x", forceX(W / 2).strength(0.05))
      .force("y", forceY(H / 2).strength(0.08))
      .force("collide", forceCollide<N>().radius((d) => 34 + d.deg * 2))
      .stop();
    for (let i = 0; i < 320; i++) sim.tick();
    fit(ns, W, H, 120, 50);
    return ns;
  }, [rel]);
  const byId = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);

  // play: replay the story from the first meeting to now
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const t0 = performance.now();
    const from = minPos;
    const dur = 9000;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      setAt(Math.round(from + (maxPos - from) * k));
      if (k < 1) raf = requestAnimationFrame(step);
      else setPlaying(false);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, minPos, maxPos]);

  const visible = nodes.filter((n) => n.first_pos <= at);
  const linkState = (l: RelLink) => {
    const snap = [...l.history].reverse().find((h) => h.pos <= at);
    return snap ? { kind: snap.kind, label: snap.label, weather: snap.weather } : l.since_pos <= at ? { kind: l.kind, label: l.label, weather: l.weather } : null;
  };
  const focus = picked ?? hover;
  const near = useMemo(() => {
    if (!focus) return null;
    const s = new Set([focus]);
    for (const l of rel.links) {
      if (l.a === focus) s.add(l.b);
      if (l.b === focus) s.add(l.a);
    }
    return s;
  }, [focus, rel.links]);
  const atChapter = [...rel.chapters].reverse().find((c) => c.start <= at) ?? rel.chapters[0];
  const pickedNode = picked ? byId[picked] : null;
  const pickedLinks = picked ? rel.links.filter((l) => (l.a === picked || l.b === picked) && l.since_pos <= at) : [];

  return (
    <div className="relative mx-auto max-w-[1400px] px-4">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[min(60vh,640px)] w-full" onClick={() => setPicked(null)}>
          <defs>
            <radialGradient id="node" cx="35%" cy="30%">
              <stop offset="0%" stopColor="#2a1c1f" />
              <stop offset="100%" stopColor="#0d0a0b" />
            </radialGradient>
            <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="6" />
            </filter>
          </defs>
          {/* links */}
          {rel.links.map((l) => {
            const s = linkState(l);
            const a = byId[l.a], b = byId[l.b];
            if (!a || !b) return null;
            const k = s ? KIND[s.kind] ?? KIND.other : KIND.other;
            const dim = focus != null && l.a !== focus && l.b !== focus;
            const mx = (a.x! + b.x!) / 2, my = (a.y! + b.y!) / 2;
            const dx = b.x! - a.x!, dy = b.y! - a.y!;
            const cx2 = mx - dy * 0.12, cy2 = my + dx * 0.12;
            const d = `M${a.x},${a.y} Q${cx2},${cy2} ${b.x},${b.y}`;
            return (
              <g key={l.id}>
                <motion.path
                  d={d}
                  fill="none"
                  stroke={k.stroke}
                  strokeWidth={s?.kind === "romance" ? 1.8 : 1.2}
                  strokeDasharray={k.dash}
                  initial={false}
                  animate={{ pathLength: s ? 1 : 0, opacity: s ? (dim ? 0.06 : 1) : 0 }}
                  transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                />
                {s?.weather === "storm" && !dim && (
                  <motion.circle r={2.2} fill="rgb(226,100,120)" animate={{ offsetDistance: ["0%", "100%"] }} style={{ offsetPath: `path("${d}")` }} transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }} />
                )}
              </g>
            );
          })}
          {/* people */}
          {nodes.map((n) => {
            const shown = n.first_pos <= at;
            const r = 20 + Math.min(n.deg, 8) * 1.6;
            const dim = near && !near.has(n.id);
            const isFocus = focus === n.id;
            return (
              <motion.g
                key={n.id}
                initial={false}
                animate={{ opacity: shown ? (dim ? 0.18 : 1) : 0, scale: shown ? 1 : 0.3 }}
                transition={shown ? { ...spring, damping: 14 } : { duration: 0.3 }}
                style={{ transformOrigin: `${n.x}px ${n.y}px`, cursor: "pointer", pointerEvents: shown ? "auto" : "none" }}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  setPicked((p) => (p === n.id ? null : n.id));
                }}
              >
                {isFocus && <circle cx={n.x} cy={n.y} r={r + 10} fill="rgba(226,100,120,0.35)" filter="url(#soft)" />}
                <circle cx={n.x} cy={n.y} r={r} fill="url(#node)" stroke={isFocus ? "rgb(226,100,120)" : "rgba(255,248,246,0.28)"} strokeWidth={isFocus ? 1.5 : 1} />
                <circle cx={n.x} cy={n.y} r={r - 4} fill="none" stroke="rgba(255,248,246,0.06)" />
                <text x={n.x} y={n.y! + 5} textAnchor="middle" className="fill-ivory font-serif text-[14px]">
                  {initials(n.id)}
                </text>
                <text x={n.x} y={n.y! + r + 16} textAnchor="middle" className="fill-ivory-2 font-serif text-[13px]" style={{ paintOrder: "stroke", stroke: "#060405", strokeWidth: 5 }}>
                  {n.id}
                </text>
              </motion.g>
            );
          })}
        </svg>

        {/* legend + counts */}
        <div className="pointer-events-none absolute top-2 left-2 space-y-3">
          <div className="flex gap-5">
            <span>
              <Count value={visible.length} className="block font-mono text-2xl text-ivory" />
              <span className="readout text-[9px]">PEOPLE MET</span>
            </span>
            <span>
              <Count value={rel.links.filter((l) => linkState(l)).length} className="block font-mono text-2xl text-ivory" />
              <span className="readout text-[9px]">BONDS</span>
            </span>
          </div>
          <div className="space-y-1">
            {(["romance", "family", "friendship", "rivalry", "acquaintance"] as RelKind[]).map((k) => (
              <div key={k} className="readout flex items-center gap-2 text-[9.5px]">
                <svg width="22" height="4">
                  <line x1="0" y1="2" x2="22" y2="2" stroke={KIND[k].stroke} strokeWidth="1.5" strokeDasharray={KIND[k].dash} />
                </svg>
                {KIND[k].label.toUpperCase()}
              </div>
            ))}
            <div className="readout flex items-center gap-2 text-[9.5px]">
              <span className="ml-2 h-1.5 w-1.5 rounded-full bg-maroon-3" /> <span className="ml-2">STORMY RIGHT NOW</span>
            </div>
          </div>
        </div>

        {/* dossier of the picked person */}
        <AnimatePresence>
          {pickedNode && (
            <motion.aside
              key={pickedNode.id}
              initial={{ opacity: 0, x: 30, filter: "blur(8px)" }}
              animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, x: 20 }}
              transition={softSpring}
              className="scroll-thin absolute top-2 right-2 max-h-[62vh] w-[320px] overflow-y-auto rounded-xl border border-line-2 bg-room-2/92 p-5 backdrop-blur-2xl"
            >
              <div className="readout flex justify-between text-[9.5px]">
                <span>DOSSIER · P-{String(nodes.indexOf(pickedNode) + 1).padStart(2, "0")}</span>
                <span>MET IN CH {pickedNode.first_chapter}</span>
              </div>
              <h3 className="mt-1.5 font-serif text-3xl text-ivory">
                <Scramble text={pickedNode.id} duration={500} />
              </h3>
              {pickedNode.about && <p className="mt-2 font-serif text-[15px] leading-relaxed text-ivory-2">{pickedNode.about}</p>}
              {pickedLinks.length > 0 && (
                <div className="mt-4 space-y-2">
                  <div className="readout text-[9.5px]">BOUND TO</div>
                  {pickedLinks.slice(0, 6).map((l, i) => {
                    const other = l.a === pickedNode.id ? l.b : l.a;
                    const s = linkState(l)!;
                    return (
                      <motion.button key={l.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: 0.05 * i }} onClick={() => setPicked(other)} className="block w-full text-left">
                        <span className="font-serif text-[15px] text-ivory hover:text-maroon-3">{other}</span>
                        <span className="readout line-clamp-1 block text-[10px]" style={{ color: KIND[s.kind]?.stroke }}>
                          {s.label}
                          {l.history.length > 1 ? ` · changed ${l.history.length - 1}×` : ""}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              )}
              <button onClick={() => onTalk(pickedNode.id)} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-maroon py-2 text-sm text-ivory hover:bg-maroon-2">
                <MessagesSquare size={14} /> Talk to {/^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|Lord|Colonel|Captain)\b/i.test(pickedNode.id) ? pickedNode.id : pickedNode.id.split(" ")[0]}
              </button>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* time scrubber: watch the web grow */}
      <div className="mx-auto mt-2 flex max-w-3xl items-center gap-4">
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={() => {
            if (!playing && at >= maxPos) setAt(minPos);
            setPlaying((p) => !p);
          }}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-maroon text-ivory shadow-[0_0_30px_-6px_rgba(226,100,120,0.8)]"
          aria-label={playing ? "Pause" : "Replay the story"}
        >
          {playing ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
        </motion.button>
        <div className="flex-1">
          <div className="relative h-6">
            {rel.chapters
              .filter((c) => c.start <= maxPos)
              .map((c) => (
                <span key={c.index} className="absolute top-0 h-6 w-px bg-line-2" style={{ left: `${((c.start - minPos) / Math.max(maxPos - minPos, 1)) * 100}%` }} />
              ))}
            <input type="range" min={minPos} max={maxPos} value={at} onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} className="absolute inset-0 w-full accent-[#e26478]" aria-label="Move through the story" />
          </div>
          <div className="readout mt-1 flex justify-between text-[10px]">
            <span>FIRST MEETING</span>
            <span className="text-ivory-2">
              CH {atChapter?.index} · {atChapter?.title.toUpperCase()}
            </span>
            <span>WHERE YOU ARE</span>
          </div>
        </div>
      </div>
      <p className="readout mt-3 text-center text-[10px]">PRESS PLAY TO WATCH THE STORY BIND THEM · TAP ANYONE FOR THEIR DOSSIER</p>
    </div>
  );
}

// ---------------- the map ----------------

type P = SimulationNodeDatum & { id: string; kind: string; description: string; first_chapter: number };

function InkMap({ map, chapter }: { map: WorldMap; chapter: number }) {
  const W = 1300, H = 600;
  const [picked, setPicked] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(map.journeys[0]?.who ?? null);
  const places = useMemo(() => {
    const ps: P[] = map.places.map((p, i) => ({ id: p.name, kind: p.kind, description: p.description, first_chapter: p.first_chapter, x: W / 2 + Math.cos(i * 2.4) * 260, y: H / 2 + Math.sin(i * 2.4) * 180 }));
    const ids = new Set(ps.map((p) => p.id));
    const edges = map.edges.filter((e) => ids.has(e.a) && ids.has(e.b)).map((e) => ({ source: e.a, target: e.b }));
    const sim = forceSimulation(ps)
      .force("link", forceLink<P, { source: string; target: string }>(edges).id((d) => d.id).distance(170))
      .force("charge", forceManyBody().strength(-700))
      .force("center", forceCenter(W / 2, H / 2))
      .force("collide", forceCollide(80))
      .force("x", forceX(W / 2).strength(0.12))
      .force("y", forceY(H / 2).strength(0.12))
      .stop();
    for (let i = 0; i < 300; i++) sim.tick();
    fit(ps, W, H, 220, 80, 1.6);
    return ps;
  }, [map]);
  const at = Object.fromEntries(places.map((p) => [p.id, p]));
  const journey = map.journeys.find((j) => j.who === who);
  // a journey is the chain of places someone passed through, in story order
  const stops = (journey?.steps ?? []).flatMap((s, i) => (i === 0 && s.from ? [s.from, s.to] : [s.to])).filter((n, i, arr) => at[n] && n !== arr[i - 1]);
  const jpath = stops.length > 1 ? stops.map((n, i) => `${i ? "L" : "M"}${at[n].x},${at[n].y}`).join(" ") : null;
  const jstop = stops.length === 1 ? at[stops[0]] : null;
  const pickedPlace = picked ? map.places.find((p) => p.name === picked) : null;

  return (
    <div className="relative mx-auto max-w-[1400px] px-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[min(60vh,640px)] w-full" onClick={() => setPicked(null)}>
        <defs>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="rgba(255,248,246,0.035)" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#grid)" />
        {map.edges.map((e, i) => {
          const a = at[e.a], b = at[e.b];
          if (!a || !b) return null;
          return <motion.line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(255,248,246,0.22)" strokeDasharray={e.kind === "route" ? "6 6" : "1 5"} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, delay: 0.3 + i * 0.05 }} />;
        })}
        {jpath && (
          <g key={who}>
            <motion.path d={jpath} fill="none" stroke="rgba(226,100,120,0.9)" strokeWidth={1.6} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 3, ease: "easeInOut" }} />
            <motion.circle r={5} fill="rgb(226,100,120)" style={{ offsetPath: `path("${jpath}")` }} animate={{ offsetDistance: ["0%", "100%"] }} transition={{ duration: 3, ease: "easeInOut", repeat: Infinity, repeatDelay: 1.5 }} />
          </g>
        )}
        {jstop && <motion.circle key={who} cx={jstop.x} cy={jstop.y} fill="none" stroke="rgb(226,100,120)" strokeWidth={1.5} animate={{ r: [14, 34], opacity: [1, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />}
        {places.map((p, i) => (
          <motion.g
            key={p.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: 0.1 + i * 0.06 }}
            style={{ cursor: "pointer" }}
            onClick={(e) => {
              e.stopPropagation();
              setPicked(p.id);
            }}
          >
            <circle cx={p.x} cy={p.y} r={picked === p.id ? 9 : 6} fill={p.first_chapter === chapter ? "rgb(226,100,120)" : "rgba(255,248,246,0.9)"} />
            <circle cx={p.x} cy={p.y} r={16} fill="none" stroke="rgba(255,248,246,0.15)" />
            {p.first_chapter === chapter && <motion.circle cx={p.x} cy={p.y} r={16} fill="none" stroke="rgb(226,100,120)" animate={{ r: [10, 30], opacity: [0.8, 0] }} transition={{ duration: 2, repeat: Infinity }} />}
            <text x={p.x} y={p.y! - 22} textAnchor="middle" className="fill-ivory font-serif text-[16px] italic" style={{ paintOrder: "stroke", stroke: "#060405", strokeWidth: 5 }}>
              {p.id}
            </text>
            <text x={p.x} y={p.y! + 30} textAnchor="middle" className="fill-ivory-3 font-mono text-[9px] uppercase">
              {p.kind}
            </text>
          </motion.g>
        ))}
      </svg>
      <div className="pointer-events-none absolute top-2 left-6">
        <Count value={map.places.length} className="block font-mono text-2xl text-ivory" />
        <span className="readout text-[9px]">PLACES SO FAR</span>
        <div className="readout mt-2 flex items-center gap-2 text-[9.5px]">
          <span className="h-1.5 w-1.5 rounded-full bg-maroon-3" /> NEW THIS CHAPTER
        </div>
      </div>
      {map.journeys.length > 0 && (
        <div className="mx-auto mt-1 flex max-w-3xl flex-wrap items-center justify-center gap-2">
          <span className="readout mr-1">FOLLOW A JOURNEY</span>
          {map.journeys.map((j) => (
            <button key={j.who} onClick={() => setWho(j.who)} className={cx("rounded-full border px-3 py-1 text-xs transition", who === j.who ? "border-maroon-3 bg-maroon/30 text-ivory" : "border-line-2 text-ivory-3 hover:text-ivory")}>
              {j.who}
            </button>
          ))}
        </div>
      )}
      <AnimatePresence>
        {pickedPlace && (
          <motion.aside key={pickedPlace.name} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} transition={softSpring} className="absolute top-2 right-6 w-[300px] rounded-xl border border-line-2 bg-room-2/92 p-5 backdrop-blur-2xl">
            <div className="readout text-[9.5px]">
              {pickedPlace.kind.toUpperCase()} · FIRST IN CH {pickedPlace.first_chapter}
            </div>
            <h3 className="mt-1 font-serif text-2xl text-ivory italic">{pickedPlace.name}</h3>
            <p className="mt-2 font-serif text-[15px] leading-relaxed text-ivory-2">{pickedPlace.description}</p>
            {map.journeys.filter((j) => j.steps.some((s) => s.to === pickedPlace.name || s.from === pickedPlace.name)).length > 0 && (
              <div className="readout mt-3 text-[10px]">
                PASSED THROUGH BY {map.journeys.filter((j) => j.steps.some((s) => s.to === pickedPlace.name || s.from === pickedPlace.name)).map((j) => j.who.toUpperCase()).join(", ")}
              </div>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------- threads ----------------

function Threads({ view, pins, envs, onGo }: { view: BrainView | null; pins: Pin[]; envs: Envelope[]; onGo: (p: number) => void }) {
  const open = (view?.threads ?? []).filter((t) => !t.resolved);
  const closed = (view?.threads ?? []).filter((t) => t.resolved);
  const col = (title: string, n: number, children: React.ReactNode) => (
    <section>
      <div className="readout mb-4 flex items-center gap-3">
        {title} <Count value={n} className="text-ivory" />
        <span className="h-px flex-1 bg-line" />
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
  const card = (key: string, i: number, body: React.ReactNode, onClick?: () => void, tone: "book" | "yours" | "done" = "book") => (
    <motion.button
      key={key}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: i * 0.05 }}
      whileHover={{ x: 4 }}
      onClick={onClick}
      className={cx("block w-full rounded-xl border px-4 py-3 text-left backdrop-blur", tone === "yours" ? "border-maroon-3/40 bg-maroon/10" : tone === "done" ? "border-line bg-transparent opacity-60" : "border-line-2 bg-room-2/70")}
    >
      {body}
    </motion.button>
  );
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-6 py-8 md:grid-cols-3">
      {col(
        "THE BOOK IS ASKING",
        open.length,
        open.map((t, i) => card(t.question, i, <><div className="font-serif text-[17px] leading-snug text-ivory">{t.question}</div><div className="readout mt-1 text-[10px]">OPENED IN CH {t.chapter}</div></>, t.position != null ? () => onGo(t.position!) : undefined)),
      )}
      {col(
        "YOU'RE WAITING ON",
        pins.filter((p) => !p.answered).length + envs.filter((e) => e.status === "sealed").length,
        <>
          {pins.map((p, i) => card(p.id, i, <><div className="font-serif text-[17px] leading-snug text-ivory">{p.question}</div><div className="readout mt-1 text-[10px]">{p.answered ? "PIN · ANSWERED" : "PIN · WAITING"}</div></>, p.position != null ? () => onGo(p.answered && p.answer_position != null ? p.answer_position : p.position!) : undefined, p.answered ? "done" : "yours"))}
          {envs.map((e, i) => card(e.id, i + pins.length, <><div className="font-serif text-[17px] leading-snug text-ivory">{e.question}</div><div className="readout mt-1 text-[10px]">{e.status === "sealed" ? "SEALED GUESS · OPENS ITSELF" : "OPENED"}</div></>, undefined, e.status === "sealed" ? "yours" : "done"))}
          {!pins.length && !envs.length && <p className="font-serif text-ivory-3 italic">Pin a question or seal a guess while you read; they wait for you here.</p>}
        </>,
      )}
      {col(
        "ANSWERED SO FAR",
        closed.length,
        closed.map((t, i) => card(t.question, i, <><div className="font-serif text-[16px] leading-snug text-ivory-2 line-through decoration-ivory-3/40">{t.question}</div><div className="readout mt-1 text-[10px]">CH {t.chapter}</div></>, undefined, "done")),
      )}
    </div>
  );
}

// ---------------- timeline ----------------

function Timeline({ view, chapters }: { view: BrainView; chapters: { index: number; title: string }[] }) {
  const by = new Map<number, string[]>();
  for (const e of view.events) by.set(e.chapter, [...(by.get(e.chapter) ?? []), e.summary]);
  const chs = [...by.keys()].sort((a, b) => a - b);
  return (
    <div className="scroll-thin mx-auto mt-6 flex max-w-[100vw] gap-6 overflow-x-auto px-10 pb-10">
      {chs.map((c, i) => (
        <motion.section key={c} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: i * 0.08 }} className="w-[300px] shrink-0">
          <div className="flex items-center gap-3">
            <span className="font-mono text-3xl text-ivory">{String(c).padStart(2, "0")}</span>
            <span className="h-px flex-1 bg-gradient-to-r from-maroon-3 to-transparent" />
          </div>
          <div className="readout mt-1 truncate">{chapters.find((x) => x.index === c)?.title.toUpperCase()}</div>
          <ol className="mt-4 space-y-3 border-l border-line pl-4">
            {by.get(c)!.map((s, j) => (
              <motion.li key={j} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: i * 0.08 + j * 0.04 }} className="relative font-serif text-[15px] leading-snug text-ivory-2">
                <span className="absolute top-2 -left-[19.5px] h-1.5 w-1.5 rounded-full bg-ivory-3" />
                {s}
              </motion.li>
            ))}
          </ol>
        </motion.section>
      ))}
    </div>
  );
}
