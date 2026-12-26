"use client";

/**
 * S3 Try-it experiments + when-then chip (PRD 7.5). Feature id: `try_it` (a breath-mark moment).
 *
 * One-day experiments drawn from the chapter (each with its source line). The reader turns one
 * into their own implementation intention, "When ___, then I will ___", which is stored and
 * quoted back word for word in at most one nudge a day. Check-ins have three choices.
 */

import { FlaskConical } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { nfApi, type Experiment, type Plan } from "@/lib/api-nonfiction";
import { Button, ErrorNote, cx } from "@/components/ui";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { Appear, Choice, Empty, Field, Glass, LoadState, Micro, NF, Quote, ScopeSwitch, useJump, useLoad } from "./kit";

export default function TryIt({ bookId, position, chapter, onJump }: NonfictionBlockProps) {
  const [all, setAll] = useState(false);
  const { data, setData, state, error, reload } = useLoad(() => nfApi.experiments(bookId, position, all ? null : chapter), [bookId, position, chapter, all]);
  const nudge = useLoad(() => nfApi.nudge(bookId, true), [bookId, data?.plans.length]);
  const jump = useJump(bookId, onJump);
  const [picked, setPicked] = useState<Experiment | null>(null);

  const upsert = (p: Plan) => setData((d) => d && { ...d, plans: d.plans.some((x) => x.id === p.id) ? d.plans.map((x) => (x.id === p.id ? p : x)) : [...d.plans, p] });

  return (
    <div className="space-y-4">
      <ScopeSwitch all={all} onChange={setAll} />
      <LoadState
        state={state}
        error={error}
        hasData={!!data}
        onRetry={reload}
        what="Try-it experiments"
        lines={["Finding what this chapter asks you to do…", "Shrinking it to something for one day…"]}
      />
      {nudge.data?.nudge && (
        <Glass own className="py-3">
          <Micro color={NF.own} className="mb-1">Today&apos;s nudge · your words</Micro>
          <p className="text-[13px] leading-snug text-text">{nudge.data.nudge.text}</p>
        </Glass>
      )}
      {data && (
        <>
          {!!data.plans.filter((p) => p.active).length && (
            <div className="space-y-2">
              <Micro>Your plans</Micro>
              {data.plans.filter((p) => p.active).map((p) => <PlanCard key={p.id} p={p} bookId={bookId} onChange={upsert} />)}
            </div>
          )}
          <div className="space-y-2">
            <Micro>Experiments · one day each</Micro>
            {!data.experiments.length && <Empty>No experiments in this part.</Empty>}
            {data.experiments.map((e) => (
              <Glass key={e.id} className={cx("space-y-2", picked?.id === e.id && "border-white/20")}>
                <div className="flex items-start gap-2">
                  <FlaskConical size={13} className="mt-1 shrink-0 text-text-3" />
                  <p className="font-serif text-[1rem] italic text-text">{e.title}</p>
                </div>
                <ol className="ml-5 list-decimal space-y-1 text-[13px] leading-snug text-text-2 marker:font-mono marker:text-[10px] marker:text-text-3">
                  {e.steps.map((s, i) => <li key={i}>{s}</li>)}
                </ol>
                {e.notice && <p className="text-[12px] text-text-3">By evening, notice: {e.notice}</p>}
                <Quote evidence={e.evidence} onJump={jump} />
                {picked?.id === e.id ? (
                  <WhenThen bookId={bookId} position={position} exp={e} onDone={(p) => { upsert(p); setPicked(null); nudge.reload(); }} onCancel={() => setPicked(null)} />
                ) : (
                  <Button onClick={() => setPicked(e)} className="w-full">Make it my plan</Button>
                )}
              </Glass>
            ))}
          </div>
        </>
      )}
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
    <Appear>
      <div className="space-y-2 rounded-lg border border-[#e4572e]/30 bg-[#e4572e]/[0.05] p-3">
        <Micro color={NF.own}>Your when-then</Micro>
        <div className="flex items-center gap-2">
          <span className="w-11 shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">When</span>
          <Field label="When" value={when} onChange={setWhen} placeholder="I pour my morning tea" maxLength={300} />
        </div>
        <div className="flex items-center gap-2">
          <span className="w-11 shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">I will</span>
          <Field label="Then I will" value={then} onChange={setThen} placeholder={exp.steps[0]?.toLowerCase() ?? "…"} maxLength={300} />
        </div>
        <p className="text-[11px] text-text-3">A specific moment works best: a place, a time, something you already do.</p>
        {err && <ErrorNote>{err}</ErrorNote>}
        <div className="flex gap-2">
          <Button variant="primary" onClick={save} disabled={busy || !when.trim() || !then.trim()} className="flex-1">{busy ? "Saving…" : "Keep this plan"}</Button>
          <Button variant="quiet" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </Appear>
  );
}

function PlanCard({ p, bookId, onChange }: { p: Plan; bookId: string; onChange: (p: Plan) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const todayCheck = p.checkins.find((c) => c.day === today);
  const done = p.checkins.filter((c) => c.status === "done").length;
  const [err, setErr] = useState("");
  const check = async (status: "done" | "skipped" | "tweaked") => {
    setErr("");
    try {
      onChange(await nfApi.checkin(bookId, p.id, status));
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <Glass own className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">{p.title}</span>
        <span className="font-mono text-[10px] tabular-nums text-text-3">{done} done · {p.checkins.length} days</span>
      </div>
      <p className="text-[14px] leading-snug text-text">“{p.sentence}”</p>
      <div className="flex gap-1" aria-label="Recent days">
        {p.checkins.slice(-14).map((c, i) => (
          <span key={i} title={`${c.day}: ${c.status}`} className="h-1.5 w-3 rounded-full" style={{ background: c.status === "done" ? NF.own : c.status === "tweaked" ? "#d9b56f" : "rgba(255,255,255,0.12)" }} />
        ))}
      </div>
      {todayCheck ? (
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">Today: {todayCheck.status}</p>
      ) : (
        <Choice<"done" | "skipped" | "tweaked">
          label="How did today go?"
          value={null}
          onChange={(v) => void check(v)}
          options={[
            { value: "done", label: "Did it" },
            { value: "tweaked", label: "Changed it" },
            { value: "skipped", label: "Not today" },
          ]}
        />
      )}
      {err && <ErrorNote>{err}</ErrorNote>}
    </Glass>
  );
}
