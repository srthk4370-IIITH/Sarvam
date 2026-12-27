import { useState } from "react";
import { nfApi, type Experiment, type Plan } from "@/lib/api-nonfiction";
import { errorText } from "@/lib/api";
import type { FeatureProps } from "../types";
import { Button, Card, Empty, ErrorLine, Field, Kicker, Loaded, Reveal, cx, useLoad } from "../kit";
import { Quoted, Scope } from "./bits";

type Status = Plan["checkins"][number]["status"];
const CHECK: { id: Status; label: string }[] = [
  { id: "done", label: "Did it" },
  { id: "tweaked", label: "Changed it" },
  { id: "skipped", label: "Not today" },
];

export default function TryIt({ bookId, position, chapter, onJump }: FeatureProps) {
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState("");
  const state = useLoad(() => nfApi.experiments(bookId, position, all ? null : chapter), [bookId, position, chapter, all]);
  const nudge = useLoad(() => nfApi.nudge(bookId, true), [bookId, state.data?.plans.length]);
  const upsert = (p: Plan) => state.setData((d) => d && { ...d, plans: d.plans.some((x) => x.id === p.id) ? d.plans.map((x) => (x.id === p.id ? p : x)) : [...d.plans, p] });

  return (
    <div className="space-y-4">
      <Scope id="tryit" all={all} onChange={setAll} />
      {nudge.error && <ErrorLine onRetry={nudge.reload}>{nudge.error}</ErrorLine>}
      {nudge.data?.nudge && (
        <Card tone="yours">
          <Kicker tone="accent">Today's nudge · your words</Kicker>
          <p className="mt-1 font-serif text-lg text-ivory">{nudge.data.nudge.text}</p>
        </Card>
      )}
      <Loaded state={state} label="shrinking the advice to one day…">
        {(d) => (
          <div className={cx("space-y-3", state.loading && "opacity-50")}>
            {d.plans.some((p) => p.active) && <Kicker>Your plans</Kicker>}
            {d.plans.filter((p) => p.active).map((p) => <PlanCard key={p.id} p={p} bookId={bookId} onChange={upsert} />)}
            <Kicker>Experiments · one day each</Kicker>
            {!d.experiments.length && <Empty>No experiments in this part. They come from what a chapter asks you to do.</Empty>}
            {d.experiments.map((e, i) => (
              <Card key={e.id} i={i}>
                <div className="space-y-2">
                  <p className="font-serif text-lg text-ivory">{e.title}</p>
                  <ol className="list-decimal space-y-1 pl-4 font-serif text-[15px] text-ivory-2">{e.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
                  {e.notice && <p className="font-serif text-[14px] text-ivory-3 italic">By evening, notice: {e.notice}</p>}
                  <Quoted evidence={e.evidence} onJump={onJump} />
                  {picked === e.id ? (
                    <WhenThen bookId={bookId} position={position} exp={e} onDone={(p) => { upsert(p); setPicked(""); }} onCancel={() => setPicked("")} />
                  ) : (
                    <Button onClick={() => setPicked(e.id)}>Make it my plan</Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </Loaded>
    </div>
  );
}

function WhenThen({ bookId, position, exp, onDone, onCancel }: { bookId: string; position: number; exp: Experiment; onDone: (p: Plan) => void; onCancel: () => void }) {
  const [when, setWhen] = useState("");
  const [then, setThen] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async () => {
    setBusy(true);
    setErr("");
    try {
      onDone(await nfApi.makePlan(bookId, { experiment_id: exp.id, when, then, position }));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Reveal show>
      <div className="space-y-2 rounded-xl border border-maroon-3/40 bg-maroon/10 p-3">
        <Kicker tone="accent">When</Kicker>
        <Field autoFocus value={when} onChange={(v) => setWhen(v.slice(0, 300))} placeholder="I pour my morning tea" />
        <Kicker tone="accent">Then I will</Kicker>
        <Field value={then} onChange={(v) => setThen(v.slice(0, 300))} placeholder={exp.steps[0]?.toLowerCase() ?? "…"} />
        <p className="text-[12px] text-ivory-3">A specific moment works best: a place, a time, something you already do.</p>
        {err && <ErrorLine onRetry={save}>{err}</ErrorLine>}
        <div className="flex gap-2">
          <Button tone="wax" onClick={save} disabled={busy || !when.trim() || !then.trim()}>{busy ? "Saving…" : "Keep this plan"}</Button>
          <Button tone="quiet" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </Reveal>
  );
}

function PlanCard({ p, bookId, onChange }: { p: Plan; bookId: string; onChange: (p: Plan) => void }) {
  const [err, setErr] = useState("");
  const today = p.checkins.find((c) => c.day === new Date().toISOString().slice(0, 10));
  const check = async (status: Status) => {
    setErr("");
    try {
      onChange(await nfApi.checkin(bookId, p.id, status));
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <Card tone="yours">
      <div className="space-y-2">
        <div className="flex justify-between gap-2"><Kicker>{p.title || "My plan"}</Kicker><span className="readout">{p.checkins.filter((c) => c.status === "done").length} done · {p.checkins.length} days</span></div>
        <p className="font-serif text-[16px] text-ivory italic">“{p.sentence}”</p>
        <div className="flex gap-1">
          {p.checkins.slice(-14).map((c) => <span key={c.day} title={`${c.day}: ${c.status}`} className={cx("h-2 w-2 rounded-full", c.status === "done" ? "bg-maroon-3" : c.status === "tweaked" ? "border border-maroon-3" : "bg-line-2")} />)}
        </div>
        {today ? (
          <p className="readout">Today: {CHECK.find((c) => c.id === today.status)?.label}</p>
        ) : (
          <div className="flex gap-2">{CHECK.map((c) => <Button key={c.id} onClick={() => void check(c.id)}>{c.label}</Button>)}</div>
        )}
        {err && <ErrorLine>{err}</ErrorLine>}
      </div>
    </Card>
  );
}
