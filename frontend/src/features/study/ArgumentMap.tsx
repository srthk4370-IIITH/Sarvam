import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { studyApi, type ArgEdge, type ArgKind, type ArgNode, type ArgumentMap as ArgMap, type Counterpoints } from "@/lib/api-study";
import { Button, Empty, Kicker, Loaded, Outside, Reveal, cx, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Src, Wait, useRun } from "./_shared";

// Data series use ivory tints only; maroon marks the node the reader is looking at.
const KIND: Record<ArgKind, { row: number; ink: string; label: string }> = {
  thesis: { row: 0, ink: "rgba(255,248,246,1)", label: "Thesis" },
  claim: { row: 1, ink: "rgba(255,248,246,0.8)", label: "Claim" },
  premise: { row: 2, ink: "rgba(255,248,246,0.55)", label: "Premise" },
  example: { row: 2, ink: "rgba(255,248,246,0.4)", label: "Example" },
  objection: { row: 2, ink: "rgba(255,248,246,0.65)", label: "Objection" },
  reply: { row: 3, ink: "rgba(255,248,246,0.65)", label: "Reply" },
};
const W = 170;
const H = 78;
type Placed = ArgNode & { x: number; y: number };

function layout(nodes: ArgNode[]) {
  const rows: ArgNode[][] = [[], [], [], []];
  for (const n of nodes) rows[KIND[n.kind]?.row ?? 1].push(n);
  const used = rows.filter((r) => r.length);
  const width = Math.max(640, Math.max(1, ...used.map((r) => r.length)) * (W + 18) + 24);
  const placed: Placed[] = [];
  used.forEach((row, ri) => {
    const x0 = (width - (row.length * (W + 18) - 18)) / 2;
    row.forEach((n, i) => placed.push({ ...n, x: x0 + i * (W + 18), y: 12 + ri * 134 }));
  });
  return { placed, width, height: 24 + Math.max(0, used.length - 1) * 134 + H };
}

function path(a: Placed, b: Placed) {
  const ax = a.x + W / 2;
  const bx = b.x + W / 2;
  if (a.y === b.y) return `M ${ax} ${a.y + H} C ${ax} ${a.y + H + 40}, ${bx} ${a.y + H + 40}, ${bx} ${a.y + H}`;
  const up = a.y > b.y;
  const ay = up ? a.y : a.y + H;
  const by = up ? b.y + H : b.y;
  return `M ${ax} ${ay} C ${ax} ${(ay + by) / 2}, ${bx} ${(ay + by) / 2}, ${bx} ${by}`;
}

export default function ArgumentMap({ bookId, position, chapter, language, onJump }: FeatureProps) {
  const map = useLoad<ArgMap>(() => studyApi.argumentMap(bookId, chapter, position, language), [bookId, chapter, position, language]);
  const counter = useRun<Counterpoints>();
  const [sel, setSel] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);

  return (
    <div ref={ref} className="space-y-4">
      <Loaded state={map} label="Reading for the thesis, claims and objections…">
        {(m) => <Body m={m} wide={width >= 640} sel={sel} setSel={setSel} counter={counter} bookId={bookId} position={position} language={language} onJump={onJump} />}
      </Loaded>
    </div>
  );
}

type BodyProps = { m: ArgMap; wide: boolean; sel: string | null; setSel: (s: string | null) => void; counter: ReturnType<typeof useRun<Counterpoints>> } & Pick<FeatureProps, "bookId" | "position" | "language" | "onJump">;

function Body({ m, wide, sel, setSel, counter, bookId, position, language, onJump }: BodyProps) {
  const { placed, width, height } = useMemo(() => layout(m.nodes), [m]);
  const byId = Object.fromEntries(placed.map((p) => [p.id, p]));
  const selected = m.nodes.find((n) => n.id === sel);
  const linked = (e: ArgEdge) => e.from === sel || e.to === sel;
  if (!m.nodes.length) return <Empty>No argument to map here yet. Read a little further and it will take shape.</Empty>;

  const detail = selected && (
    <Reveal show>
      <div className="space-y-3 rounded-xl border border-maroon-3/40 bg-maroon/10 p-4">
        <Kicker>{(KIND[selected.kind] ?? KIND.claim).label}</Kicker>
        <p className="font-serif text-[17px] text-ivory">{selected.text}</p>
        {selected.source ? <Src source={selected.source} onJump={onJump} /> : <p className="readout">NO QUOTE FOR THIS ONE</p>}
        <Button disabled={counter.busy} onClick={() => void counter.run(() => studyApi.counterpoints(bookId, position, selected.text, language))}>
          Push back on this
        </Button>
        <Wait state={counter} steps={["Gathering objections…"]} />
        {counter.data?.claim === selected.text && (
          <div className="space-y-2">
            <Outside>{counter.data.label}</Outside>
            {counter.data.counterpoints.filter((c) => c.point).map((c, i) => (
              <Arrive key={i} i={i} className="border-t border-line pt-2 text-sm text-ivory-2">
                {c.from && <div className="readout">{c.from}</div>}
                <p>{c.point}</p>
                {c.question && <p className="font-serif italic">{c.question}</p>}
              </Arrive>
            ))}
          </div>
        )}
      </div>
    </Reveal>
  );

  return (
    <div className="space-y-4">
      <div>
        <Kicker decode>{`${m.complete === false ? "so far" : "this part"} · ${m.nodes.length} parts · ${m.edges.length} links`}</Kicker>
        {m.chapter_title && <h3 className="mt-1 font-serif text-2xl text-ivory">{m.chapter_title}</h3>}
        {m.gist && <p className="mt-1 font-serif text-[15px] text-ivory-2 italic">{m.gist}</p>}
      </div>
      {wide ? (
        <div className="overflow-x-auto pb-2">
          <svg viewBox={`0 0 ${width} ${height + 40}`} style={{ minWidth: Math.min(width, 900) }} className="w-full" role="img" aria-label={`Argument map with ${m.nodes.length} parts`}>
            {m.edges.map((e, i) => {
              const a = byId[e.from];
              const b = byId[e.to];
              if (!a || !b) return null;
              const on = sel !== null && linked(e);
              return (
                <motion.path key={i} d={path(a, b)} fill="none" stroke={on ? "rgb(226,100,120)" : "rgba(255,248,246,0.3)"} strokeOpacity={sel && !on ? 0.3 : 1} strokeDasharray={e.kind === "objects" ? "5 5" : e.kind === "illustrates" ? "1 4" : undefined} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, delay: 0.2 + i * 0.04 }} />
              );
            })}
            {placed.map((n, i) => (
              <motion.foreignObject key={n.id} x={n.x} y={n.y} width={W} height={H} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.04 }}>
                <button onClick={() => setSel(sel === n.id ? null : n.id)} aria-pressed={sel === n.id} className={cx("h-full w-full rounded-xl border bg-room-2 px-3 py-2 text-left", sel === n.id ? "border-maroon-3" : "border-line-2 hover:border-ivory-3")}>
                  <span className="readout block text-[9px]" style={{ color: (KIND[n.kind] ?? KIND.claim).ink }}>{(KIND[n.kind] ?? KIND.claim).label.toUpperCase()}</span>
                  <span className="line-clamp-3 text-[11.5px] leading-snug text-ivory">{n.text}</span>
                </button>
              </motion.foreignObject>
            ))}
          </svg>
        </div>
      ) : (
        <div className="space-y-2">
          {[...m.nodes].sort((a, b) => (KIND[a.kind] ?? KIND.claim).row - (KIND[b.kind] ?? KIND.claim).row).map((n, i) => {
            const to = m.edges.find((e) => e.from === n.id);
            const target = to && m.nodes.find((x) => x.id === to.to);
            return (
              <Arrive key={n.id} i={i}>
                <div style={{ marginLeft: (KIND[n.kind] ?? KIND.claim).row * 14 }}>
                  <button onClick={() => setSel(sel === n.id ? null : n.id)} aria-pressed={sel === n.id} className={cx("w-full rounded-xl border px-3 py-2 text-left", sel === n.id ? "border-maroon-3 bg-maroon/10" : "border-line-2", n.kind === "objection" && "border-dashed")}>
                    <span className="readout block text-[9px]" style={{ color: (KIND[n.kind] ?? KIND.claim).ink }}>
                      {(KIND[n.kind] ?? KIND.claim).label.toUpperCase()}
                      {to && target && ` · ${to.kind} the ${(KIND[target.kind] ?? KIND.claim).label.toLowerCase()}`.toUpperCase()}
                    </span>
                    <span className={cx("font-serif text-ivory", n.kind === "thesis" ? "text-lg" : "text-[15px]")}>{n.text}</span>
                  </button>
                </div>
                {sel === n.id && <div className="mt-2">{detail}</div>}
              </Arrive>
            );
          })}
        </div>
      )}
      {wide && detail}
      {!selected && <p className="readout">TOUCH A PART TO SEE THE WORDS IT RESTS ON · DASHED OBJECTS, DOTTED ILLUSTRATES</p>}
    </div>
  );
}
