import { useState } from "react";
import { readingApi, type Wrapup } from "@/lib/api-reading";
import { Button, Card, ErrorLine, Field, Kicker, Loaded, Reveal, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { StopChoices } from "./CliffMoment";
import { useAction } from "./lib";

/**
 * 2.21: a skippable 60-90 s genre moment. The host mounts it only after a sitting of 10+ minutes;
 * passing `sittingMinutes` under 10 renders nothing. `sessionStart` is the position the sitting began at.
 */
export function WrapUpMoment(props: FeatureProps & { sittingMinutes?: number; sessionStart?: number }) {
  if (props.sittingMinutes !== undefined && props.sittingMinutes < 10) return null;
  return <WrapUp {...props} />;
}

function WrapUp({ bookId, position, language, onClose, sessionStart }: FeatureProps & { sessionStart?: number }) {
  const state = useLoad(() => readingApi.wrapup(bookId, position, language, sessionStart), [bookId]);
  return (
    <div className="space-y-4">
      <Kicker decode>Before you go · skippable</Kicker>
      <Loaded state={state} label="thinking over the pages you just read…">
        {(w) => <Body bookId={bookId} w={w} onClose={onClose} />}
      </Loaded>
      <Button tone="quiet" onClick={onClose}>Skip</Button>
    </div>
  );
}

function Body({ bookId, w, onClose }: { bookId: string; w: Wrapup; onClose: () => void }) {
  const [answer, setAnswer] = useState("");
  const call = useAction<{ message: string }>();
  if (!w.kind) return <p className="font-serif text-ivory-3 italic">{w.message ?? "Nothing to ask this time."}</p>;
  const send = (v: string) => {
    if (!v.trim() || call.busy) return;
    setAnswer(v);
    void call.run(() => readingApi.wrapupAnswer(bookId, w.kind!, v, w.position ?? 0, w.chapter));
  };
  return (
    <div className="space-y-4">
      <h3 className="font-serif text-2xl leading-snug text-ivory">{w.prompt}</h3>
      {w.situation && <p className="font-serif text-ivory-2">{w.situation}</p>}
      {w.claim && <p className="font-serif text-ivory-2">{w.claim}</p>}
      {!call.data &&
        (w.options?.length ? (
          <div className="space-y-2">
            {w.options.map((o, i) => (
              <Card key={o} i={i} onClick={() => send(o)}>
                <span className="font-serif text-[16px] text-ivory">{w.kind === "line_that_stayed" ? `“${o}”` : o}</span>
              </Card>
            ))}
          </div>
        ) : w.kind === "mind_shift" ? (
          <div className="flex justify-between">
            {Array.from({ length: 11 }, (_, i) => (
              <button key={i} onClick={() => send(String(i))} className="h-8 w-8 rounded-full border border-line-2 font-mono text-xs text-ivory-2 hover:border-maroon-3 hover:text-ivory">{i}</button>
            ))}
          </div>
        ) : (
          <>
            <Field value={answer} onChange={setAnswer} onSubmit={() => send(answer)} placeholder={w.kind === "name_chapter" ? "Your title for this chapter" : "Your answer"} />
            <Button tone="wax" disabled={!answer.trim() || call.busy} onClick={() => send(answer)}>Keep</Button>
          </>
        ))}
      {call.error && <ErrorLine onRetry={() => send(answer)}>{call.error}</ErrorLine>}
      <Reveal show={!!call.data}>
        <Card tone="yours">
          <p className="font-serif text-maroon-3 italic">{answer}</p>
          <p className="mt-1 text-sm text-ivory-2">{call.data?.message}</p>
        </Card>
      </Reveal>
      {w.stop_or_more && <StopChoices data={w.stop_or_more} onStop={onClose} onOneMore={onClose} />}
    </div>
  );
}
