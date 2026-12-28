import { AnimatePresence, motion } from "motion/react";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import { useMemo, useState } from "react";
import type { BrainView, Envelope, Pin } from "@/lib/api";
import type { WorldMap } from "@/lib/api-fiction";
import { t, useT } from "@/i18n";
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
  useT();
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
      // one place (or a straight line of them) has no spread to stretch: it sits in the middle
      p.x = x1 - x0 < 1 ? W / 2 : 170 + ((p.x! - x0) / (x1 - x0)) * (W - 340);
      p.y = y1 - y0 < 1 ? H / 2 : 70 + ((p.y! - y0) / (y1 - y0)) * (H - 150);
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
            <motion.path d={jpath} fill="none" stroke="rgba(var(--glow),0.9)" strokeWidth={1.6} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 3, ease: "easeInOut" }} />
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
        <span className="readout text-[9px]">{map.places.length === 1 ? t("brain.place_so_far", "PLACE SO FAR") : t("brain.places_so_far", "PLACES SO FAR")}</span>
        <div className="readout mt-2 flex items-center gap-2 text-[9.5px]">
          <span className="h-1.5 w-1.5 rounded-full bg-maroon-3" /> {t("brain.new_chapter", "NEW THIS CHAPTER")}
        </div>
      </div>
      {map.journeys.length > 0 && (
        <div className="mx-auto mt-1 flex max-w-3xl flex-wrap items-center justify-center gap-2">
          <span className="readout mr-1">{t("brain.journey", "FOLLOW A JOURNEY")}</span>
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


// ---------------- threads: a red-string board ----------------

type Note = {
  key: string;
  question: string;
  chapter?: number;
  tag: string;
  tone: "book" | "yours" | "done";
  sources: { position: number; text: string }[];
  go?: number;
};

function tilt(k: string) {
  let h = 0;
  for (const c of k) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 50) - 25) / 10; // -2.5..2.5 deg
}

/**
 * Open threads (PRD 6.3) as an investigator's board: each question is a pinned note, and a red thread
 * runs down to the line of the book that raised it (the book's own words, found server-side). Hover a
 * note for how we got here. Answered questions hang from a cut thread. The reader's pins sit in maroon.
 */
export function Threads({ view, pins, envs, onGo }: { view: BrainView | null; pins: Pin[]; envs: Envelope[]; onGo: (p: number) => void }) {
  useT();
  const [tab, setTab] = useState<"open" | "yours" | "done">("open");
  const book = view?.threads ?? [];
  const notes: Record<typeof tab, Note[]> = {
    open: book.filter((t, i) => !t.resolved && book.findIndex((x) => x.question === t.question) === i).map((t) => ({ key: t.question, question: t.question, chapter: t.chapter, tag: `RAISED IN CH ${t.chapter}`, tone: "book", sources: t.sources ?? [], go: t.sources?.[0]?.position ?? t.position })),
    yours: [
      ...pins.map((p) => ({ key: p.id, question: p.question, tag: p.answered ? "YOUR PIN · ANSWERED" : "YOUR PIN · WAITING", tone: (p.answered ? "done" : "yours") as Note["tone"], sources: [], go: p.answered && p.answer_position != null ? p.answer_position : p.position })),
      ...envs.map((e) => ({ key: e.id, question: e.question, tag: e.status === "sealed" ? `SEALED GUESS · “${e.guess}”` : `OPENED · YOU SAID “${e.guess}”`, tone: (e.status === "sealed" ? "yours" : "done") as Note["tone"], sources: [], go: e.position })),
    ],
    done: book.filter((t) => t.resolved).map((t) => ({ key: t.question, question: t.question, chapter: t.chapter, tag: `ANSWERED · RAISED CH ${t.chapter}`, tone: "done", sources: t.sources ?? [], go: t.sources?.[0]?.position ?? t.position })),
  };
  const shown = notes[tab];
  return (
    <div className="relative">
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {(
          [
            ["open", t("brain.tab_open", "The book is asking"), notes.open.length],
            ["yours", t("brain.tab_yours", "You're waiting on"), notes.yours.length],
            ["done", t("brain.tab_done", "Answered so far"), notes.done.length],
          ] as const
        ).map(([id, label, n]) => (
          <button key={id} onClick={() => setTab(id)} className={cx("relative rounded-full border px-4 py-1.5 text-xs transition", tab === id ? "border-maroon-3 text-ivory" : "border-line-2 text-ivory-3 hover:text-ivory-2")}>
            {tab === id && <motion.span layoutId="thread-tab" className="absolute inset-0 rounded-full bg-maroon/40" transition={spring} />}
            <span className="relative">
              {label} <span className="ml-1 font-mono text-ivory">{n}</span>
            </span>
          </button>
        ))}
        <span className="readout ml-auto hidden text-[9.5px] md:inline">{t("brain.thread_help", "EACH RED THREAD RUNS TO THE LINE THAT RAISED IT · HOVER FOR HOW WE GOT HERE")}</span>
      </div>
      {shown.length === 0 ? (
        <p className="mt-16 text-center font-serif text-xl text-ivory-3 italic">
          {tab === "yours" ? t("brain.empty_yours", "Pin a question or make a prediction while you read; it hangs here until the book answers.") : tab === "done" ? t("brain.empty_done", "Nothing answered yet. Keep reading.") : t("brain.empty_open", "The book hasn't left anything open yet.")}
        </p>
      ) : (
        <div className="columns-1 gap-10 md:columns-2 xl:columns-3">
          <AnimatePresence mode="popLayout">
            {shown.map((n, i) => (
              <NoteCard key={`${tab}:${n.key}`} n={n} i={i} onGo={onGo} />
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

/** The book's line in quotes, unless it brings its own: never "Lizzy.””". */
function quoted(text: string) {
  const s = text.replace(/_/g, "");
  return /["“”]/.test(s) ? s : `“${s}”`;
}

function NoteCard({ n, i, onGo }: { n: Note; i: number; onGo: (p: number) => void }) {
  const [hover, setHover] = useState(false);
  const r = tilt(n.key);
  const cut = n.tone === "done";
  const first = n.sources[0];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -40, rotate: r * 3 }}
      animate={{ opacity: 1, y: 0, rotate: hover ? 0 : r }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 160, damping: 16, delay: Math.min(i, 9) * 0.06 }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="mb-10 break-inside-avoid"
    >
      {/* the note */}
      <button
        onClick={() => n.go != null && onGo(n.go)}
        className={cx(
          "relative block w-full rounded-sm px-5 pt-6 pb-4 text-left shadow-[0_18px_40px_-18px_rgba(0,0,0,0.95)] transition-shadow",
          n.tone === "yours" ? "bg-[linear-gradient(160deg,#5a1424,#2e0a13)]" : n.tone === "done" ? "bg-[linear-gradient(160deg,#1d1416,#120c0e)] opacity-75" : "bg-[linear-gradient(160deg,#efe6dc,#d9cbbd)]",
          hover && "shadow-[0_26px_60px_-18px_rgba(0,0,0,1),0_0_40px_-12px_rgba(var(--glow),0.55)]",
        )}
      >
        {/* pushpin */}
        <span className="absolute top-2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff9aa8,var(--maroon-2)_55%,#4a0b16)] shadow-[0_3px_5px_rgba(0,0,0,0.6)]" />
        <span className={cx("readout block text-[9px]", n.tone === "book" ? "text-[#7a2232]" : "text-maroon-3")}>{n.tag}</span>
        <span className={cx("mt-1.5 block font-serif text-[19px] leading-snug italic", n.tone === "book" ? "text-[#2b1d1c]" : "text-ivory", cut && "line-through decoration-1 decoration-ivory-3/50")}>{n.question}</span>
        {cut && <span className="absolute top-4 right-3 rotate-[-12deg] rounded border border-maroon-3/70 px-1.5 py-0.5 font-mono text-[9px] tracking-widest text-maroon-3">ANSWERED</span>}
      </button>

      {/* the thread, down to the book's own words */}
      {first && (
        <>
          <svg viewBox="0 0 100 46" preserveAspectRatio="none" className="mx-auto block h-12 w-24 overflow-visible">
            {cut ? (
              <>
                <motion.path d="M50 0 C 46 8, 54 12, 50 18" fill="none" stroke="#c02a3f" strokeWidth="1.6" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6 }} />
                <motion.path d="M50 30 C 46 36, 54 40, 50 46" fill="none" stroke="#c02a3f" strokeWidth="1.6" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, delay: 0.3 }} />
              </>
            ) : (
              <motion.path d={hover ? "M50 0 C 50 15, 50 30, 50 46" : "M50 0 C 38 14, 62 30, 50 46"} fill="none" stroke="var(--maroon-3)" strokeWidth="1.8" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, delay: 0.2 + Math.min(i, 9) * 0.06 }} style={{ filter: "drop-shadow(0 0 3px rgba(var(--glow),0.7))" }} />
            )}
          </svg>
          <div className="space-y-2">
            {(hover ? n.sources : [first]).map((src, j) => (
              <motion.button
                key={src.position}
                layout
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...softSpring, delay: j * 0.08 }}
                onClick={() => onGo(src.position)}
                className="block w-full border-l-2 border-[var(--maroon-3)]/70 bg-white/[0.035] px-4 py-2.5 text-left hover:bg-white/[0.07]"
              >
                <span className="readout block text-[9px]">{j === 0 ? "WHERE IT BEGAN" : "THEN"} · TAP TO GO THERE</span>
                <span className="mt-1 block font-serif text-[14.5px] leading-snug text-ivory-2">{quoted(src.text)}</span>
              </motion.button>
            ))}
            {!hover && n.sources.length > 1 && <span className="readout block text-center text-[9px]">+{n.sources.length - 1} MORE · HOVER</span>}
          </div>
        </>
      )}
    </motion.div>
  );
}
