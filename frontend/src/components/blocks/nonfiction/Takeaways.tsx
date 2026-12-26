"use client";

/**
 * S1 Takeaways, checklist, worked examples with your numbers, reflection questions (PRD 7.5).
 * Feature id: `takeaways`.
 *
 * Each takeaway carries the book's own line. Checklist ticks and reflection answers are the
 * reader's (vermilion). Worked examples appear only when the chapter itself has numbers; the
 * reader types their own and the server computes the result (safe arithmetic, no model math).
 * Defaults to this chapter (cheap, and right for mixed books); "All so far" shows every chapter read.
 */

import { Check } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { nfApi, type ChapterNotes, type Computed, type WorkedExample } from "@/lib/api-nonfiction";
import { Button, ErrorNote, cx } from "@/components/ui";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { Appear, BookBadge, CountUp, Empty, Field, Glass, LoadState, Micro, NF, Quote, ScopeSwitch, useJump, useLoad } from "./kit";

export default function Takeaways({ bookId, position, chapter, onJump }: NonfictionBlockProps) {
  const [all, setAll] = useState(false);
  const { data, setData, state, error, reload } = useLoad(
    () => nfApi.takeaways(bookId, position, all ? null : chapter),
    [bookId, position, chapter, all],
  );
  const jump = useJump(bookId, onJump);
  const done = data?.chapters.reduce((n, c) => n + c.checklist.filter((i) => i.done).length, 0) ?? 0;
  const items = data?.chapters.reduce((n, c) => n + c.checklist.length, 0) ?? 0;

  const tick = async (id: string, value: boolean) => {
    setData((d) => d && { chapters: d.chapters.map((c) => ({ ...c, checklist: c.checklist.map((i) => (i.id === id ? { ...i, done: value } : i)) })) });
    try {
      await nfApi.tick(bookId, id, value);
    } catch {
      setData((d) => d && { chapters: d.chapters.map((c) => ({ ...c, checklist: c.checklist.map((i) => (i.id === id ? { ...i, done: !value } : i)) })) });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <ScopeSwitch all={all} onChange={setAll} />
        {items > 0 && (
          <span className="font-mono text-[10px] text-text-3">
            <CountUp value={done} color={NF.own} /> / {items} done
          </span>
        )}
      </div>
      <LoadState
        state={state}
        error={error}
        hasData={!!data}
        onRetry={reload}
        what="Takeaways"
        lines={["Reading the chapter for its main ideas…", "Pairing each idea with the author's own line…", "Writing questions about your life…"]}
      />
      {data && !data.chapters.length && <Empty>Nothing here yet. Keep reading.</Empty>}
      {data?.chapters.map((c) => <ChapterBlock key={c.chapter} c={c} bookId={bookId} position={position} onJump={jump} onTick={tick} />)}
    </div>
  );
}

function ChapterBlock({ c, bookId, position, onJump, onTick }: { c: ChapterNotes; bookId: string; position: number; onJump: (p: number) => void; onTick: (id: string, v: boolean) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="space-y-3">
      <Micro>{c.title.replace(/^Chapter\s+[IVXLC\d]+\.\s*/i, "")}</Micro>

      {!!c.takeaways.length && (
        <Glass className="space-y-1">
          <div className="mb-1 flex items-center justify-between">
            <Micro>Takeaways</Micro>
            <BookBadge />
          </div>
          {c.takeaways.map((t, i) => (
            <div key={t.id}>
              <button onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id} className="flex w-full gap-3 py-1.5 text-left">
                <span className="font-mono text-[10px] tabular-nums text-text-3">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-[13.5px] leading-snug text-text">{t.text}</span>
              </button>
              {open === t.id && <Quote evidence={t.evidence} onJump={onJump} className="mb-2 ml-7" />}
            </div>
          ))}
        </Glass>
      )}

      {!!c.checklist.length && (
        <Glass className="space-y-1">
          <Micro className="mb-1">Checklist · this week</Micro>
          {c.checklist.map((i) => (
            <button key={i.id} onClick={() => onTick(i.id, !i.done)} aria-pressed={i.done} className="flex w-full items-start gap-3 py-1.5 text-left">
              <span className={cx("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border transition", i.done ? "border-[#e4572e] bg-[#e4572e]" : "border-white/25")}>
                {i.done && <Check size={10} className="text-black" />}
              </span>
              <span className={cx("text-[13px] leading-snug transition", i.done ? "text-text-3 line-through decoration-white/20" : "text-text-2")}>{i.item}</span>
            </button>
          ))}
        </Glass>
      )}

      {c.worked_examples.map((w) => <Worked key={w.id} w={w} bookId={bookId} position={position} onJump={onJump} />)}

      {!!c.reflection.length && (
        <Glass className="space-y-3">
          <Micro>Reflection · in your words</Micro>
          {c.reflection.map((r) => <Reflection key={r.question} chapter={c.chapter} q={r.question} a={r.answer} bookId={bookId} />)}
        </Glass>
      )}
    </section>
  );
}

function Worked({ w, bookId, position, onJump }: { w: WorkedExample; bookId: string; position: number; onJump: (p: number) => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(w.inputs.map((i) => [i.key, String(i.default)])));
  const [out, setOut] = useState<Computed | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const nums = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v)]));
      if (Object.values(nums).some((n) => !Number.isFinite(n))) throw new Error("Use numbers only.");
      setOut(await nfApi.compute(bookId, w.id, nums, position));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Glass className="space-y-3">
      <div className="flex items-center justify-between">
        <Micro>Worked example · your numbers</Micro>
      </div>
      <div>
        <p className="font-serif text-[1rem] italic text-text">{w.title}</p>
        {w.setup && <p className="mt-0.5 text-[13px] text-text-2">{w.setup}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {w.inputs.map((i) => (
          <label key={i.key} className="block">
            <span className="label">{i.label}</span>
            <div className="mt-1 flex items-center gap-1 rounded-lg border border-white/[0.08] bg-black/30 px-2 focus-within:border-[#e4572e]/50">
              <input inputMode="decimal" value={vals[i.key]} onChange={(e) => setVals((v) => ({ ...v, [i.key]: e.target.value }))}
                className="w-full bg-transparent py-1.5 font-mono text-sm tabular-nums text-text outline-none" aria-label={i.label} />
              <span className="font-mono text-[9.5px] text-text-3">{i.unit}</span>
            </div>
          </label>
        ))}
      </div>
      <Button onClick={run} disabled={busy} className="w-full">{busy ? "Working it out…" : "Work it out"}</Button>
      {err && <ErrorNote>{err}</ErrorNote>}
      {out && (
        <Appear k={out.result_text}>
          <div className="rounded-lg border border-[#e4572e]/30 bg-[#e4572e]/[0.06] px-3 py-2">
            <Micro color={NF.own}>{w.result_label}</Micro>
            <p className="font-mono text-xl tabular-nums text-text">{out.result_text}</p>
            <p className="mt-1 text-[13px] text-text-2">{out.sentence}</p>
          </div>
        </Appear>
      )}
      <Quote evidence={w.evidence} onJump={onJump} />
    </Glass>
  );
}

function Reflection({ chapter, q, a, bookId }: { chapter: number; q: string; a: string; bookId: string }) {
  const [text, setText] = useState(a);
  const [saved, setSaved] = useState(a);
  const [err, setErr] = useState("");
  const save = async () => {
    if (text === saved) return;
    try {
      await nfApi.reflect(bookId, chapter, q, text);
      setSaved(text);
      setErr("");
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <div className="space-y-1.5">
      <p className="text-[13px] leading-snug text-text">{q}</p>
      <Field label={q} rows={2} value={text} onChange={setText} onBlur={() => void save()} maxLength={2000} placeholder="A line or two, just for you" />
      <div className="h-3 font-mono text-[9.5px] text-text-3">{err ? <span className="text-[#f1c9c2]">{err}</span> : text && text === saved ? "saved" : ""}</div>
    </div>
  );
}
