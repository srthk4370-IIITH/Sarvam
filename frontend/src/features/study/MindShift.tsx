import { motion } from "motion/react";
import { useState } from "react";
import { Count } from "@/ui/fx";
import { studyApi, type MindShiftLine } from "@/lib/api-study";
import { Button, Field, Kicker, Loaded, Slider, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Wait, useRun } from "./_shared";

export default function MindShift({ bookId, position, chapter, language }: FeatureProps) {
  const statement = useLoad(() => studyApi.mindshiftStatement(bookId, chapter, position, language), [bookId, chapter, position, language]);
  const line = useLoad(() => studyApi.mindshift(bookId), [bookId]);
  const [value, setValue] = useState(5);
  const [note, setNote] = useState("");
  const save = useRun<unknown>();
  const here = line.data?.points.find((p) => p.chapter === chapter);
  const phase = here?.before == null ? "before" : here.after == null ? "after" : "done";

  async function mark() {
    if (phase === "done") return;
    await save.run(async () => {
      await studyApi.rateMindshift(bookId, chapter, phase, value, note.trim() || undefined);
      setNote("");
      line.reload();
      return true;
    });
  }

  return (
    <div className="space-y-4">
      <Kicker>{phase === "before" ? "Before you read on" : phase === "after" ? "Now that you've read it" : "Your view, marked"}</Kicker>
      <Loaded state={statement} label="Reading the opening for what the author will argue…">
        {(s) => <blockquote className="font-serif text-xl leading-snug text-ivory">{s.statement}</blockquote>}
      </Loaded>
      <Loaded state={line} label="Finding your line…">
        {(d) => (
          <div className="space-y-4">
            {statement.data && phase !== "done" && (
              <div className="space-y-3 rounded-xl border border-maroon-3/40 bg-maroon/10 p-4">
                <Slider value={value} onChange={setValue} label="you agree" />
                <div className="readout flex justify-between"><span>Disagree</span><span>Agree</span></div>
                {phase === "after" && here?.before != null && (
                  <p className="text-sm text-ivory-2">Before this part you said {here.before}. {value === here.before ? "Unmoved, so far." : `A shift of ${value > here.before ? "+" : ""}${value - here.before}.`}</p>
                )}
                {phase === "after" && <Field multiline value={note} onChange={setNote} placeholder="What moved you, or what didn't? (optional)" />}
                <Button tone="wax" disabled={save.busy} onClick={() => void mark()}>{phase === "before" ? "Mark my starting view" : "Mark where I am now"}</Button>
                <Wait state={save} steps={["Marking…"]} />
              </div>
            )}
            {d.points.length > 0 && <Chart data={d} current={chapter} />}
          </div>
        )}
      </Loaded>
    </div>
  );
}

/** The reader's view over the book: hollow rings before, maroon line after. */
function Chart({ data, current }: { data: MindShiftLine; current: number }) {
  const pts = data.points;
  const W = 380;
  const H = 170;
  const x = (i: number) => (pts.length === 1 ? W / 2 : 30 + (i * (W - 50)) / (pts.length - 1));
  const y = (v: number) => 12 + ((10 - v) * (H - 40)) / 10;
  const after = pts.map((p, i) => ({ i, v: p.after })).filter((p): p is { i: number; v: number } => p.v != null);
  return (
    <div>
      <div className="flex items-end justify-between">
        <Kicker>Your agreement across the book</Kicker>
        <span className="font-mono text-xl text-maroon-3">
          {data.total_shift > 0 ? "+" : ""}
          <Count value={data.total_shift} /> <span className="readout">net shift</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`Net shift ${data.total_shift}`}>
        {[0, 5, 10].map((v) => (
          <g key={v}>
            <line x1={24} x2={W - 10} y1={y(v)} y2={y(v)} stroke="rgba(255,248,246,0.08)" />
            <text x={16} y={y(v) + 3} fontSize={9} textAnchor="end" className="fill-ivory-3 font-mono">{v}</text>
          </g>
        ))}
        {after.length > 1 && (
          <motion.path d={after.map((p, k) => `${k ? "L" : "M"} ${x(p.i)} ${y(p.v)}`).join(" ")} fill="none" stroke="rgb(226,100,120)" strokeWidth={1.5} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1 }} />
        )}
        {pts.map((p, i) => (
          <g key={p.chapter}>
            {p.before != null && p.after != null && <line x1={x(i)} x2={x(i)} y1={y(p.before)} y2={y(p.after)} stroke="rgba(255,248,246,0.3)" />}
            {p.before != null && <circle cx={x(i)} cy={y(p.before)} r={3.5} fill="none" stroke="rgba(255,248,246,0.6)"><title>{`Before: ${p.before}`}</title></circle>}
            {p.after != null && <circle cx={x(i)} cy={y(p.after)} r={3.5} fill="rgb(226,100,120)"><title>{`${p.title}: after ${p.after}`}</title></circle>}
            <text x={x(i)} y={H - 6} fontSize={9} textAnchor="middle" className={p.chapter === current ? "fill-maroon-3 font-mono" : "fill-ivory-3 font-mono"}>{i + 1}</text>
          </g>
        ))}
      </svg>
      {data.moved_most && data.moved_most.shift !== 0 && (
        <p className="text-sm text-ivory-2">
          <span className="font-serif italic">{data.moved_most.title}</span> moved you most{data.moved_most.note ? `: “${data.moved_most.note}”` : "."}
        </p>
      )}
    </div>
  );
}
