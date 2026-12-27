import { Lock } from "lucide-react";
import { useState } from "react";
import { nfApi, type DecisionPublic, type Decisions } from "@/lib/api-nonfiction";
import { errorText } from "@/lib/api";
import { Count, Ticks } from "@/ui/fx";
import type { FeatureProps } from "../types";
import { Button, Card, Empty, ErrorLine, Field, Kicker, Loaded, Reveal, cx, useLoad } from "../kit";
import { Mark, Quoted } from "./bits";
import { LetterComposer } from "./Letters";

const short = (subject: string) => (subject === "the author" ? subject : subject.split(" ").slice(-1)[0]);

export default function DecisionPoints({ bookId, position, onJump }: FeatureProps) {
  const state = useLoad(() => nfApi.decisions(bookId, position), [bookId, position]);
  return (
    <Loaded state={state} label="looking for choices, hiding what they did…">
      {(data) => <All data={data} bookId={bookId} position={position} onJump={onJump} onSealed={state.reload} />}
    </Loaded>
  );
}

function All({ data, bookId, position, onJump, onSealed }: { data: Decisions; bookId: string; position: number; onJump: (p: number) => void; onSealed: () => void }) {
  const who = short(data.subject);
  const { alike, total, passed } = data.ledger;
  return (
    <div className="space-y-4">
      <Card tone="yours">
        <Kicker tone="accent">Agreement ledger</Kicker>
        <p className="mt-1 font-serif text-lg text-ivory">
          {total ? <>You and {who} chose alike <Count value={alike} className="text-3xl text-maroon-3" /> of {total}</> : "Your choices sit next to theirs, as you go."}
        </p>
        {total > 0 && <Ticks value={alike / total} className="mt-2" />}
      </Card>

      {data.open.map((d) => <OpenDecision key={d.id} d={d} bookId={bookId} position={position} who={who} onSealed={onSealed} />)}

      {data.sealed.length > 0 && <Kicker>Sealed · read on to see</Kicker>}
      {data.sealed.map((d, i) => (
        <Card key={d.id} i={i} tone="yours">
          <div className="flex gap-3">
            <Lock size={13} className="mt-1 shrink-0 text-maroon-3" />
            <div className="font-serif text-[15px]">
              <p className="text-ivory-2">{d.situation}</p>
              <p className="mt-1 text-ivory">You chose: {d.options[d.your_choice]}</p>
            </div>
          </div>
        </Card>
      ))}

      {data.revealed.length > 0 && <Kicker>Revealed</Kicker>}
      {[...data.revealed].reverse().map((d, i) => (
        <Card key={d.id} i={i}>
          <div className="space-y-2">
            <p className="font-serif text-[16px] text-ivory">{d.situation}</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-maroon-3/40 bg-maroon/10 p-2"><Kicker tone="accent">You</Kicker><p className="mt-1 font-serif text-[14px] text-ivory">{d.options[d.your_choice]}</p></div>
              <div className="rounded-lg border border-line-2 p-2"><Kicker>{who}</Kicker><p className="mt-1 font-serif text-[14px] text-ivory">{d.options[d.chosen]}</p></div>
            </div>
            <p className="readout">{d.agree ? "You chose alike" : "You chose differently"}</p>
            <p className="font-serif text-[15px] text-ivory-2">{d.what_they_did} {d.why}</p>
            <Quoted evidence={d.outcome} onJump={onJump} />
            {d.your_reason && <p className="font-serif text-[14px] text-maroon-3 italic">Your reason then: “{d.your_reason}”</p>}
          </div>
        </Card>
      ))}

      {!data.open.length && !data.sealed.length && !data.revealed.length && <Empty>Decisions appear at the moment a choice comes up, before you read what happened.</Empty>}
      {passed > 0 && <p className="readout">{passed} earlier {passed === 1 ? "choice" : "choices"} passed before you saw {passed === 1 ? "it" : "them"} · not counted</p>}
    </div>
  );
}

function OpenDecision({ d, bookId, position, who, onSealed }: { d: DecisionPublic; bookId: string; position: number; who: string; onSealed: () => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [letter, setLetter] = useState(false);
  const seal = async () => {
    if (pick === null) return;
    setBusy(true);
    setErr("");
    try {
      await nfApi.choose(bookId, d.id, pick, position, reason);
      onSealed();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="space-y-3">
        <Kicker decode>What would you do? Before you read on</Kicker>
        <p className="font-serif text-xl leading-snug text-ivory">{d.situation}</p>
        <div role="radiogroup" aria-label="Your choice" className="space-y-2">
          {d.options.slice(0, 3).map((o, i) => (
            <button key={i} role="radio" aria-checked={pick === i} onClick={() => setPick(i)} className={cx("flex w-full gap-3 rounded-lg border px-3 py-2.5 text-left font-serif text-[15px] transition-colors", pick === i ? "border-maroon-3/60 bg-maroon/10 text-ivory" : "border-line-2 text-ivory-2 hover:border-ivory-3/40")}>
              <Mark round on={pick === i} />
              {o}
            </button>
          ))}
        </div>
        <Reveal show={pick !== null}>
          <div className="space-y-2">
            <Field value={reason} onChange={(v) => setReason(v.slice(0, 500))} onSubmit={seal} placeholder="Why? (optional, one line)" />
            <Button tone="wax" onClick={seal} disabled={busy}>{busy ? "Sealing…" : "Seal my choice"}</Button>
          </div>
        </Reveal>
        {err && <ErrorLine onRetry={seal}>{err}</ErrorLine>}
        <button onClick={() => setLetter(!letter)} className="readout hover:text-ivory">{letter ? "CLOSE LETTER" : `WRITE ${who.toUpperCase()} A LETTER ABOUT THIS`}</button>
        {letter && <LetterComposer bookId={bookId} position={position} decisionId={d.id} who={who} />}
      </div>
    </Card>
  );
}

/** One pending decision, for the reader page to mount at a break. Renders nothing when none is waiting. */
export function DecisionMoment({ bookId, position }: FeatureProps) {
  const state = useLoad(() => nfApi.decisions(bookId, position), [bookId, position]);
  const [sealed, setSealed] = useState("");
  // A break moment stays quiet while loading or when it fails; the desk tool shows both.
  if (sealed) return <Reveal show><p className="font-serif text-[15px] text-ivory-2 italic">Sealed. Read on to see what {sealed} did.</p></Reveal>;
  const d = state.data?.open[state.data.open.length - 1];
  if (!state.data || !d) return null;
  const who = short(state.data.subject);
  return <OpenDecision key={d.id} d={d} bookId={bookId} position={position} who={who} onSealed={() => setSealed(who)} />;
}
