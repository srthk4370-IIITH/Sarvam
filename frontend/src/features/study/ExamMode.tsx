import { motion } from "motion/react";
import { useState } from "react";
import { Count } from "@/ui/fx";
import { studyApi, type Card as StudyCard, type ExamPlan, type ExamSession } from "@/lib/api-study";
import { Button, Card, Empty, Kicker, Loaded, Reveal, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Wait, useRun } from "./_shared";

const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function ExamMode({ bookId, position }: FeatureProps) {
  const plan = useLoad<ExamPlan>(() => studyApi.exam(bookId, position), [bookId, position]);
  const [date, setDate] = useState("");
  const [tomorrow] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const act = useRun<ExamPlan>();
  const change = (fn: () => Promise<ExamPlan>) =>
    void act.run(async () => {
      const p = await fn();
      plan.reload();
      return p;
    });
  return (
    <div className="space-y-4">
      <Loaded state={plan} label="Loading your plan…">
        {(p) =>
          !p.exam || !p.sessions ? (
            <div className="space-y-3">
              <Empty>Pick your test date. Reading and reviews are planned back from it, so every chapter returns before the day.</Empty>
              <input type="date" min={tomorrow} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Test date" className="w-full rounded-xl border border-line-2 bg-transparent px-3.5 py-2.5 font-mono text-ivory [color-scheme:dark]" />
              <Button tone="wax" disabled={!date || act.busy} onClick={() => change(() => studyApi.planExam(bookId, date, position))}>Plan it</Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-baseline gap-2">
                <Count value={p.days_left ?? 0} className="font-mono text-4xl text-maroon-3" />
                <span className="readout">days to the test · {fmt(p.exam.date)}</span>
              </div>
              <Timeline sessions={p.sessions} examDate={p.exam.date} />
              <Card tone="yours">
                <Kicker>Today</Kicker>
                {p.today ? <Session s={p.today} /> : <p className="font-serif text-ivory-2">Rest day. Nothing planned.</p>}
              </Card>
              <Card i={1}>
                <Kicker>Next</Kicker>
                {p.upcoming?.length ? p.upcoming.slice(0, 2).map((s) => <Session key={s.date} s={s} dated />) : <p className="text-sm text-ivory-2">That is the plan.</p>}
              </Card>
              {!!p.missed?.length && <p className="text-sm text-ivory-3">Missed a day? Today's review picks it up. A lapse is a fresh start.</p>}
              <Due key={p.due_cards?.map((c) => c.id).join()} bookId={bookId} cards={p.due_cards ?? []} />
              <Button tone="quiet" disabled={act.busy} onClick={() => change(() => studyApi.clearExam(bookId))}>Change the date or turn exam mode off</Button>
            </div>
          )
        }
      </Loaded>
      <Wait state={act} steps={["Planning backwards from your date…"]} />
    </div>
  );
}

function Session({ s, dated }: { s: ExamSession; dated?: boolean }) {
  return (
    <div className="mt-1">
      <p className="font-serif text-[16px] text-ivory">{dated && <span className="readout mr-2">{fmt(s.date)}</span>}{s.kinds.map(cap).join(" + ")}</p>
      <p className="text-sm text-ivory-3">{s.chapter_titles.slice(0, 4).join(" · ")}{s.chapter_titles.length > 4 ? ` +${s.chapter_titles.length - 4}` : ""}</p>
    </div>
  );
}

/** Today (you, maroon) to the test on one line; taller tick = more chapters, brighter = heavier kind. */
function Timeline({ sessions, examDate }: { sessions: ExamSession[]; examDate: string }) {
  const start = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const span = Math.max(1, new Date(examDate).getTime() - start);
  const x = (d: string) => 12 + ((new Date(d).getTime() - start) / span) * 356;
  return (
    <svg viewBox="0 0 380 70" className="w-full" role="img" aria-label={`${sessions.length} sessions until ${fmt(examDate)}`}>
      <line x1={12} x2={368} y1={50} y2={50} stroke="rgba(255,248,246,0.15)" />
      {sessions.map((s, i) => (
        <motion.line
          key={s.date}
          x1={x(s.date)}
          x2={x(s.date)}
          y1={50}
          initial={{ y2: 50 }}
          animate={{ y2: 50 - (8 + Math.min(30, s.chapters.length * 4)) }}
          transition={{ ...spring, delay: i * 0.04 }}
          stroke={s.kinds.includes("mock test") ? "rgba(255,248,246,1)" : s.kinds.includes("read") ? "rgba(255,248,246,0.65)" : "rgba(255,248,246,0.35)"}
          strokeWidth={2}
        >
          <title>{`${fmt(s.date)}: ${s.kinds.join(" + ")}`}</title>
        </motion.line>
      ))}
      <circle cx={12} cy={50} r={4} fill="rgb(226,100,120)" />
      <text x={6} y={66} fontSize={9} className="fill-maroon-3 font-mono">TODAY</text>
      <text x={374} y={66} fontSize={9} textAnchor="end" className="fill-ivory-3 font-mono">TEST</text>
    </svg>
  );
}

function Due({ bookId, cards }: { bookId: string; cards: StudyCard[] }) {
  const [i, setI] = useState(0);
  const [show, setShow] = useState(false);
  const [note, setNote] = useState("");
  const rev = useRun<boolean>();
  if (!cards.length) return <Empty>No cards due today. Keep flashcards from the study pack and they return here.</Empty>;
  if (i >= cards.length) return <Empty>Today's cards are done. {note}</Empty>;
  const c = cards[i];
  const grade = (ok: boolean) =>
    void rev.run(async () => {
      const r = await studyApi.review(bookId, c.id, ok);
      setNote(`Next time in ${r.next_in_days} day${r.next_in_days === 1 ? "" : "s"}.`);
      setShow(false);
      setI((n) => n + 1);
      return true;
    });
  return (
    <Card key={c.id}>
      <div className="readout">Due today · {i + 1} / {cards.length}</div>
      <p className="my-2 font-serif text-lg text-ivory">{c.front}</p>
      <Reveal show={show}><p className="mb-2 font-serif text-[16px] text-ivory-2">{c.back}</p></Reveal>
      {show ? (
        <div className="flex gap-2">
          <Button disabled={rev.busy} onClick={() => grade(true)}>I remembered</Button>
          <Button tone="quiet" disabled={rev.busy} onClick={() => grade(false)}>Not yet</Button>
        </div>
      ) : (
        <Button tone="quiet" onClick={() => setShow(true)}>Say it to yourself, then show</Button>
      )}
      {note && <p className="readout mt-2">{note}</p>}
      <Wait state={rev} steps={["Saving…"]} />
    </Card>
  );
}
