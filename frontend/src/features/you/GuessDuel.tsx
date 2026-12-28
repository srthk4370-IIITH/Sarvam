import { motion } from "motion/react";
import { Lock } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { youApi, type Duel } from "@/lib/api-you";
import { companionApi } from "@/lib/api";
import { FromFriends, SendToFriends } from "./friends";
import { local } from "@/lib/local";
import type { FeatureProps } from "../types";
import { Button, Card, Choice, ErrorLine, Field, Ink, Kicker, useLoad, spring, cx } from "../kit";

const SURE = [
  { id: "0.3", label: "A hunch" },
  { id: "0.6", label: "Fairly sure" },
  { id: "0.9", label: "Certain" },
];

/** SH2: sealed guesses on one of the book's open questions. Each sees the answer only on reaching the page. */
export default function GuessDuel({ bookId, position }: FeatureProps) {
  const key = `duel:${bookId}`;
  // reopen the last duel for this book
  const state = useLoad<Duel | null>(async () => {
    const code = local.get<string>(key, "");
    return code ? youApi.duel(code, position).catch(() => null) : null;
  }, [bookId]);
  const duel = state.data;
  const [question, setQuestion] = useState("");
  const sealed = useLoad(() => companionApi.envelopes(bookId, position).then((e) => e.filter((x) => x.status === "sealed")).catch(() => []), [bookId]);
  const [guess, setGuess] = useState("");
  const [sure, setSure] = useState("0.6");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(p: Promise<Duel>) {
    setBusy(true);
    setError("");
    try {
      const d = await p;
      state.setData(d);
      local.set(key, d.code);
      setGuess("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const form = (submit: () => void, label: string) => (
    <div className="space-y-3">
      <Field value={guess} onChange={setGuess} multiline placeholder="What do you think happens?" />
      <Choice id="duel-sure" value={sure} onChange={setSure} options={SURE} />
      <Button tone="wax" disabled={busy || !guess.trim()} onClick={submit}>{label}</Button>
    </div>
  );
  if (state.loading) return <Ink label="looking for your duel…" />;
  return (
    <div className="space-y-4">
      {!duel && (
        <>
          <p className="font-serif text-lg text-ivory-2">Make a prediction and challenge a friend. No points; only who called it.</p>
          {!!sealed.data?.length && (
            <div className="space-y-1.5">
              <Kicker>Duel on a guess you sealed, or on the open question at your page</Kicker>
              {sealed.data.map((e) => (
                <button key={e.id} aria-pressed={question === e.question} onClick={() => { const on = question !== e.question; setQuestion(on ? e.question : ""); setGuess(on ? e.guess : ""); }} className={cx("block w-full rounded-lg border px-3 py-2 text-left font-serif text-sm", question === e.question ? "border-maroon-3 bg-maroon/10 text-ivory" : "border-line-2 text-ivory-2")}>
                  {e.question}
                </button>
              ))}
            </div>
          )}
          {form(() => void run(youApi.createDuel({ book_id: bookId, position, guess: guess.trim(), confidence: Number(sure), question: question || undefined })), "Make a prediction")}
          <FromFriends kind="duel" bookId={bookId} verb="Open the duel" onOpen={(i) => void run(youApi.duel(i.code, position))} />
        </>
      )}
      {duel && (
        <>
          <p className="readout text-right">{duel.players} {duel.players === 1 ? "PLAYER" : "PLAYERS"}</p>
          {duel.locked ? (
            <Card><p className="flex gap-2 font-serif text-ivory-2"><Lock size={15} className="mt-1 shrink-0" />{duel.message ?? `This opens when you reach ${duel.where}.`}</p></Card>
          ) : (
            <>
              <h3 className="font-serif text-2xl leading-snug text-ivory">{duel.question}</h3>
              {duel.entries?.map((e, i) => (
                <Card key={i} i={i} tone={e.mine ? "yours" : undefined}>
                  <div className="readout flex justify-between"><span>{e.name}</span><span>{Math.round(e.confidence * 100)}% SURE</span></div>
                  <p className="mt-1 font-serif text-lg text-ivory">{e.guess ?? <span className="text-ivory-3">▒▒▒▒▒▒▒▒ sealed</span>}</p>
                  {e.result && (
                    <div className="mt-2">
                      <div className="h-1 rounded-full bg-white/10"><motion.div initial={{ width: 0 }} animate={{ width: `${e.result.closeness * 100}%` }} transition={{ ...spring, delay: 0.3 }} className="h-1 rounded-full bg-ivory-2" /></div>
                      {e.result.correct && <span className="readout text-maroon-3">CALLED IT</span>}
                    </div>
                  )}
                </Card>
              ))}
              {duel.open ? (
                <div className="space-y-1">
                  <p className="font-serif text-lg text-ivory">{duel.outcome}</p>
                  <p className="text-sm text-ivory-3">{duel.summary}</p>
                </div>
              ) : (
                <p className="font-serif text-ivory-3 italic">Sealed until you reach the page that answers it.</p>
              )}
              {!duel.joined && !duel.open && form(() => void run(youApi.joinDuel(duel.code, position, guess.trim(), Number(sure))), "Make my prediction")}
            </>
          )}
          {!duel.open && <SendToFriends kind="duel" code={duel.code} label="Challenge a friend" />}
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => void run(youApi.duel(duel.code, position))}>Check again</Button>
            <Button tone="quiet" onClick={() => { local.set(key, ""); state.setData(null); }}>Another duel</Button>
          </div>
        </>
      )}
      {busy && <Ink label="sealing…" />}
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}
