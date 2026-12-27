import { motion } from "motion/react";
import { useState } from "react";
import { studyApi, type Flashcard, type Practice, type PracticeCheck, type QuizItem, type StudyPack as Pack } from "@/lib/api-study";
import { Button, Card, Choice, Empty, Field, Kicker, Loaded, Reveal, cx, useLoad } from "../kit";
import { softSpring } from "@/ui/kit";
import type { FeatureProps } from "../types";
import { Meter, Src, Wait, useRun } from "./_shared";

type Tab = "formulas" | "concepts" | "cards" | "practice" | "quiz";
type Jump = FeatureProps["onJump"];

export default function StudyPack({ bookId, position, chapter, language, onJump }: FeatureProps) {
  const pack = useLoad<Pack>(() => studyApi.pack(bookId, chapter, position, language), [bookId, chapter, position, language]);
  const [tab, setTab] = useState<Tab>("formulas");
  return (
    <Loaded state={pack} label="Reading the chapter for its formulas and ideas…">
      {(p) => !(p.formulas.length + p.concepts.length + p.flashcards.length + p.practice.length + p.quiz.length) ? (
        <Empty>Your study pack builds itself as you read. Finish a little more of this chapter.</Empty>
      ) : (
        <div className="space-y-4">
          <div>
            <Kicker>{p.complete ? "From what you've read" : "So far, from what you've read"}</Kicker>
            {p.chapter_title && <h3 className="mt-1 font-serif text-2xl text-ivory">{p.chapter_title}</h3>}
          </div>
          <Choice
            id="study-pack"
            value={tab}
            onChange={setTab}
            options={[{ id: "formulas", label: "Formulas" }, { id: "concepts", label: "Ideas" }, { id: "cards", label: "Cards" }, { id: "practice", label: "Practice" }, { id: "quiz", label: "Quiz" }]}
          />
          {tab === "formulas" && (p.formulas.length ? p.formulas.map((f, i) => (
            <Card key={i} i={i}>
              <div className="readout">{f.name}</div>
              <div className="my-1 font-mono text-base text-ivory">{f.expression}</div>
              <p className="mb-2 text-sm text-ivory-2">{f.meaning}</p>
              <Src source={f.source} onJump={onJump} />
            </Card>
          )) : <Empty>No formulas or rules in this part yet. They appear as you read them.</Empty>)}
          {tab === "concepts" && (p.concepts.length ? p.concepts.map((c, i) => (
            <Card key={i} i={i}>
              <div className="font-serif text-lg text-ivory">{c.term}</div>
              <p className="mb-2 text-sm text-ivory-2">{c.definition}</p>
              <Src source={c.source} onJump={onJump} />
            </Card>
          )) : <Empty>No new ideas here yet.</Empty>)}
          {tab === "cards" && <Flashcards bookId={bookId} chapter={chapter} cards={p.flashcards} onJump={onJump} />}
          {tab === "practice" && (p.practice.length ? p.practice.map((t, i) => <Task key={i} bookId={bookId} item={t} i={i} onJump={onJump} />) : <Empty>No practice tasks for this part.</Empty>)}
          {tab === "quiz" && <Quiz items={p.quiz} onJump={onJump} />}
        </div>
      )}
    </Loaded>
  );
}

function Flashcards({ bookId, chapter, cards, onJump }: { bookId: string; chapter: number; cards: Flashcard[]; onJump: Jump }) {
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [kept, setKept] = useState<Record<string, boolean>>(() => Object.fromEntries(cards.map((c) => [c.id, c.kept])));
  const save = useRun<boolean>();
  if (!cards.length) return <Empty>No flashcards yet. They are made from the pages you finish.</Empty>;
  const c = cards[i % cards.length];
  const keep = (list: Flashcard[]) =>
    void save.run(async () => {
      await studyApi.keepCards(bookId, list.map((x) => ({ id: x.id, front: x.front, back: x.back, chapter, source: x.source })));
      setKept((k) => ({ ...k, ...Object.fromEntries(list.map((x) => [x.id, true])) }));
      return true;
    });
  return (
    <div className="space-y-3">
      <button onClick={() => setFlipped((f) => !f)} aria-label={flipped ? "Show question" : "Show answer"} className="block w-full [perspective:900px]">
        <motion.div key={c.id} className="grid [transform-style:preserve-3d]" initial={false} animate={{ rotateY: flipped ? 180 : 0 }} transition={softSpring}>
          <div className="col-start-1 row-start-1 flex min-h-44 flex-col items-center justify-center rounded-2xl border border-line-2 bg-room-2 p-5 [backface-visibility:hidden]">
            <p className="font-serif text-xl text-ivory">{c.front}</p>
            <span className="readout mt-3">tap to turn</span>
          </div>
          <div className="col-start-1 row-start-1 flex min-h-44 items-center justify-center rounded-2xl border border-line-2 bg-room-2 p-5 [transform:rotateY(180deg)] [backface-visibility:hidden]">
            <p className="font-serif text-lg text-ivory">{c.back}</p>
          </div>
        </motion.div>
      </button>
      {flipped && <Src source={c.source} onJump={onJump} />}
      <div className="flex items-center gap-2">
        <span className="readout mr-auto">{(i % cards.length) + 1} / {cards.length}</span>
        <Button tone="quiet" disabled={kept[c.id] || save.busy} onClick={() => keep([c])}>{kept[c.id] ? "In Today" : "Keep for Today"}</Button>
        <Button onClick={() => { setFlipped(false); setI((n) => n + 1); }}>Next</Button>
      </div>
      {cards.some((x) => !kept[x.id]) && (
        <Button tone="quiet" disabled={save.busy} onClick={() => keep(cards.filter((x) => !kept[x.id]))}>Keep all for spaced review</Button>
      )}
      <Wait state={save} steps={["Keeping…"]} />
    </div>
  );
}

function Task({ bookId, item, i, onJump }: { bookId: string; item: Practice; i: number; onJump: Jump }) {
  const [attempt, setAttempt] = useState("");
  const [hint, setHint] = useState(false);
  const check = useRun<PracticeCheck>();
  const d = check.data;
  return (
    <Card i={i}>
      <div className="readout">Task {i + 1}</div>
      <p className="mb-2 font-serif text-[16px] text-ivory">{item.task}</p>
      <div className="space-y-2">
        <Field multiline value={attempt} onChange={setAttempt} placeholder="Your working or answer" />
        <div className="flex gap-2">
          <Button tone="wax" disabled={!attempt.trim() || check.busy} onClick={() => void check.run(() => studyApi.checkPractice(bookId, item.task, item.answer, attempt))}>Check</Button>
          <Button tone="quiet" onClick={() => setHint(true)}>Hint</Button>
        </div>
        <Reveal show={hint}><p className="text-sm text-ivory-2">{item.hint}</p></Reveal>
        <Wait state={check} steps={["Checking with Sarvam Prism…"]} />
        {d && (
          <div className="space-y-2">
            <Meter level={d.level} label={d.label} />
            <p className="text-sm text-ivory-2">{d.solved || d.level <= 1 ? `The book's answer: ${d.expected}` : "Close. Have another go, or take the hint."}</p>
            <Src source={item.source} onJump={onJump} />
          </div>
        )}
      </div>
    </Card>
  );
}

function Quiz({ items, onJump }: { items: QuizItem[]; onJump: Jump }) {
  const [picked, setPicked] = useState<Record<number, number>>({});
  if (!items.length) return <Empty>No quiz for this part yet.</Empty>;
  return (
    <div className="space-y-4">
      {items.map((q, qi) => {
        const pick = picked[qi];
        const done = pick !== undefined;
        return (
          <Card key={qi} i={qi}>
            <p className="mb-2 font-serif text-[16px] text-ivory"><span className="readout mr-2">{qi + 1}</span>{q.question}</p>
            <div className="grid gap-1.5">
              {q.options.map((o, oi) => (
                <button
                  key={oi}
                  disabled={done}
                  onClick={() => setPicked((p) => ({ ...p, [qi]: oi }))}
                  className={cx("rounded-lg border px-3 py-2 text-left text-sm transition-colors", !done && "border-line-2 text-ivory-2 hover:border-ivory-3", done && oi === q.answer && "border-ivory-2 bg-white/10 text-ivory", done && oi === pick && "border-maroon-3 bg-maroon/10", done && oi === pick && oi !== q.answer && "line-through", done && oi !== pick && oi !== q.answer && "border-line text-ivory-3")}
                >
                  {o}
                  {done && oi === q.answer && <span className="readout ml-2">the book</span>}
                </button>
              ))}
            </div>
            {done && (
              <div className="mt-2 space-y-2 text-sm text-ivory-2">
                <p>{q.why}</p>
                <Src source={q.source} onJump={onJump} />
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
