"use client";

/**
 * I2 Mind-shift meter: before a part, the reader rates their agreement (0-10) with a statement the author is
 * about to argue; after it, they rate again. The line over the book is THEIR view (vermilion), with the
 * "before" marks as hollow ticks, so each chapter's shift is visible. Self-reference: the book changes you, measurably.
 */

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { studyApi, type MindShiftLine as Line } from "@/lib/api-study";
import { Button } from "@/components/ui";
import { ACCENT, Dial, Failure, Panel, TextBox, Thinking, useAsync, type StudyProps } from "./kit";

const MONO = "var(--font-mono-face), ui-monospace, monospace";

/** Counts up to a number (live readout). */
function useCount(target: number, ms = 900) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const val = a + (target - a) * (1 - Math.pow(1 - k, 3));
      setV(val);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function MindShift({
  bookId,
  position,
  chapter,
  language = "en-IN",
  phase: forced,
}: StudyProps & { phase?: "before" | "after" }) {
  const statement = useAsync<{ chapter: number; statement: string }>();
  const line = useAsync<Line>();
  const [value, setValue] = useState(5);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const loadS = statement.run;
  const loadL = line.run;

  useEffect(() => {
    void loadS(() => studyApi.mindshiftStatement(bookId, chapter, position, language));
    void loadL(() => studyApi.mindshift(bookId));
  }, [bookId, chapter, position, language, loadS, loadL]);

  const here = line.data?.points.find((p) => p.chapter === chapter);
  const phase: "before" | "after" | "done" = forced ?? (here?.before == null ? "before" : here?.after == null ? "after" : "done");

  async function save() {
    if (phase === "done") return;
    setSaving(true);
    setErr(null);
    try {
      await studyApi.rateMindshift(bookId, chapter, phase, value, note.trim() || undefined);
      setNote("");
      await loadL(() => studyApi.mindshift(bookId));
    } catch (e) {
      setErr(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel kicker="Mind-shift meter · your view, part by part" title={phase === "before" ? "Before you read" : phase === "after" ? "Now that you've read it" : "Your view moved"}>
      {statement.busy && <Thinking label="Reading the opening for what the author will argue" />}
      <Failure error={statement.error} onRetry={statement.retry} />
      {statement.data && (
        <blockquote className="mb-4 font-serif text-xl leading-snug text-text">“{statement.data.statement}”</blockquote>
      )}
      {statement.data && phase !== "done" && (
        <div>
          <Dial value={value} onChange={setValue} label="How much do you agree, 0 to 10" />
          {phase === "after" && here?.before != null && (
            <p className="readout mt-2 text-text-3">
              Before this part you said {here.before}. {value !== here.before ? `That's a shift of ${value - here.before > 0 ? "+" : ""}${value - here.before}.` : "Unmoved, so far."}
            </p>
          )}
          {phase === "after" && (
            <div className="mt-3">
              <TextBox label="What moved you (optional)" value={note} onChange={setNote} rows={2} placeholder="What moved you, or what didn't? (optional)" />
            </div>
          )}
          <Button variant="primary" className="mt-3" disabled={saving} onClick={save}>
            {phase === "before" ? "Mark my starting view" : "Mark where I am now"}
          </Button>
          <Failure error={err} />
        </div>
      )}
      {line.data && line.data.points.length > 0 && <ShiftChart data={line.data} current={chapter} />}
    </Panel>
  );
}

/** The reader's view over the book: hairline axes, mono ticks, vermilion line of "after" values. */
export function ShiftChart({ data, current }: { data: Line; current?: number }) {
  const reduce = useReducedMotion();
  const pts = data.points;
  const W = 640;
  const H = 210;
  const L = 34;
  const R = 18;
  const T = 26;
  const B = 34;
  const n = pts.length;
  const x = (i: number) => (n === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + ((10 - v) * (H - T - B)) / 10;
  const after = pts.map((p, i) => ({ i, v: p.after })).filter((p): p is { i: number; v: number } => p.v != null);
  const path = after.map((p, k) => `${k ? "L" : "M"} ${x(p.i)} ${y(p.v)}`).join(" ");
  const total = useCount(data.total_shift);

  return (
    <div className="mt-6">
      <div className="mb-2 flex items-end justify-between">
        <span className="label">Your agreement across the book</span>
        <span className="text-right">
          <span className="readout text-xl text-[#e4572e]">
            {total >= 0 ? "+" : ""}
            {total.toFixed(1)}
          </span>
          <span className="label ml-2">net shift</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Agreement before and after each part; net shift ${data.total_shift}`}>
        {[0, 5, 10].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.07)" strokeDasharray={v === 5 ? "2 4" : undefined} />
            <text x={L - 8} y={y(v) + 3} fontSize={9} fontFamily={MONO} fill="#6a6970" textAnchor="end">{v}</text>
          </g>
        ))}
        <text x={L} y={12} fontSize={8.5} fontFamily={MONO} fill="#6a6970" letterSpacing="0.16em">AGREE</text>
        {pts.map((p, i) => (
          <g key={p.chapter}>
            <line x1={x(i)} x2={x(i)} y1={T} y2={H - B} stroke={p.chapter === current ? "rgba(228,87,46,0.25)" : "rgba(255,255,255,0.035)"} />
            <text x={x(i)} y={H - B + 16} fontSize={8.5} fontFamily={MONO} fill={p.chapter === current ? ACCENT : "#6a6970"} textAnchor="middle" letterSpacing="0.08em">
              {short(p.title)}
            </text>
            {p.before != null && p.after != null && p.before !== p.after && (
              <line x1={x(i)} x2={x(i)} y1={y(p.before)} y2={y(p.after)} stroke="rgba(236,235,232,0.35)" strokeWidth={1} />
            )}
            {p.before != null && <circle cx={x(i)} cy={y(p.before)} r={3.2} fill="#050506" stroke="#a4a3a8" strokeWidth={1}><title>{`Before: ${p.before}`}</title></circle>}
          </g>
        ))}
        {after.length > 1 && (
          <motion.path
            d={path}
            fill="none"
            stroke={ACCENT}
            strokeWidth={1.5}
            initial={reduce ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1 }}
            style={{ filter: "drop-shadow(0 0 6px rgba(228,87,46,0.55))" }}
          />
        )}
        {after.map((p) => (
          <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={3.5} fill={ACCENT}>
            <title>{`${pts[p.i].title}: after ${p.v}${pts[p.i].shift != null ? ` (shift ${pts[p.i].shift! > 0 ? "+" : ""}${pts[p.i].shift})` : ""}`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-1 flex gap-4">
        <span className="label flex items-center gap-1.5"><span className="h-2 w-2 rounded-full border border-text-2" /> before</span>
        <span className="label flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#e4572e]" /> after (you)</span>
      </div>
      {data.moved_most && data.moved_most.shift !== 0 && (
        <p className="mt-3 text-sm text-text-2">
          <span className="font-serif italic">{data.moved_most.title}</span> moved you most
          {data.moved_most.note ? <>: <span className="text-text">“{data.moved_most.note}”</span></> : "."}
        </p>
      )}
    </div>
  );
}

function short(t: string) {
  const m = t.match(/(book|part|chapter|section|act|scene)\s+([0-9ivxlcdm]+)/i);
  return (m ? `${m[1].slice(0, 2)} ${m[2]}` : t.slice(0, 8)).toUpperCase();
}
