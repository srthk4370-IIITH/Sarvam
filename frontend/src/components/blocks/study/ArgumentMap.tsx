"use client";

/**
 * I1 Argument map: the chapter's thesis, claims, premises, objections, replies and examples, drawn from the
 * text the reader has read, as a hairline instrument diagram. Every node carries a verified quote.
 * Selecting a node (vermilion = your focus) shows its source; "push back" adds counterpoints labelled outside the book.
 */

import { motion, useReducedMotion } from "motion/react";
import { MessageSquareWarning } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { studyApi, type ArgEdge, type ArgKind, type ArgNode, type ArgumentMap as Map, type Counterpoints } from "@/lib/api-study";
import { Button } from "@/components/ui";
import { ACCENT, Failure, Outside, Panel, Reveal, SourceChip, Thinking, useAsync, type StudyProps } from "./kit";

const KIND: Record<ArgKind, { row: number; color: string; label: string }> = {
  thesis: { row: 0, color: "#ecebe8", label: "Thesis" },
  claim: { row: 1, color: "#ffd166", label: "Claim" },
  premise: { row: 2, color: "#7cc4ff", label: "Premise" },
  example: { row: 2, color: "#a4a3a8", label: "Example" },
  objection: { row: 2, color: "#c49bff", label: "Objection" },
  reply: { row: 3, color: "#5fd3b0", label: "Reply" },
};
const NODE_W = 172;
const NODE_H = 66;
const GAP_X = 22;
const ROW_H = 132;
const PAD = 28;
const MONO = "var(--font-mono-face), ui-monospace, monospace";

function wrap(text: string, max = 24, lines = 3): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if ((cur + " " + w).trim().length > max) {
      if (cur) out.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
    if (out.length === lines) break;
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && text.length > out.join(" ").length) out[lines - 1] = out[lines - 1].replace(/\s?\S*$/, "") + "…";
  return out;
}

type Placed = ArgNode & { x: number; y: number };

function layout(nodes: ArgNode[]): { placed: Placed[]; width: number; height: number } {
  const rows: ArgNode[][] = [[], [], [], []];
  for (const n of nodes) rows[KIND[n.kind]?.row ?? 1].push(n);
  const used = rows.filter((r) => r.length);
  const widest = Math.max(1, ...used.map((r) => r.length));
  const width = Math.max(720, widest * (NODE_W + GAP_X) - GAP_X + PAD * 2);
  const placed: Placed[] = [];
  used.forEach((row, ri) => {
    const rowW = row.length * (NODE_W + GAP_X) - GAP_X;
    const x0 = (width - rowW) / 2;
    row.forEach((n, i) => placed.push({ ...n, x: x0 + i * (NODE_W + GAP_X), y: PAD + 18 + ri * ROW_H }));
  });
  return { placed, width, height: PAD * 2 + 18 + (used.length - 1) * ROW_H + NODE_H };
}

function edgePath(a: Placed, b: Placed): string {
  // from child a to parent b; vertical S-curve between facing edges, or a side arc within a row
  const ax = a.x + NODE_W / 2;
  const bx = b.x + NODE_W / 2;
  if (Math.abs(a.y - b.y) < 2) {
    const y = a.y + NODE_H;
    return `M ${ax} ${y} C ${ax} ${y + 40}, ${bx} ${y + 40}, ${bx} ${y}`;
  }
  const up = a.y > b.y;
  const ay = up ? a.y : a.y + NODE_H;
  const by = up ? b.y + NODE_H : b.y;
  const my = (ay + by) / 2;
  return `M ${ax} ${ay} C ${ax} ${my}, ${bx} ${my}, ${bx} ${by}`;
}

export function ArgumentMap({ bookId, position, chapter, language = "en-IN", onJump }: StudyProps) {
  const map = useAsync<Map>();
  const counter = useAsync<Counterpoints>();
  const [sel, setSel] = useState<string | null>(null);
  const reduce = useReducedMotion();
  const load = map.run;

  useEffect(() => {
    void load(() => studyApi.argumentMap(bookId, chapter, position, language));
  }, [bookId, chapter, position, language, load]);

  const m = map.data;
  const { placed, width, height } = useMemo(() => layout(m?.nodes ?? []), [m]);
  const byId = useMemo(() => Object.fromEntries(placed.map((p) => [p.id, p])), [placed]);
  const selected = sel ? byId[sel] : null;
  const linked = (e: ArgEdge) => sel !== null && (e.from === sel || e.to === sel);

  return (
    <Panel
      kicker={`Argument map · ${m?.complete === false ? "so far" : "this part"}`}
      title={m?.chapter_title ?? "How the case is built"}
      aside={m ? <span className="readout">{m.nodes.length} nodes · {m.edges.length} links</span> : null}
    >
      {map.busy && (
        <Thinking
          label="Mapping the argument"
          steps={["Reading the part you've finished", "Finding the main thesis", "Tracing claims, premises and objections", "Checking every quote against the text"]}
        />
      )}
      <Failure error={map.error} onRetry={map.retry} />
      {m && !map.busy && !m.nodes.length && <p className="py-6 text-center font-serif text-text-3 italic">No argument to map here yet.</p>}
      {m && !map.busy && m.nodes.length > 0 && (
        <>
          {m.gist && <p className="mb-3 font-serif text-[17px] text-text-2 italic">{m.gist}</p>}
          <div className="scrollbar-thin -mx-2 overflow-x-auto rounded-xl border border-line bg-black/25">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              style={{ minWidth: Math.min(width, 980) }}
              className="block w-full"
              role="img"
              aria-label={`Argument map with ${m.nodes.length} parts`}
            >
              <defs>
                <pattern id="am-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(255,255,255,0.025)" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width={width} height={height} fill="url(#am-grid)" />
              {/* row rules with mono labels */}
              {[...new Set(placed.map((p) => p.y))].map((y) => {
                const kinds = [...new Set(placed.filter((p) => p.y === y).map((p) => KIND[p.kind].label))];
                return (
                  <g key={y}>
                    <line x1={10} x2={width - 10} y1={y - 12} y2={y - 12} stroke="rgba(255,255,255,0.05)" />
                    <text x={12} y={y - 17} fontSize={8.5} fontFamily={MONO} fill="#6a6970" letterSpacing="0.16em">
                      {kinds.join(" / ").toUpperCase()}
                    </text>
                  </g>
                );
              })}
              {m.edges.map((e, i) => {
                const a = byId[e.from];
                const b = byId[e.to];
                if (!a || !b) return null;
                const on = linked(e);
                return (
                  <motion.path
                    key={`${e.from}-${e.to}-${i}`}
                    d={edgePath(a, b)}
                    fill="none"
                    stroke={on ? ACCENT : e.kind === "objects" ? "#c49bff" : "rgba(236,235,232,0.28)"}
                    strokeOpacity={sel && !on ? 0.25 : 1}
                    strokeWidth={on ? 1.4 : 1}
                    strokeDasharray={e.kind === "objects" ? "4 4" : e.kind === "illustrates" ? "1 3" : undefined}
                    initial={reduce ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.8, delay: 0.2 + i * 0.04 }}
                  />
                );
              })}
              {placed.map((n, i) => {
                const k = KIND[n.kind];
                const isSel = n.id === sel;
                const dim = sel !== null && !isSel && !m.edges.some((e) => linked(e) && (e.from === n.id || e.to === n.id));
                return (
                  <motion.g
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSel}
                    aria-label={`${k.label}: ${n.text}`}
                    onClick={() => setSel(isSel ? null : n.id)}
                    onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && setSel(isSel ? null : n.id)}
                    style={{ cursor: "pointer", outline: "none" }}
                    initial={reduce ? false : { opacity: 0 }}
                    animate={{ opacity: dim ? 0.35 : 1 }}
                    transition={{ duration: 0.4, delay: reduce ? 0 : i * 0.03 }}
                  >
                    <rect
                      x={n.x}
                      y={n.y}
                      width={NODE_W}
                      height={NODE_H}
                      rx={10}
                      fill={isSel ? "rgba(228,87,46,0.08)" : "rgba(14,14,17,0.85)"}
                      stroke={isSel ? ACCENT : "rgba(255,255,255,0.13)"}
                      strokeWidth={1}
                    />
                    <line x1={n.x + 12} x2={n.x + 26} y1={n.y + 14} y2={n.y + 14} stroke={k.color} strokeWidth={2} />
                    <text x={n.x + 32} y={n.y + 17} fontSize={8.5} fontFamily={MONO} fill={k.color} letterSpacing="0.16em">
                      {k.label.toUpperCase()}
                    </text>
                    {!n.grounded && (
                      <text x={n.x + NODE_W - 12} y={n.y + 17} fontSize={8.5} fontFamily={MONO} fill="#6a6970" textAnchor="end">
                        no quote
                      </text>
                    )}
                    {wrap(n.text).map((line, li) => (
                      <text key={li} x={n.x + 12} y={n.y + 33 + li * 13} fontSize={11.5} fill="#ecebe8" fontFamily="var(--font-geist-sans), sans-serif">
                        {line}
                      </text>
                    ))}
                  </motion.g>
                );
              })}
            </svg>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {(Object.keys(KIND) as ArgKind[]).map((k) => (
              <span key={k} className="label flex items-center gap-1.5">
                <span className="h-px w-3" style={{ background: KIND[k].color }} /> {KIND[k].label}
              </span>
            ))}
            <span className="label flex items-center gap-1.5">
              <svg width="14" height="2" aria-hidden><line x1="0" x2="14" y1="1" y2="1" stroke="#c49bff" strokeDasharray="3 3" /></svg> objects to
            </span>
          </div>
          {selected ? (
            <Reveal k={selected.id}>
              <div className="mt-4 rounded-xl border border-[#e4572e]/35 p-4">
                <div className="label mb-1" style={{ color: KIND[selected.kind].color }}>
                  {KIND[selected.kind].label}
                </div>
                <p className="font-serif text-lg text-text">{selected.text}</p>
                <SourceChip source={selected.source} onJump={onJump} />
                <div className="mt-3">
                  <Button
                    variant="ghost"
                    disabled={counter.busy}
                    onClick={() => void counter.run(() => studyApi.counterpoints(bookId, position, selected.text, language))}
                  >
                    <MessageSquareWarning size={14} /> Push back on this
                  </Button>
                </div>
                {counter.busy && <Thinking label="Gathering objections from outside the book" />}
                <Failure error={counter.error} onRetry={counter.retry} />
                {counter.data && counter.data.claim === selected.text && (
                  <div className="mt-3 space-y-2">
                    <Outside>{counter.data.label}</Outside>
                    {counter.data.counterpoints.filter((c) => c.point).map((c, i) => (
                      <div key={i} className="rounded-lg border border-line p-3">
                        {c.from && <div className="label mb-1">{c.from}</div>}
                        <p className="text-sm text-text">{c.point}</p>
                        {c.question && <p className="mt-1 font-serif text-sm text-text-3 italic">{c.question}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Reveal>
          ) : (
            <p className="mt-3 text-xs text-text-3">Select a node to see the words it rests on.</p>
          )}
        </>
      )}
    </Panel>
  );
}
