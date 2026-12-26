"use client";

/**
 * A1 Study pack: formula sheet, concepts, flashcards, practice tasks and a quiz for one chapter,
 * built only from what the reader has read. The reader chooses which cards to keep for Today.
 */

import { motion } from "motion/react";
import { Check, Lightbulb, Plus, RotateCw, Sigma } from "lucide-react";
import { useEffect, useState } from "react";
import { studyApi, type Flashcard, type Practice, type PracticeCheck, type QuizItem, type StudyPack as Pack } from "@/lib/api-study";
import { Button, cx, ease } from "@/components/ui";
import { Failure, Panel, SourceChip, Tabs, TextBox, Thinking, useAsync, type StudyProps } from "./kit";

type Tab = "formulas" | "concepts" | "cards" | "practice" | "quiz";

export function StudyPack({ bookId, position, chapter, language = "en-IN", onJump, initialTab = "formulas" }: StudyProps & { initialTab?: Tab }) {
  const pack = useAsync<Pack>();
  const [tab, setTab] = useState<Tab>(initialTab);
  const load = pack.run;

  useEffect(() => {
    void load(() => studyApi.pack(bookId, chapter, position, language));
  }, [bookId, chapter, position, language, load]);

  const p = pack.data;
  return (
    <Panel
      kicker="Study pack · from what you've read"
      title={p?.chapter_title ?? "This chapter"}
      aside={p && !p.complete ? <span className="font-mono text-[10px] text-text-3 uppercase">so far</span> : null}
    >
      {pack.busy && <Thinking label="Reading the chapter for its formulas and ideas" />}
      <Failure error={pack.error} onRetry={pack.retry} />
      {p && !pack.busy && (
        <>
          <Tabs
            label="Study pack sections"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "formulas", label: "Formula sheet", count: p.formulas.length },
              { value: "concepts", label: "Concepts", count: p.concepts.length },
              { value: "cards", label: "Flashcards", count: p.flashcards.length },
              { value: "practice", label: "Practice", count: p.practice.length },
              { value: "quiz", label: "Quiz", count: p.quiz.length },
            ]}
          />
          {tab === "formulas" &&
            (p.formulas.length ? (
              <ul className="space-y-3">
                {p.formulas.map((f, i) => (
                  <li key={i} className="rounded-xl border border-line p-4">
                    <div className="label mb-1 flex items-center gap-1.5">
                      <Sigma size={11} aria-hidden /> {f.name}
                    </div>
                    <div className="font-mono text-[15px] text-ideas">{f.expression}</div>
                    <p className="mt-2 text-sm text-text-2">{f.meaning}</p>
                    <SourceChip source={f.source} onJump={onJump} compact />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No formulas or rules in this part yet.</Empty>
            ))}
          {tab === "concepts" &&
            (p.concepts.length ? (
              <dl className="divide-y divide-line">
                {p.concepts.map((c, i) => (
                  <div key={i} className="py-3">
                    <dt className="font-serif text-lg text-text">{c.term}</dt>
                    <dd className="mt-0.5 text-sm text-text-2">{c.definition}</dd>
                    <SourceChip source={c.source} onJump={onJump} compact />
                  </div>
                ))}
              </dl>
            ) : (
              <Empty>No new concepts here.</Empty>
            ))}
          {tab === "cards" && <Cards bookId={bookId} chapter={chapter} cards={p.flashcards} onJump={onJump} />}
          {tab === "practice" &&
            (p.practice.length ? (
              <div className="space-y-4">
                {p.practice.map((t, i) => (
                  <PracticeItem key={i} bookId={bookId} item={t} index={i} onJump={onJump} />
                ))}
              </div>
            ) : (
              <Empty>No practice tasks for this part.</Empty>
            ))}
          {tab === "quiz" && <Quiz items={p.quiz} onJump={onJump} />}
        </>
      )}
    </Panel>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="py-6 text-center font-serif text-text-3 italic">{children}</p>;
}

function Cards({ bookId, chapter, cards, onJump }: { bookId: string; chapter: number; cards: Flashcard[]; onJump?: (p: number) => void }) {
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [kept, setKept] = useState<Record<string, boolean>>(() => Object.fromEntries(cards.map((c) => [c.id, c.kept])));
  const [err, setErr] = useState<unknown>(null);
  if (!cards.length) return <Empty>No flashcards yet.</Empty>;
  const c = cards[i % cards.length];

  async function keep(list: Flashcard[]) {
    setErr(null);
    try {
      await studyApi.keepCards(bookId, list.map((x) => ({ id: x.id, front: x.front, back: x.back, chapter, source: x.source })));
      setKept((k) => ({ ...k, ...Object.fromEntries(list.map((x) => [x.id, true])) }));
    } catch (e) {
      setErr(e);
    }
  }

  return (
    <div>
      <button
        onClick={() => setFlipped((f) => !f)}
        className="relative block h-48 w-full [perspective:1200px]"
        aria-label={flipped ? "Show question" : "Show answer"}
      >
        <motion.div
          className="relative h-full w-full [transform-style:preserve-3d]"
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ ease, duration: 0.5 }}
        >
          <div className="absolute inset-0 grid place-items-center rounded-2xl border border-line-2 bg-surface p-6 [backface-visibility:hidden]">
            <p className="font-serif text-xl text-text">{c.front}</p>
            <span className="label absolute bottom-3">tap to turn</span>
          </div>
          <div className="absolute inset-0 grid place-items-center rounded-2xl border border-line-2 bg-surface-2 p-6 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <p className="font-serif text-lg text-text">{c.back}</p>
          </div>
        </motion.div>
      </button>
      {flipped && <SourceChip source={c.source} onJump={onJump} compact />}
      <div className="mt-4 flex items-center justify-between">
        <span className="font-mono text-[11px] text-text-3">
          {(i % cards.length) + 1} / {cards.length}
        </span>
        <div className="flex gap-2">
          <Button variant="quiet" onClick={() => void keep([c])} disabled={kept[c.id]}>
            {kept[c.id] ? <Check size={14} /> : <Plus size={14} />} {kept[c.id] ? "In Today" : "Keep for Today"}
          </Button>
          <Button
            onClick={() => {
              setFlipped(false);
              setI((n) => n + 1);
            }}
          >
            <RotateCw size={14} /> Next
          </Button>
        </div>
      </div>
      <button onClick={() => void keep(cards.filter((x) => !kept[x.id]))} className="mt-3 text-xs text-text-3 underline-offset-4 hover:text-text hover:underline">
        Keep all {cards.length} for spaced review
      </button>
      <Failure error={err} />
    </div>
  );
}

function PracticeItem({ bookId, item, index, onJump }: { bookId: string; item: Practice; index: number; onJump?: (p: number) => void }) {
  const [attempt, setAttempt] = useState("");
  const [hint, setHint] = useState(false);
  const check = useAsync<PracticeCheck>();
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="label mb-1">Task {index + 1}</div>
      <p className="font-serif text-[17px] text-text">{item.task}</p>
      <div className="mt-3">
        <TextBox
          label={`Your answer to task ${index + 1}`}
          value={attempt}
          onChange={setAttempt}
          rows={2}
          placeholder="Your working or answer"
          onSubmit={() => attempt.trim() && void check.run(() => studyApi.checkPractice(bookId, item.task, item.answer, attempt))}
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={!attempt.trim() || check.busy}
          onClick={() => void check.run(() => studyApi.checkPractice(bookId, item.task, item.answer, attempt))}
        >
          Check
        </Button>
        <Button variant="quiet" onClick={() => setHint(true)}>
          <Lightbulb size={14} /> Hint
        </Button>
      </div>
      {hint && <p className="mt-2 text-sm text-text-2">{item.hint}</p>}
      {check.busy && <Thinking label="Checking with Sarvam Prism" />}
      <Failure error={check.error} onRetry={check.retry} />
      {check.data && (
        <div className={cx("mt-3 rounded-lg px-3 py-2 text-sm", check.data.solved ? "border border-line-2 bg-surface-2 text-text" : "bg-surface text-text-2")}>
          <span className="font-mono text-[11px] tracking-wider uppercase">{check.data.label}</span>
          {check.data.solved || check.data.level <= 1 ? (
            <p className="mt-1">
              The book&apos;s answer: <span className="text-text">{check.data.expected}</span>
            </p>
          ) : (
            <p className="mt-1">Close. Have another go, or take the hint.</p>
          )}
          <SourceChip source={item.source} onJump={onJump} compact />
        </div>
      )}
    </div>
  );
}

function Quiz({ items, onJump }: { items: QuizItem[]; onJump?: (p: number) => void }) {
  const [picked, setPicked] = useState<Record<number, number>>({});
  if (!items.length) return <Empty>No quiz for this part yet.</Empty>;
  return (
    <ol className="space-y-5">
      {items.map((q, qi) => {
        const pick = picked[qi];
        const done = pick !== undefined;
        return (
          <li key={qi}>
            <p className="font-serif text-[17px] text-text">
              <span className="mr-2 font-mono text-xs text-text-3">{qi + 1}.</span>
              {q.question}
            </p>
            <div className="mt-2 grid gap-1.5">
              {q.options.map((o, oi) => (
                <button
                  key={oi}
                  disabled={done}
                  onClick={() => setPicked((p) => ({ ...p, [qi]: oi }))}
                  className={cx(
                    "rounded-lg border px-3 py-2 text-left text-sm transition",
                    !done && "border-line hover:border-line-2 hover:bg-surface",
                    done && oi === q.answer && "border-line-2 bg-surface-2 text-text",
                    done && oi === pick && "border-[#e4572e]/60",
                    done && oi === pick && oi !== q.answer && "text-text-2 line-through decoration-text-3",
                    done && oi !== pick && oi !== q.answer && "border-line text-text-3",
                  )}
                >
                  {o}
                </button>
              ))}
            </div>
            {done && (
              <div className="mt-2 text-sm text-text-2">
                {q.why}
                <SourceChip source={q.source} onJump={onJump} compact />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
