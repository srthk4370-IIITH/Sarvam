"use client";

/**
 * A5 Exam mode: pick a test date; sessions are planned back from it (new reading early, spaced reviews at
 * 30/14/7/3/1 days before, a mock test the day before). Kept flashcards come back on a schedule compressed
 * to fit before the test. Drawn as a hairline timeline: today (vermilion, "you are here") to the test.
 */

import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { studyApi, type Card, type ExamPlan, type ExamSession } from "@/lib/api-study";
import { Button } from "@/components/ui";
import { ACCENT, Failure, Panel, Thinking, useAsync, type StudyProps } from "./kit";

const KIND_COLOR: Record<string, string> = { read: "#9fb3ff", review: "rgba(236,235,232,0.6)", "mock test": "#ffd166" };

export function ExamMode({ bookId, position }: StudyProps) {
  const plan = useAsync<ExamPlan>();
  const [date, setDate] = useState("");
  const load = plan.run;
  useEffect(() => {
    void load(() => studyApi.exam(bookId, position));
  }, [bookId, position, load]);

  const p = plan.data;
  const [tomorrow] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  return (
    <Panel
      kicker="Exam mode · spacing planned back from your test"
      title={p?.exam ? undefined : "Got a test coming?"}
      aside={
        p?.exam ? (
          <div className="text-right">
            <div className="readout text-2xl text-text">{p.days_left}</div>
            <div className="label">days to test</div>
          </div>
        ) : null
      }
    >
      {plan.busy && !p && <Thinking label="Loading your plan" />}
      <Failure error={plan.error} onRetry={plan.retry} />
      {p && !p.exam && (
        <div>
          <p className="mb-3 text-sm text-text-2">
            Pick the date. We plan the reading and the reviews backwards from it, so every chapter comes back a few times before the test.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="date"
              min={tomorrow}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Test date"
              className="rounded-lg border border-line-2 bg-black/20 px-3 py-1.5 font-mono text-sm text-text [color-scheme:dark] focus:border-[#e4572e]/60 focus:outline-none"
            />
            <Button variant="primary" disabled={!date || plan.busy} onClick={() => void plan.run(() => studyApi.planExam(bookId, date, position))}>
              Plan it
            </Button>
          </div>
        </div>
      )}
      {p?.exam && p.sessions && (
        <>
          <Timeline sessions={p.sessions} examDate={p.exam.date} />
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#e4572e]/35 p-4">
              <div className="label mb-1 text-[#e4572e]">Today</div>
              {p.today ? <SessionText s={p.today} /> : <p className="text-sm text-text-3">Rest day. Nothing planned.</p>}
            </div>
            <div className="rounded-xl border border-line p-4">
              <div className="label mb-1">Next</div>
              {p.upcoming?.length ? (
                p.upcoming.slice(0, 2).map((s) => <SessionText key={s.date} s={s} dated />)
              ) : (
                <p className="text-sm text-text-3">That&apos;s the plan.</p>
              )}
            </div>
          </div>
          {p.missed && p.missed.length > 0 && (
            <p className="mt-3 text-xs text-text-3">Missed a day? Today&apos;s review picks it up. A lapse is a fresh start.</p>
          )}
          <DueCards bookId={bookId} cards={p.due_cards ?? []} onReviewed={() => void load(() => studyApi.exam(bookId, position))} />
          <button
            onClick={() => void plan.run(() => studyApi.clearExam(bookId))}
            className="mt-4 text-xs text-text-3 underline-offset-4 hover:text-text hover:underline"
          >
            Change the date or turn exam mode off
          </button>
        </>
      )}
    </Panel>
  );
}

function SessionText({ s, dated }: { s: ExamSession; dated?: boolean }) {
  return (
    <div className="mb-2">
      <p className="text-sm text-text">
        {dated && <span className="readout mr-2 text-text-3">{fmt(s.date)}</span>}
        {s.kinds.map(cap).join(" + ")}
      </p>
      <p className="mt-0.5 text-xs text-text-3">
        {s.chapter_titles.slice(0, 4).join(" · ")}
        {s.chapter_titles.length > 4 ? ` +${s.chapter_titles.length - 4}` : ""}
      </p>
    </div>
  );
}

/** Today → test on one hairline; each session a tick, height by load, colour by kind (data colours). */
function Timeline({ sessions, examDate }: { sessions: ExamSession[]; examDate: string }) {
  const start = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const end = new Date(examDate).getTime();
  const span = Math.max(1, end - start);
  const W = 640;
  const x = (d: string) => 20 + ((new Date(d).getTime() - start) / span) * (W - 40);
  const mono = "var(--font-mono-face), ui-monospace, monospace";
  return (
    <svg viewBox={`0 0 ${W} 92`} className="w-full" role="img" aria-label={`Study plan: ${sessions.length} sessions until ${fmt(examDate)}`}>
      <g fontSize={9} fontFamily={mono} fill="#6a6970" letterSpacing="0.12em">
        {Object.entries(KIND_COLOR).map(([k, c], i) => (
          <g key={k} transform={`translate(${W - 230 + i * 70}, 10)`}>
            <line x1={0} x2={0} y1={-4} y2={4} stroke={c} />
            <text x={6} y={3}>{k.toUpperCase()}</text>
          </g>
        ))}
      </g>
      <line x1={20} x2={W - 20} y1={60} y2={60} stroke="rgba(255,255,255,0.13)" />
      {sessions.map((s) => {
        const h = 8 + Math.min(30, s.chapters.length * 4);
        const kind = s.kinds.includes("mock test") ? "mock test" : s.kinds.includes("read") ? "read" : "review";
        return (
          <g key={s.date}>
            <title>{`${fmt(s.date)}: ${s.kinds.join(" + ")} (${s.chapters.length} chapters)`}</title>
            <line x1={x(s.date)} x2={x(s.date)} y1={60} y2={60 - h} stroke={KIND_COLOR[kind]} strokeWidth={kind === "mock test" ? 1.5 : 1} />
          </g>
        );
      })}
      <circle cx={20} cy={60} r={3.5} fill={ACCENT} />
      <circle cx={20} cy={60} r={8} fill="none" stroke={ACCENT} strokeOpacity={0.35} />
      <text x={20} y={82} fill={ACCENT} fontSize={9} fontFamily={mono} letterSpacing="0.14em">TODAY</text>
      <line x1={W - 20} x2={W - 20} y1={48} y2={68} stroke="#ecebe8" />
      <text x={W - 20} y={82} fill="#a4a3a8" fontSize={9} textAnchor="end" fontFamily={mono} letterSpacing="0.14em">
        TEST · {fmt(examDate).toUpperCase()}
      </text>
    </svg>
  );
}

function DueCards({ bookId, cards, onReviewed }: { bookId: string; cards: Card[]; onReviewed: () => void }) {
  const [i, setI] = useState(0);
  const [show, setShow] = useState(false);
  const [note, setNote] = useState("");
  if (!cards.length)
    return <p className="mt-4 text-xs text-text-3">No cards due today. Keep flashcards from the study pack and they&apos;ll come back here.</p>;
  if (i >= cards.length) return <p className="mt-4 font-serif text-text italic">Today&apos;s cards done. {note}</p>;
  const c = cards[i];
  async function grade(ok: boolean) {
    const r = await studyApi.review(bookId, c.id, ok).catch(() => null);
    if (r) setNote(`Next time in ${r.next_in_days} day${r.next_in_days === 1 ? "" : "s"}.`);
    setShow(false);
    setI((n) => n + 1);
    if (i + 1 >= cards.length) onReviewed();
  }
  return (
    <div className="mt-5 rounded-xl border border-line p-4">
      <div className="label mb-2">
        Due today · <span className="readout">{i + 1} / {cards.length}</span>
      </div>
      <p className="font-serif text-lg text-text">{c.front}</p>
      {show ? (
        <div>
          <p className="mt-2 font-serif text-text-2">{c.back}</p>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => void grade(true)}>
              <Check size={14} /> I remembered
            </Button>
            <Button variant="quiet" onClick={() => void grade(false)}>
              <X size={14} /> Not yet
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="quiet" className="mt-2" onClick={() => setShow(true)}>
          Say it to yourself, then show
        </Button>
      )}
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function fmt(d: string) {
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
