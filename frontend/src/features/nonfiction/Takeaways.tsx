import { useState } from "react";
import { nfApi, type ChapterNotes, type Computed, type WorkedExample } from "@/lib/api-nonfiction";
import { errorText } from "@/lib/api";
import { Count } from "@/ui/fx";
import type { FeatureProps } from "../types";
import { Block, Button, Card, Empty, ErrorLine, Field, Kicker, Loaded, Reveal, cx, useLoad } from "../kit";
import { Mark, Quoted, Scope, chapterName } from "./bits";

export default function Takeaways({ bookId, position, chapter, onJump }: FeatureProps) {
  const [all, setAll] = useState(false);
  const [err, setErr] = useState("");
  const state = useLoad(() => nfApi.takeaways(bookId, position, all ? null : chapter), [bookId, position, chapter, all]);
  const items = state.data?.chapters.flatMap((c) => c.checklist) ?? [];

  const mark = (id: string, done: boolean) => state.setData((d) => d && { chapters: d.chapters.map((c) => ({ ...c, checklist: c.checklist.map((i) => (i.id === id ? { ...i, done } : i)) })) });
  const tick = async (id: string, done: boolean) => {
    setErr("");
    mark(id, done);
    try {
      await nfApi.tick(bookId, id, done);
    } catch (e) {
      mark(id, !done);
      setErr(errorText(e));
    }
  };

  return (
    <div className="space-y-4">
      <Scope id="takeaways" all={all} onChange={setAll} />
      {items.length > 0 && <p className="readout"><Count value={items.filter((i) => i.done).length} className="text-maroon-3" /> / {items.length} done</p>}
      {err && <ErrorLine>{err}</ErrorLine>}
      <Loaded state={state} label="pairing each idea with the author's line…">
        {(d) =>
          d.chapters.length ? (
            <div className={cx("space-y-6", state.loading && "opacity-50")}>{d.chapters.map((c) => <Chapter key={c.chapter} c={c} bookId={bookId} position={position} onJump={onJump} onTick={tick} />)}</div>
          ) : (
            <Empty>Nothing here yet. The main ideas gather as you finish pages.</Empty>
          )
        }
      </Loaded>
    </div>
  );
}

function Chapter({ c, bookId, position, onJump, onTick }: { c: ChapterNotes; bookId: string; position: number; onJump: (p: number) => void; onTick: (id: string, done: boolean) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Block title={chapterName(c.title, c.chapter)}>
      {c.takeaways.map((t, i) => (
        <Card key={t.id} i={i}>
          <button onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id} className="flex w-full gap-3 text-left">
            <span className="readout pt-1">{String(i + 1).padStart(2, "0")}</span>
            <span className="font-serif text-[16px] text-ivory">{t.text}</span>
          </button>
          {open === t.id && <div className="mt-2"><Quoted evidence={t.evidence} onJump={onJump} /></div>}
        </Card>
      ))}
      {c.checklist.length > 0 && <Kicker>Checklist · this week</Kicker>}
      {c.checklist.map((i) => (
        <button key={i.id} onClick={() => onTick(i.id, !i.done)} aria-pressed={i.done} className="flex w-full gap-3 text-left">
          <Mark on={i.done} />
          <span className={cx("font-serif text-[15px]", i.done ? "text-ivory-3 line-through" : "text-ivory-2")}>{i.item}</span>
        </button>
      ))}
      {c.worked_examples.map((w) => <Worked key={w.id} w={w} bookId={bookId} position={position} onJump={onJump} />)}
      {c.reflection.length > 0 && <Kicker>Reflection · in your words</Kicker>}
      {c.reflection.map((r) => <Reflection key={r.question} chapter={c.chapter} q={r.question} a={r.answer} bookId={bookId} />)}
    </Block>
  );
}

function Worked({ w, bookId, position, onJump }: { w: WorkedExample; bookId: string; position: number; onJump: (p: number) => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(w.inputs.map((i) => [i.key, String(i.default)])));
  const [out, setOut] = useState<Computed | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setErr("");
    const nums = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v)]));
    if (Object.values(nums).some((n) => !Number.isFinite(n))) return setErr("Use numbers only.");
    setBusy(true);
    try {
      setOut(await nfApi.compute(bookId, w.id, nums, position));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="space-y-3">
        <Kicker>Worked example · your numbers</Kicker>
        <p className="font-serif text-lg text-ivory">{w.title}</p>
        {w.setup && <p className="font-serif text-[15px] text-ivory-2">{w.setup}</p>}
        {w.inputs.map((i) => (
          <label key={i.key} className="flex items-center gap-2">
            <span className="flex-1 text-[13px] text-ivory-2">{i.label}</span>
            <input inputMode="decimal" value={vals[i.key]} onChange={(e) => setVals({ ...vals, [i.key]: e.target.value })} className="w-24 rounded-lg border border-line-2 bg-transparent px-2 py-1 text-right font-mono text-sm text-maroon-3 focus:border-maroon-3/60 focus:outline-none" />
            <span className="readout w-12">{i.unit}</span>
          </label>
        ))}
        <Button onClick={run} disabled={busy}>{busy ? "Working it out…" : "Work it out"}</Button>
        {err && <ErrorLine>{err}</ErrorLine>}
        {out && (
          <Reveal key={out.result_text} show>
            <div className="rounded-lg border border-maroon-3/40 bg-maroon/10 p-3">
              <Kicker tone="accent">{w.result_label}</Kicker>
              <p className="mt-1 font-serif text-3xl text-ivory">{out.result_text}</p>
              <p className="font-serif text-[14px] text-ivory-2">{out.sentence}</p>
            </div>
          </Reveal>
        )}
        <Quoted evidence={w.evidence} onJump={onJump} />
      </div>
    </Card>
  );
}

function Reflection({ chapter, q, a, bookId }: { chapter: number; q: string; a: string; bookId: string }) {
  const [text, setText] = useState(a);
  const [saved, setSaved] = useState(a);
  const [err, setErr] = useState("");
  const save = async () => {
    if (text === saved) return;
    setErr("");
    try {
      await nfApi.reflect(bookId, chapter, q, text);
      setSaved(text);
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <div className="space-y-1" onBlur={() => void save()}>
      <p className="font-serif text-[16px] text-ivory">{q}</p>
      <Field multiline value={text} onChange={(v) => setText(v.slice(0, 2000))} placeholder="A line or two, just for you" />
      {err ? <ErrorLine onRetry={save}>{err}</ErrorLine> : <p className="readout h-4">{text && text === saved ? "saved" : ""}</p>}
    </div>
  );
}
