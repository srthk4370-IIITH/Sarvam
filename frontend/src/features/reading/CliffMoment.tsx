import { SkipForward } from "lucide-react";
import { readingApi, type StopOrMore } from "@/lib/api-reading";
import { Button, Kicker, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** Both choices always shown, one gently suggested. Never pushes bingeing. */
export function StopChoices({ data, onStop, onOneMore }: { data: StopOrMore; onStop: () => void; onOneMore: () => void }) {
  return (
    <div className="space-y-3">
      <p className="font-serif text-[17px] text-ivory">{data.message}</p>
      <div className="flex flex-wrap gap-2">
        <Button tone={data.suggest === "stop" ? "wax" : "ghost"} onClick={onStop}>Stop here</Button>
        <Button tone={data.suggest === "one_more" ? "wax" : "ghost"} onClick={onOneMore}>
          <SkipForward size={13} /> One more scene{data.one_more.minutes ? ` · ${Math.max(1, Math.round(data.one_more.minutes))} min` : ""}
        </Button>
      </div>
    </div>
  );
}

/** 2.22: at a natural stop. Both choices close the card; "one more" simply lets the reader read on. */
export function CliffMoment({ bookId, position, onClose }: FeatureProps) {
  const state = useLoad(() => readingApi.cliff(bookId, position), [bookId]);
  return (
    <div className="space-y-3">
      <Kicker decode>A natural stop</Kicker>
      <Loaded state={state} label="feeling for a good place to stop…">
        {(d) => <StopChoices data={d} onStop={onClose} onOneMore={onClose} />}
      </Loaded>
    </div>
  );
}
