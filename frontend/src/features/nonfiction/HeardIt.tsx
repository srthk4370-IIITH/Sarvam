import { useState } from "react";
import { compareTelling, getTellings, saveTelling, type Telling, type TellingCompare, type TellingPoint } from "@/lib/api-genre";
import { errorText } from "@/lib/api";
import { Mic } from "@/reader/Mic";
import type { FeatureProps } from "../types";
import { BookQuote, Button, Card, Empty, ErrorLine, Field, Ink, Kicker, Loaded, Reveal, useLoad } from "../kit";

export default function HeardIt({ bookId, position, language, onJump }: FeatureProps) {
  const [hint, setHint] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const state = useLoad(() => getTellings(bookId, position), [bookId, position]);
  const ready = hint.trim().length >= 2 && text.trim().length > 0;

  const keep = async () => {
    setBusy(true);
    setErr("");
    try {
      const t = await saveTelling(bookId, { episode_hint: hint.trim(), text: text.trim(), position, language });
      state.setData((d) => [...(d ?? []), t]);
      setHint("");
      setText("");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card tone="yours">
        <div className="space-y-2">
          <Kicker tone="accent">Before you read it · how do you know it</Kicker>
          <p className="font-serif text-[15px] text-ivory-2">A story you grew up with is coming up? Tell it your way first, in any words you like.</p>
          <Field value={hint} onChange={(v) => setHint(v.slice(0, 200))} placeholder="Which episode" />
          <Field multiline value={text} onChange={(v) => setText(v.slice(0, 4000))} placeholder="The way I heard it…" />
          <div className="flex items-center gap-2">
            <Mic language={language} onText={(t) => setText((x) => `${x} ${t}`.trim().slice(0, 4000))} onError={setErr} />
            <Button tone="wax" onClick={keep} disabled={busy || !ready}>{busy ? "Keeping…" : "Keep my telling"}</Button>
          </div>
          {err && <ErrorLine>{err}</ErrorLine>}
        </div>
      </Card>
      <Loaded state={state} label="fetching your tellings…">
        {(list) =>
          list.length ? (
            <div className="space-y-3">{[...list].reverse().map((t, i) => <Kept key={t.id} i={i} t={t} bookId={bookId} position={position} onJump={onJump} />)}</div>
          ) : (
            <Empty>Your tellings wait here. Once you have read the episode, you can see how this book puts it.</Empty>
          )
        }
      </Loaded>
    </div>
  );
}

function Kept({ t, i, bookId, position, onJump }: { t: Telling; i: number; bookId: string; position: number; onJump: (p: number) => void }) {
  const [out, setOut] = useState<TellingCompare | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const compare = async () => {
    setBusy(true);
    setErr("");
    try {
      setOut(await compareTelling(bookId, t.id, position));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card i={i}>
      <div className="space-y-2">
        <p className="font-serif text-lg text-ivory">{t.episode_hint}</p>
        <p className="font-serif text-[15px] text-maroon-3 italic">“{t.text}”</p>
        {busy ? <Ink label="reading your words beside these pages…" /> : !out?.ready && <Button onClick={compare}>See how this telling puts it</Button>}
        {err && <ErrorLine onRetry={compare}>{err}</ErrorLine>}
        {out && !out.ready && <p className="readout normal-case">{out.message}</p>}
        {out?.ready && (
          <Reveal show>
            <div className="space-y-3 border-t border-line pt-3">
              {out.differs.length > 0 && <Kicker>Where this telling goes its own way</Kicker>}
              {out.differs.map((p, k) => <Point key={k} p={p} onJump={onJump} />)}
              {out.shared.length > 0 && <Kicker>What the two share</Kicker>}
              {out.shared.map((p, k) => <Point key={k} p={p} onJump={onJump} />)}
              {!out.differs.length && !out.shared.length && <Empty>Nothing could be set side by side from these two.</Empty>}
              <p className="readout">Only your words and this text are compared</p>
            </div>
          </Reveal>
        )}
      </div>
    </Card>
  );
}

function Point({ p, onJump }: { p: TellingPoint; onJump: (pos: number) => void }) {
  return (
    <div className="space-y-2">
      <p className="font-serif text-[15px] text-maroon-3 italic">You: “{p.yours}”</p>
      <BookQuote text={p.book} position={p.position} onJump={onJump} label="THIS BOOK" />
      {p.book_translated && <p className="font-serif text-[14px] text-ivory-3">{p.book_translated}</p>}
      {p.note && <p className="font-serif text-[15px] text-ivory-2">{p.note}</p>}
    </div>
  );
}
