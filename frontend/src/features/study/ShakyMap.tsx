import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { explainConcept, getShakyMap, type Concept, type ExplainResult, type ShakyMap as Shaky } from "@/lib/api-genre";
import { Mic } from "@/reader/Mic";
import { BookQuote, Button, Choice, Empty, ErrorLine, Field, Kicker, Loaded, Reveal, cx, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Wait, useRun } from "./_shared";

const STATE: Record<Concept["state"], string> = {
  unseen: "not reached",
  read: "read, not yet tested",
  explained: "you can explain it",
  confident_miss: "you were sure, look again",
};
type Confidence = "low" | "medium" | "high";

/** A lamp per idea: steady once explained, flickering while only read, maroon where the reader was sure and missed. */
function Lamp({ state, i }: { state: Concept["state"]; i: number }) {
  const still = useReducedMotion();
  return (
    <motion.span
      aria-hidden
      className={cx("h-2.5 w-2.5 shrink-0 rounded-full", state === "explained" && "bg-ivory shadow-[0_0_14px_3px_rgba(255,248,246,0.55)]", state === "read" && "bg-ivory-2", state === "unseen" && "border border-ivory-3/50", state === "confident_miss" && "bg-maroon-3 ring-2 ring-maroon-3/40 ring-offset-2 ring-offset-transparent")}
      animate={state === "read" && !still ? { opacity: [0.2, 0.75, 0.35, 0.9, 0.2] } : { opacity: 1 }}
      transition={state === "read" && !still ? { duration: 2.4 + (i % 4) * 0.5, repeat: Infinity } : undefined}
    />
  );
}

export default function ShakyMap({ bookId, position, language, onJump }: FeatureProps) {
  const map = useLoad<Shaky>(() => getShakyMap(bookId, position), [bookId, position]);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Loaded state={map} label="Lighting the ideas you've read…">
      {(m) => (
        <div className="space-y-4">
          <div>
            <Kicker decode>Shaky map</Kicker>
            <p className="mt-1 font-serif text-[15px] text-ivory-2 italic">A light holds steady once you can say the idea in your own words, a while after reading it.</p>
          </div>
          {!m.concepts.length && <Empty>Read further and the ideas you meet will light up here.</Empty>}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {m.concepts.map((c, i) => (
              <motion.div key={c.concept} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: Math.min(i, 12) * 0.04 }} className={cx("rounded-xl border", open === c.concept ? "col-span-full border-maroon-3/40" : "border-line-2")}>
                <button onClick={() => setOpen(open === c.concept ? null : c.concept)} aria-expanded={open === c.concept} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <Lamp state={c.state} i={i} />
                  <span className="min-w-0">
                    <span className="block font-serif text-[17px] text-ivory">{c.concept}</span>
                    <span className="readout block text-[9px]">{STATE[c.state]}{c.grew ? " · grown since your miss" : ""}</span>
                  </span>
                </button>
                {open === c.concept && <Explain key={c.concept} bookId={bookId} position={position} language={language} onJump={onJump} concept={c} onDone={map.reload} />}
              </motion.div>
            ))}
          </div>
          {m.pending_chapters.length > 0 && (
            <Button tone="quiet" disabled={map.loading} onClick={map.reload}>{map.loading ? "Mapping more…" : "Some chapters are still unmapped. Map more"}</Button>
          )}
        </div>
      )}
    </Loaded>
  );
}

function Explain({ bookId, position, language, onJump, concept, onDone }: Pick<FeatureProps, "bookId" | "position" | "language" | "onJump"> & { concept: Concept; onDone: () => void }) {
  const [text, setText] = useState("");
  const [sure, setSure] = useState<Confidence>("medium");
  const [micErr, setMicErr] = useState("");
  const res = useRun<ExplainResult>();
  const r = res.data;
  const send = () =>
    void res.run(async () => {
      const out = await explainConcept(bookId, { concept: concept.concept, text: text.trim(), position, confidence: sure, language });
      if (!out.too_soon) onDone();
      return out;
    });
  return (
    <div className="space-y-3 px-4 pb-4">
      {concept.quote && !r && <Button tone="quiet" onClick={() => onJump(concept.position)}>Go to where it appears</Button>}
      <Field multiline value={text} onChange={setText} placeholder="Say the idea in your own words, without looking back…" />
      <Choice id={`sure-${concept.concept}`} value={sure} onChange={setSure} options={[{ id: "low", label: "Not sure" }, { id: "medium", label: "Fairly" }, { id: "high", label: "Certain" }]} />
      <div className="flex items-center gap-2">
        <Button tone="wax" disabled={text.trim().length < 3 || res.busy} onClick={send}>Explain it</Button>
        <Mic language={language} onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} onError={setMicErr} />
      </div>
      {micErr && <ErrorLine>{micErr}</ErrorLine>}
      <Wait state={res} steps={["Reading your explanation against the pages…"]} />
      <Reveal show={Boolean(r)}>
        {r?.too_soon && (
          <p className="font-serif text-[15px] text-ivory-2 italic">
            Too fresh to tell. Come back after {r.come_back_after.pages} more page{r.come_back_after.pages === 1 ? "" : "s"}, or about {r.come_back_after.minutes} minutes.
          </p>
        )}
        {r && !r.too_soon && (
          <div className="space-y-2">
            <Kicker>{r.grew ? "Grown since last time" : STATE[r.state]}</Kicker>
            {r.got && <p className="text-sm text-ivory">{r.got}</p>}
            {r.missing && <p className="font-serif text-[16px] text-ivory-2 italic">{r.missing}</p>}
            {r.source && <BookQuote text={r.source.text} position={r.source.position} onJump={onJump} />}
          </div>
        )}
      </Reveal>
    </div>
  );
}
