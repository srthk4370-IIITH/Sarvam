import { motion } from "motion/react";
import { useState } from "react";
import { nfApi, type LifeEvent, type Timeline } from "@/lib/api-nonfiction";
import { Count } from "@/ui/fx";
import type { FeatureProps } from "../types";
import { Card, Choice, Empty, Kicker, Loaded, cx, spring, useLoad } from "../kit";
import { Quoted, Stat, chapterName, yearSpan } from "./bits";

export default function LifeTimeline({ bookId, position, onJump }: FeatureProps) {
  const [tab, setTab] = useState<"thread" | "people">("thread");
  const state = useLoad(() => nfApi.timeline(bookId, position), [bookId, position]);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Choice id="life-tab" value={tab} onChange={setTab} options={[{ id: "thread", label: "Life thread" }, { id: "people", label: "People" }]} />
      <Loaded state={state} label="finding the dates the book states…">
        {(t) => (tab === "thread" ? <Thread t={t} onJump={onJump} /> : <People t={t} onJump={onJump} />)}
      </Loaded>
    </div>
  );
}

function Thread({ t, onJump }: { t: Timeline; onJump: (p: number) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!t.events.length) return <Empty>Nothing dated yet. Each event you read past ties a knot here.</Empty>;
  const life = t.events.filter((e) => e.kind === "life");
  const dated = life.filter((e) => e.year);
  const now = dated.length ? dated[dated.length - 1].year : null;
  const byChapter = new Map<number, LifeEvent[]>();
  t.events.forEach((e) => byChapter.set(e.chapter, [...(byChapter.get(e.chapter) ?? []), e]));
  return (
    <div className="space-y-4">
      {/* with no event from their own life yet, "0 passed" would contradict the list below */}
      {life.length > 0 && <div className="grid grid-cols-3 gap-2">
        <Stat label="Events passed"><Count value={life.length} /></Stat>
        <Stat label="Year reached">{now ?? "—"}</Stat>
        <Stat label="Their age" yours>{t.birth_year && now ? <Count value={now - t.birth_year} /> : "—"}</Stat>
      </div>}
      {t.birth_year && now ? <Ribbon birth={t.birth_year} now={now} years={dated.map((e) => e.year as number)} /> : null}
      <ol className="ml-2 space-y-5 border-l border-line-2 pl-4">
        {[...byChapter.entries()].map(([ch, events]) => {
          const period = t.periods.find((p) => p.chapter === ch);
          return (
            <li key={ch} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-serif text-lg text-ivory">{chapterName(period?.title, ch)}</h4>
                {period?.years && <span className="readout">{yearSpan(period.years, period.approx)}</span>}
              </div>
              {events.map((e, i) => {
                const key = `${e.position}-${i}`;
                const aside = e.kind !== "life";
                return (
                  <motion.div key={key} className="relative" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: Math.min(i, 10) * 0.04 }}>
                    <span aria-hidden className={cx("absolute top-1.5 -left-[20px] h-[7px] w-[7px] rounded-full border border-ivory-2", aside ? "bg-room-2 opacity-50" : "bg-ivory-2")} />
                    <button onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key} className={cx("block text-left font-serif text-[15px] leading-snug hover:text-ivory", aside ? "text-ivory-3" : "text-ivory-2")}>
                      <span className="readout mr-2">{[e.year, e.age !== null ? `age ${e.age}` : "", e.kind === "frame" ? "looking back" : e.kind === "background" ? "background" : ""].filter(Boolean).join(" · ")}</span>
                      {e.summary}
                    </button>
                    {open === key && <div className="mt-2">{e.evidence ? <Quoted evidence={e.evidence} onJump={onJump} /> : <p className="readout">No exact line found for this one.</p>}</div>}
                  </motion.div>
                );
              })}
            </li>
          );
        })}
        <li className="relative font-serif text-[15px] text-maroon-3 italic">
          <motion.span aria-hidden className="absolute top-1.5 -left-[21px] h-[9px] w-[9px] rounded-full bg-maroon-3" animate={{ opacity: [1, 0.35, 1] }} transition={{ duration: 2.4, repeat: Infinity }} />
          You are here. The thread goes on as you read.
        </li>
      </ol>
    </div>
  );
}

/** Birth to the year reached, a tick for each dated event. */
function Ribbon({ birth, now, years }: { birth: number; now: number; years: number[] }) {
  const span = Math.max(now - birth, 1);
  const at = (y: number) => `${(Math.min(Math.max(y - birth, 0), span) / span) * 100}%`;
  return (
    <div role="img" aria-label={`Life from ${birth} to ${now}`}>
      <div className="relative mx-1 h-5">
        <motion.div className="absolute top-1/2 left-0 h-px bg-ivory-3" initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: 1 }} />
        {years.map((y, i) => <span key={i} className="absolute top-1 h-3 w-px bg-ivory-2" style={{ left: at(y) }} />)}
        <span className="absolute top-1/2 right-0 h-2.5 w-2.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-maroon-3" />
      </div>
      <div className="readout flex justify-between text-[10px]"><span>born {birth}</span><span className="text-maroon-3">{now}</span></div>
    </div>
  );
}

/** The person at the centre; everyone met so far around them, grouped by relation. Closer = in more chapters. */
function People({ t, onJump }: { t: Timeline; onJump: (p: number) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  if (!t.people.length) return <Empty>No one met yet. People appear around the centre as they enter the story.</Empty>;
  const S = 360;
  const c = S / 2;
  const groups = t.groups.filter((g) => t.people.some((p) => p.group === g));
  const sector = (Math.PI * 2) / Math.max(groups.length, 1);
  const top = Math.max(...t.people.map((p) => p.mentions), 1);
  const placed = groups.flatMap((g, gi) =>
    t.people
      .filter((p) => p.group === g)
      .sort((a, b) => b.mentions - a.mentions)
      .map((p, i, all) => {
        const angle = gi * sector - Math.PI / 2 + (sector * (i + 0.5)) / all.length;
        const ring = 60 + (1 - p.mentions / top) * 70 + (i % 2) * 14;
        return { ...p, x: c + Math.cos(angle) * ring, y: c + Math.sin(angle) * ring };
      }),
  );
  const chosen = placed.find((p) => p.name === sel);
  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${S} ${S}`} className="w-full" role="group" aria-label={`People around ${t.subject}`}>
        {[60, 100, 144].map((r) => <circle key={r} cx={c} cy={c} r={r} fill="none" stroke="currentColor" className="text-line" />)}
        {groups.map((g, i) => {
          const mid = (i + 0.5) * sector - Math.PI / 2;
          return (
            <text key={g} x={c + Math.cos(mid) * 166} y={c + Math.sin(mid) * 168 + 3} textAnchor="middle" fontSize={8} className="fill-ivory-3 font-mono uppercase">{g}</text>
          );
        })}
        {placed.map((p, i) => (
          <motion.g key={p.name} initial={{ opacity: 0 }} animate={{ opacity: sel && sel !== p.name ? 0.35 : 1 }} transition={{ delay: sel ? 0 : Math.min(i, 20) * 0.04 }} onClick={() => setSel(sel === p.name ? null : p.name)} onKeyDown={(e) => e.key === "Enter" && setSel(p.name)} tabIndex={0} role="button" aria-label={p.name} className="cursor-pointer text-ivory-2">
            <line x1={c} y1={c} x2={p.x} y2={p.y} stroke="currentColor" strokeOpacity={sel === p.name ? 0.7 : 0.12} />
            <circle cx={p.x} cy={p.y} r={12} fill="transparent" />
            <circle cx={p.x} cy={p.y} r={Math.min(2.5 + p.mentions, 6)} fill="currentColor" />
            {(p.mentions > 1 || sel === p.name || placed.length < 14) && (
              <text x={p.x} y={p.y - 9} textAnchor="middle" fontSize={9} className="fill-ivory-2 font-serif">{p.name.length > 18 ? `${p.name.slice(0, 17)}…` : p.name}</text>
            )}
          </motion.g>
        ))}
        <circle cx={c} cy={c} r={24} fill="currentColor" className="text-room-2" />
        <circle cx={c} cy={c} r={24} fill="none" stroke="currentColor" className="text-line-2" />
        <text x={c} y={c + 4} textAnchor="middle" fontSize={11} className="fill-ivory font-serif italic">{t.subject.split(" ").slice(-1)[0]}</text>
      </svg>
      {chosen ? (
        <Card key={chosen.name}>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2"><span className="font-serif text-lg text-ivory">{chosen.name}</span><span className="readout">{chosen.group}</span></div>
            <p className="font-serif text-[15px] text-ivory-2">{chosen.relation}</p>
            <Kicker>{`first met ch ${chosen.first_chapter} · in ${chosen.mentions} ${chosen.mentions === 1 ? "chapter" : "chapters"}`}</Kicker>
            <Quoted evidence={chosen.evidence} onJump={onJump} />
          </div>
        </Card>
      ) : (
        <p className="readout text-center">{t.people.length} people so far · tap a dot · closer = more present</p>
      )}
    </div>
  );
}
