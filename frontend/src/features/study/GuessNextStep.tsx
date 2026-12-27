import { motion } from "motion/react";
import { useState } from "react";
import { studyApi, type NextStep, type StepCheck } from "@/lib/api-study";
import { Button, Empty, Field, Loaded, Reveal, useLoad } from "../kit";
import { softSpring } from "@/ui/kit";
import type { FeatureProps } from "../types";
import { Meter, Wait, useRun } from "./_shared";

export default function GuessNextStep({ bookId, position, onJump }: FeatureProps) {
  const step = useLoad<NextStep>(() => studyApi.nextStep(bookId, position), [bookId, position]);
  const check = useRun<StepCheck>();
  const [guess, setGuess] = useState("");
  const [peeked, setPeeked] = useState(false);
  const c = check.data;
  return (
    <Loaded state={step} label="Finding the next step…">
      {(s) => {
        if (!s.available) return <Empty>{s.reason}</Empty>;
        const ask = (g: string) => void check.run(() => studyApi.checkStep(bookId, s.blank_position, g));
        return (
          <div className="space-y-4">
            <div className="space-y-1.5 font-serif text-[16px] leading-relaxed text-ivory-2">
              {s.lead.map((l) => <p key={l.position}>{l.text}</p>)}
              <motion.p className="text-ivory select-none" animate={{ filter: c ? "blur(0px)" : "blur(7px)", opacity: c ? 1 : 0.55 }} transition={softSpring} aria-hidden={!c}>
                {c ? c.actual : "█".repeat(Math.min(60, s.blank_words * 4))}
              </motion.p>
              {!c && <span className="readout">{s.blank_words} words hidden</span>}
            </div>
            {!c && (
              <div className="space-y-2">
                <Field multiline value={guess} onChange={setGuess} placeholder="Predict the next step in your own words…" />
                <div className="flex gap-2">
                  <Button tone="wax" disabled={!guess.trim() || check.busy} onClick={() => { setPeeked(false); ask(guess); }}>Reveal and compare</Button>
                  <Button tone="quiet" disabled={check.busy} onClick={() => { setPeeked(true); ask("(no guess)"); }}>Just show me</Button>
                </div>
              </div>
            )}
            <Wait state={check} steps={["Comparing your step…"]} />
            <Reveal show={Boolean(c)}>
              {c && (
                <div className="space-y-3">
                  {!peeked && (
                    <>
                      <p className="rounded-xl border border-maroon-3/40 bg-maroon/10 px-3 py-2 text-sm text-ivory">{guess}</p>
                      <Meter level={Math.round(c.closeness * 4)} label={c.label} />
                      <p className="text-sm text-ivory-2">{c.note}</p>
                      {c.recent.of > 1 && <p className="readout">Close calls lately: {c.recent.close} of {c.recent.of}</p>}
                    </>
                  )}
                  <Button onClick={() => onJump(c.position)}>Read on from here</Button>
                </div>
              )}
            </Reveal>
          </div>
        );
      }}
    </Loaded>
  );
}
