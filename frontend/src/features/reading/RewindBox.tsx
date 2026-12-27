import { ArrowLeft, CornerUpLeft } from "lucide-react";
import { useState } from "react";
import { readingApi, type Rewind } from "@/lib/api-reading";
import { Button, Card, Empty, ErrorLine, Field, Ink, Kicker, Reveal } from "../kit";
import type { FeatureProps } from "../types";
import { useAction } from "./lib";

/** 2.14: "go back to when…" among pages already read, with a way back. */
export default function RewindBox({ bookId, position, onJump }: FeatureProps) {
  const [query, setQuery] = useState("");
  const [back, setBack] = useState<number | null>(null);
  const call = useAction<Rewind>();
  if (!bookId) return <Empty>Open a book; anything you have read can be found again.</Empty>;
  const find = () => query.trim() && void call.run(() => readingApi.rewind(bookId, query, position));
  const r = call.busy ? null : call.data;
  return (
    <div className="space-y-4">
      <Field autoFocus value={query} onChange={setQuery} onSubmit={find} placeholder="Go back to when…" />
      <Button tone="ghost" disabled={!query.trim() || call.busy} onClick={find}>Find it</Button>
      {call.busy && <Ink label="leafing back through your pages…" />}
      {call.error && <ErrorLine onRetry={find}>{call.error}</ErrorLine>}
      {r && (r.found && r.position !== undefined ? (
        <Reveal show>
          <Card onClick={() => (setBack(r.back_to?.position ?? position), onJump(r.position!))}>
            <span className="readout flex items-center gap-2 text-[10px]">
              <CornerUpLeft size={12} /> {r.chapter_title} {r.confidence === "low" && "· A GUESS"}
            </span>
            {r.quote && <span className="mt-1.5 block font-serif text-[16px] text-ivory-2 italic">“{r.quote}”</span>}
          </Card>
        </Reveal>
      ) : (
        <p className="font-serif text-ivory-2">{r.message}</p>
      ))}
      {back !== null && (
        <Button tone="wax" onClick={() => (onJump(back), setBack(null))}>
          <ArrowLeft size={13} /> Back to where you were
        </Button>
      )}
      {!r && !call.busy && <Kicker>ONLY SEARCHES WHAT YOU HAVE READ</Kicker>}
    </div>
  );
}
