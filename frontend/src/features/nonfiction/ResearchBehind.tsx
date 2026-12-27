import { motion } from "motion/react";
import { useState } from "react";
import { nfApi, type Claim, type Research, type Verdict } from "@/lib/api-nonfiction";
import type { FeatureProps } from "../types";
import { BookQuote, Card, Empty, Kicker, Loaded, Outside, cx, useLoad } from "../kit";
import { Quoted, Scope } from "./bits";

const VERDICT: Record<Verdict, string> = {
  supports: "Research broadly supports",
  mixed: "Research is mixed",
  contradicts: "Research mostly disagrees",
  untested: "Not really tested",
};
const TINT: Record<Verdict, string> = { supports: "bg-ivory", mixed: "bg-ivory-2", contradicts: "bg-ivory-3", untested: "bg-line-2" };
const ORDER = Object.keys(VERDICT) as Verdict[];

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
/** Is this claim about the selected line? Same sentence, or mostly the same words. */
function near(c: Claim, sel: { text: string; position: number }) {
  if (c.evidence?.position === sel.position) return true;
  const a = words(sel.text);
  const b = words(c.evidence?.text ?? c.claim);
  const shared = [...a].filter((w) => b.has(w)).length;
  return shared >= 3 && shared >= Math.min(a.size, b.size) / 2;
}

export default function ResearchBehind({ bookId, position, chapter, selection, onJump }: FeatureProps) {
  const [all, setAll] = useState(false);
  const state = useLoad(() => nfApi.research(bookId, position, all ? null : chapter), [bookId, position, chapter, all]);
  return (
    <div className="space-y-3">
      {selection && <BookQuote text={selection.text} label="YOUR SELECTION" />}
      <Scope id="research" all={all} onChange={setAll} />
      <Outside>model knowledge</Outside>
      <Loaded state={state} label="asking what research generally suggests…">
        {(d) => <Claims d={d} selection={selection} onJump={onJump} />}
      </Loaded>
    </div>
  );
}

function Claims({ d, selection, onJump }: { d: Research; selection?: FeatureProps["selection"]; onJump: (p: number) => void }) {
  const hits = selection ? d.claims.filter((c) => near(c, selection)) : [];
  const rest = d.claims.filter((c) => !hits.includes(c));
  return (
    <div className="space-y-3">
      <p className="text-[12px] text-ivory-3">{d.note}</p>
      {!d.claims.length && <Empty>No testable claims in this part. Moral and spiritual teachings aren't checked against research.</Empty>}
      {selection && d.claims.length > 0 && !hits.length && <Empty>No testable claim found on this line. Here are the others from your pages.</Empty>}
      {hits.map((c) => <ClaimCard key={c.id} c={c} onJump={onJump} picked />)}
      {hits.length > 0 && rest.length > 0 && <Kicker>Other claims</Kicker>}
      {rest.map((c, i) => <ClaimCard key={c.id} c={c} i={i} onJump={onJump} />)}
    </div>
  );
}

function ClaimCard({ c, i, picked, onJump }: { c: Claim; i?: number; picked?: boolean; onJump: (p: number) => void }) {
  const [open, setOpen] = useState(!!picked);
  const probs = c.probabilities ?? {};
  return (
    <Card i={i} className={picked ? "border-maroon-3/40" : undefined}>
      <div className="space-y-2">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="block text-left">
          <Kicker>The book claims</Kicker>
          <p className="mt-1 font-serif text-[16px] text-ivory">{c.claim}</p>
        </button>
        {open && <Quoted evidence={c.evidence} onJump={onJump} />}
        {c.verdict && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-serif text-[15px] text-ivory italic">{VERDICT[c.verdict]}</span>
            <span className="readout">{c.confidence} confidence</span>
          </div>
        )}
        {Object.keys(probs).length > 0 && (
          <>
            <div role="img" aria-label="How the weighing came out" className="flex h-1.5 overflow-hidden rounded-full bg-line">
              {ORDER.map((k) => <motion.div key={k} className={cx(TINT[k], k !== c.verdict && "opacity-40")} initial={{ width: 0 }} animate={{ width: `${(probs[k] ?? 0) * 100}%` }} transition={{ duration: 0.8 }} />)}
            </div>
            <div className="flex flex-wrap gap-x-3">
              {ORDER.map((k) => <span key={k} className="readout flex items-center gap-1 text-[10px]"><span className={cx("h-1.5 w-1.5 rounded-full", TINT[k])} />{k} {Math.round((probs[k] ?? 0) * 100)}%</span>)}
            </div>
          </>
        )}
        {c.statement && <p className="font-serif text-[14px] leading-relaxed text-ivory-2">{c.statement}</p>}
      </div>
    </Card>
  );
}
