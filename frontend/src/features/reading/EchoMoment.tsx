import { useEffect, useRef, useState } from "react";
import { companionApi } from "@/lib/api";
import { Button, ErrorLine, Field, Ink, Kicker, Loaded, Reveal, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { HoldMic, useAction } from "./lib";

/** 2.9: at chapter end, a bell recalls an earlier moment. `chapter` = the one just finished. Closes itself if there is none. */
export function EchoMoment({ bookId, chapter, position, language, onClose }: FeatureProps) {
  const state = useLoad(() => companionApi.echo(bookId, chapter), [bookId, chapter]);
  const [answer, setAnswer] = useState("");
  const call = useAction<{ feedback: string }>();
  const hear = useAction<{ text: string }>();
  const close = useRef(onClose);
  close.current = onClose;
  const nothing = !!state.data && !state.data.prompt;
  useEffect(() => {
    if (nothing) close.current();
  }, [nothing]);
  const send = () => answer.trim() && void call.run(() => companionApi.echoAnswer(bookId, chapter, answer, position));
  return (
    <div className="space-y-4">
      <Kicker decode>An echo</Kicker>
      <Loaded state={state} label="listening for an echo…">
        {(e) =>
          e.prompt ? (
            <div className="space-y-3">
              <p className="font-serif text-xl leading-snug text-ivory">{e.prompt}</p>
              {!call.data ? (
                <>
                  <Field value={answer} onChange={setAnswer} onSubmit={send} placeholder="What do you remember?" />
                  <HoldMic label="Or hold and say it" disabled={hear.busy} onAudio={(b) => void hear.run(() => companionApi.stt(b, language)).then((r) => r && setAnswer(r.text))} />
                  {hear.error && <ErrorLine>{hear.error}</ErrorLine>}
                  <Button tone="wax" disabled={!answer.trim() || call.busy} onClick={send}>Answer</Button>
                </>
              ) : (
                <Reveal show>
                  <p className="font-serif text-maroon-3 italic">{answer}</p>
                  <p className="mt-2 font-serif text-[17px] text-ivory">{call.data.feedback}</p>
                </Reveal>
              )}
              {call.busy && <Ink />}
              {call.error && <ErrorLine onRetry={send}>{call.error}</ErrorLine>}
            </div>
          ) : null
        }
      </Loaded>
      <Button tone="quiet" onClick={onClose}>{call.data ? "Back to the book" : "Not now"}</Button>
    </div>
  );
}
