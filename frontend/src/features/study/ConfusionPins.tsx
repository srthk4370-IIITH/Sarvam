import { motion } from "motion/react";
import { useState } from "react";
import { studyApi, type ConfusionPin, type Confusions } from "@/lib/api-study";
import { BookQuote, Button, Card, Empty, Field, Kicker, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Wait, useRun } from "./_shared";

export default function ConfusionPins({ bookId, position, onJump, selection }: FeatureProps) {
  const list = useLoad<Confusions>(() => studyApi.confusions(bookId, position), [bookId, position]);
  const [note, setNote] = useState("");
  const [pinned, setPinned] = useState(false);
  const save = useRun<boolean>();
  const clip = (t: string) => (t.length > 240 ? `${t.slice(0, 240)}…` : t);

  const pin = () =>
    selection &&
    !save.busy &&
    void save.run(async () => {
      await studyApi.confuse(bookId, Math.min(selection.position, position), note.trim() || undefined);
      setPinned(true);
      list.reload();
      return true;
    });
  const act = (p: ConfusionPin, action: "seen" | "resolve" | "reopen" | "delete") =>
    void save.run(async () => {
      await studyApi.actConfusion(bookId, p.id, action);
      list.reload();
      return true;
    });

  return (
    <div className="space-y-4">
      {selection && !pinned && (
        <div className="space-y-2 rounded-xl border border-maroon-3/40 bg-maroon/10 p-3">
          <p className="font-serif text-[15px] text-ivory italic">{clip(selection.text)}</p>
          <Field value={note} onChange={setNote} onSubmit={pin} placeholder="What's confusing? (optional)" />
          <Button tone="wax" disabled={save.busy} onClick={pin}>?? Pin it</Button>
        </div>
      )}
      {pinned && (
        <motion.p initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring} className="font-serif text-lg text-maroon-3">
          ?? Pinned. We'll watch for the answer.
        </motion.p>
      )}
      <Wait state={save} steps={["Saving…"]} />
      <Loaded state={list} label="Checking whether later pages cleared things up…">
        {(d) => (
          <div className="space-y-3">
            <Kicker>{`Still foggy · ${d.open} open · ${d.resolved} cleared`}</Kicker>
            {!d.pins.length && <Empty>Pin ?? on a line that loses you. Often the book explains it a few pages on.</Empty>}
            {[...d.pins]
              .sort((a, b) => Number(b.resurface) - Number(a.resurface) || b.created - a.created)
              .map((p, i) => (
                <Card key={p.id} i={i} tone={p.status === "open" ? "yours" : undefined}>
                  <div className="space-y-2">
                    <div className="readout flex justify-between">
                      <span>{p.status === "open" ? "Waiting for the book" : p.resolved_by?.by_reader ? "You cleared this" : "The book cleared this up"}</span>
                      {p.resurface && <span className="text-maroon-3">back for you</span>}
                    </div>
                    {p.note && <p className="text-sm text-ivory">{p.note}</p>}
                    <BookQuote text={clip(p.text)} position={p.position} onJump={onJump} />
                    {p.status === "resolved" && p.resolved_by?.text && <BookQuote label="EXPLAINED HERE" text={p.resolved_by.text} position={p.resolved_by.position} onJump={onJump} />}
                    <div className="flex flex-wrap gap-1">
                      {p.status === "resolved" && !p.seen_resolution && <Button tone="quiet" onClick={() => act(p, "seen")}>Got it</Button>}
                      {p.status === "open" && <Button tone="quiet" onClick={() => act(p, "resolve")}>It makes sense now</Button>}
                      {p.status === "resolved" && <Button tone="quiet" onClick={() => act(p, "reopen")}>Still confused</Button>}
                      <Button tone="quiet" onClick={() => act(p, "delete")}>Remove</Button>
                    </div>
                  </div>
                </Card>
              ))}
          </div>
        )}
      </Loaded>
    </div>
  );
}
