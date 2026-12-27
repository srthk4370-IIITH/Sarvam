import { AlertTriangle, Eye, Unlock } from "lucide-react";
import { useState } from "react";
import { readingApi, type SpoilerUnlock as Data } from "@/lib/api-reading";
import { BookQuote, Button, Card, ErrorLine, Field, Ink, Kicker, Reveal } from "../kit";
import type { FeatureProps } from "../types";
import { clip, useAction } from "./lib";

/** 2.15: one answer from ahead, only after an explicit warning. Pass `question` to mount it under an answer. */
export default function SpoilerUnlock({ bookId, position, language, question }: FeatureProps & { question?: string }) {
  const [typed, setTyped] = useState("");
  const q = (question ?? typed).trim();
  const [warning, setWarning] = useState("");
  const call = useAction<Data>();
  const ask = async (confirm: boolean) => {
    if (!q || !bookId) return;
    const r = await call.run(() => readingApi.unlockSpoiler(bookId, q, position, confirm, language));
    setWarning(r?.needs_confirm ? r.warning : "");
  };
  const open = call.data && !call.data.needs_confirm ? call.data : null;
  const reset = () => (setWarning(""), call.setData(null));
  return (
    <div className="space-y-3">
      {question === undefined && !warning && !open && (
        <>
          <p className="font-serif text-ivory-2">The one door past your page. It opens for a single question, and only when you say so twice.</p>
          <Field value={typed} onChange={setTyped} onSubmit={() => void ask(false)} placeholder="What do you need to know now?" />
        </>
      )}
      {!warning && !open && (
        <Button tone="ghost" disabled={!q || call.busy} onClick={() => void ask(false)}>
          <Unlock size={13} /> Tell me anyway (spoiler)
        </Button>
      )}
      <Reveal show={!!warning}>
        <Card tone="yours">
          <div className="flex gap-2.5">
            <AlertTriangle size={16} className="mt-1 shrink-0 text-maroon-3" />
            <p className="font-serif text-[16px] text-ivory">{warning}</p>
          </div>
          <div className="mt-3 flex gap-2">
            <Button tone="wax" disabled={call.busy} onClick={() => void ask(true)}>
              <Eye size={13} /> Show me
            </Button>
            <Button tone="quiet" onClick={reset}>Keep the surprise</Button>
          </div>
        </Card>
      </Reveal>
      {call.busy && <Ink label="looking ahead, this once…" />}
      {call.error && <ErrorLine>{call.error}</ErrorLine>}
      {open && (
        <Reveal show>
          <div className="space-y-3">
            <Kicker tone="accent">UNLOCKED · THIS ONE ANSWER</Kicker>
            <p className="font-serif text-[17px] text-ivory">{open.answer}</p>
            {open.sources.slice(0, 1).map((s) => <BookQuote key={s.position} text={clip(s.text, 160)} label={s.chapter_title} />)}
            {question === undefined && <Button tone="quiet" onClick={() => (reset(), setTyped(""))}>Close the door</Button>}
          </div>
        </Reveal>
      )}
    </div>
  );
}
