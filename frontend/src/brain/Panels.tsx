import { AnimatePresence, motion } from "motion/react";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import { useMemo, useState } from "react";
import type { BrainView, Envelope, Pin } from "@/lib/api";
import type { WorldMap } from "@/lib/api-fiction";
import { Count } from "@/ui/fx";
import { cx, softSpring, spring } from "@/ui/kit";

/** Stretch a laid-out graph to fill the frame. */
export function fit<T extends SimulationNodeDatum>(ns: T[], W: number, H: number, px: number, py: number, maxScale = 3) {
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


// ---------------- the map ----------------

type P = SimulationNodeDatum & { id: string; kind: string; description: string; first_chapter: number };

export function InkMap({ map, chapter }: { map: WorldMap; chapter: number }) {
  // a wide stage so places breathe: the frame follows the screen's shape
  const W = 1800, H = typeof window !== "undefined" ? Math.round(Math.max(700, Math.min(1100, (1800 * (innerHeight - 300)) / Math.max(innerWidth - 120, 600)))) : 820;
  const [picked, setPicked] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(map.journeys[0]?.who ?? null);
  const places = useMemo(() => {
    const ps: P[] = map.places.map((p, i) => ({ id: p.name, kind: p.kind, description: p.description, first_chapter: p.first_chapter, x: W / 2 + Math.cos(i * 2.4) * 420, y: H / 2 + Math.sin(i * 2.4) * 300 }));
    const ids = new Set(ps.map((p) => p.id));
    const linked = new Set(map.edges.flatMap((e) => [e.a, e.b]));
    const edges = map.edges.filter((e) => ids.has(e.a) && ids.has(e.b)).map((e) => ({ source: e.a, target: e.b }));
    const sim = forceSimulation(ps)
      .force("link", forceLink<P, { source: string; target: string }>(edges).id((d) => d.id).distance(260))
      .force("charge", forceManyBody().strength(-2200))
      .force("center", forceCenter(W / 2, H / 2))
      .force("collide", forceCollide<P>((d) => Math.max(95, d.id.length * 5.5)).strength(1))
      .force("x", forceX<P>(W / 2).strength((d) => (linked.has(d.id) ? 0.03 : 0.25)))
      .force("y", forceY<P>(H / 2).strength((d) => (linked.has(d.id) ? 0.05 : 0.25)))
      .stop();
    for (let i = 0; i < 400; i++) sim.tick();
    // stretch each axis on its own so the places fill the whole stage
    const xs = ps.map((p) => p.x!), ys = ps.map((p) => p.y!);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (const p of ps) {
      p.x = 170 + ((p.x! - x0) / Math.max(x1 - x0, 1)) * (W - 340);
      p.y = 70 + ((p.y! - y0) / Math.max(y1 - y0, 1)) * (H - 150);
    }
    return ps;
  }, [map, H]);
  const at = Object.fromEntries(places.map((p) => [p.id, p]));
  const journey = map.journeys.find((j) => j.who === who);
  // a journey is the chain of places someone passed through, in story order
  const stops = (journey?.steps ?? []).flatMap((s, i) => (i === 0 && s.from ? [s.from, s.to] : [s.to])).filter((n, i, arr) => at[n] && n !== arr[i - 1]);
  const jpath = stops.length > 1 ? stops.map((n, i) => `${i ? "L" : "M"}${at[n].x},${at[n].y}`).join(" ") : null;
  const jstop = stops.length === 1 ? at[stops[0]] : null;
  const pickedPlace = picked ? map.places.find((p) => p.name === picked) : null;

  return (
    <div className="relative h-full">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="h-[max(360px,calc(100dvh-300px))] w-full" onClick={() => setPicked(null)}>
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
            <circle cx={p.x} cy={p.y} r={picked === p.id ? 11 : 8} fill={p.first_chapter === chapter ? "rgb(226,100,120)" : "rgba(255,248,246,0.9)"} />
            <circle cx={p.x} cy={p.y} r={16} fill="none" stroke="rgba(255,248,246,0.15)" />
            {p.first_chapter === chapter && <motion.circle cx={p.x} cy={p.y} r={16} fill="none" stroke="rgb(226,100,120)" animate={{ r: [10, 30], opacity: [0.8, 0] }} transition={{ duration: 2, repeat: Infinity }} />}
            <text x={p.x} y={p.y! - 28} textAnchor="middle" className="fill-ivory font-serif text-[25px] italic" style={{ paintOrder: "stroke", stroke: "#060405", strokeWidth: 5 }}>
              {p.id}
            </text>
            <text x={p.x} y={p.y! + 38} textAnchor="middle" className="fill-ivory-3 font-mono text-[13px] uppercase tracking-widest">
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

export function Threads({ view, pins, envs, onGo }: { view: BrainView | null; pins: Pin[]; envs: Envelope[]; onGo: (p: number) => void }) {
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
      initial={{ opacity: 0, y: 30, rotateX: 18 }}
      whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
      viewport={{ once: true, margin: "-60px" }}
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

