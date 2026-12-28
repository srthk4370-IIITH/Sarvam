import { motion } from "motion/react";
import { Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { readingApi, type GuessResult } from "@/lib/api-reading";
import { BookQuote, Button, ErrorLine, Field, Ink, Kicker, Reveal, spring } from "../kit";
import { clip, useAction } from "./lib";

type Props = { bookId: string; position: number; question: string; language?: string; onJustTell: () => void; onDone: () => void };

/** D3: on a why-question, guess first or just be told. Calls onJustTell at once when no fork is offered. */
export function GuessFirstFork({ bookId, position, question, language = "en-IN", onJustTell, onDone }: Props) {
  const [offer, setOffer] = useState(false);
  const [guessing, setGuessing] = useState(false);
  const [guess, setGuess] = useState("");
  const [sealed, setSealed] = useState(false);
  const call = useAction<GuessResult>();
  const seal = useAction<unknown>();
  const tell = useRef(onJustTell);
  tell.current = onJustTell;
  useEffect(() => {
    let alive = true;
    setOffer(false);
    readingApi
      .guessOffer(question)
      .then((r) => alive && (r.offer ? setOffer(true) : tell.current()))
      .catch(() => alive && tell.current());
    return () => {
      alive = false;
    };
  }, [question]);
  if (!offer) return <Ink />;
  const r = call.data;
  const check = () => guess.trim() && void call.run(() => readingApi.guessCheck(bookId, question, guess, position, language));
  const sealIt = (c: number) => {
    const s = r!.seal_suggestion!;
    void seal.run(() => readingApi.seal(bookId, s.question, s.guess, c, position)).then((x) => x && setSealed(true));
  };
  return (
    <div className="space-y-3">
      {!guessing && !r && (
        <div className="flex flex-wrap gap-2">
          <Button tone="wax" onClick={() => setGuessing(true)}>Let me guess first</Button>
          <Button tone="ghost" onClick={onJustTell}>Just tell me</Button>
        </div>
      )}
      {guessing && !r && (
        <>
          <Field autoFocus value={guess} onChange={setGuess} onSubmit={check} placeholder="Your guess" />
          <div className="flex gap-2">
            <Button tone="wax" disabled={!guess.trim() || call.busy} onClick={check}>Check</Button>
            <Button tone="quiet" onClick={onJustTell}>Just tell me</Button>
          </div>
        </>
      )}
      {call.busy && <Ink label="holding your guess up to the book…" />}
      {call.error && <ErrorLine onRetry={check}>{call.error}</ErrorLine>}
      {r && (
        <Reveal show>
          <div className="space-y-3">
            <Kicker tone="accent">{r.message}</Kicker>
            {r.closeness !== undefined && (
              <div className="h-1 overflow-hidden rounded-full bg-white/10">
                <motion.div className="h-full bg-maroon-3" initial={{ width: 0 }} animate={{ width: `${Math.round(r.closeness * 100)}%` }} transition={{ ...spring, delay: 0.2 }} />
              </div>
            )}
            <p className="font-serif text-maroon-3 italic">You: {guess}</p>
            {r.verdict !== "later" && <p className="font-serif text-[17px] text-ivory">{r.answer}</p>}
            {r.verdict !== "later" && r.sources.slice(0, 1).map((s) => <BookQuote key={s.position} text={clip(s.text, 180)} label={`page ${s.page + 1}`} />)}
            {r.verdict === "later" && r.seal_suggestion && !sealed && (
              <div className="space-y-2">
                <Kicker>MAKE A PREDICTION · HOW SURE?</Kicker>
                <div className="flex gap-2">
                  {([[30, "A hunch"], [60, "Fairly"], [90, "Certain"]] as const).map(([c, l]) => (
                    <Button key={c} tone="ghost" disabled={seal.busy} onClick={() => sealIt(c / 100)}><Mail size={12} /> {l}</Button>
                  ))}
                </div>
              </div>
            )}
            {sealed && <p className="font-serif text-ivory-2">Sealed. It opens when the book answers.</p>}
            {seal.error && <ErrorLine>{seal.error}</ErrorLine>}
            <Button tone="quiet" onClick={onDone}>Done</Button>
          </div>
        </Reveal>
      )}
    </div>
  );
}
