import { motion } from "motion/react";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { studyApi } from "@/lib/api-study";
import { Button, Card, Empty, Field, Kicker, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Wait, useRun } from "./_shared";

export default function Anthology({ bookId, position, onJump, selection }: FeatureProps) {
  const list = useLoad(() => studyApi.anthology(bookId), [bookId]);
  const [note, setNote] = useState("");
  const [kept, setKept] = useState(false);
  const save = useRun<boolean>();
  const keep = () =>
    selection &&
    !save.busy &&
    void save.run(async () => {
      await studyApi.saveLine(bookId, Math.min(selection.position, position), position, note.trim() || undefined, selection.text);
      setKept(true);
      list.reload();
      return true;
    });
  const remove = (id: string) =>
    void save.run(async () => {
      await studyApi.deleteLine(bookId, id);
      list.reload();
      return true;
    });
  return (
    <div className="space-y-4">
      {selection && (
        <div className="space-y-2 rounded-xl border border-maroon-3/40 bg-maroon/10 p-3">
          <p className="font-serif text-[17px] text-ivory italic">{selection.text}</p>
          {kept ? (
            <motion.p initial={{ opacity: 0, scale: 1.3 }} animate={{ opacity: 1, scale: 1 }} transition={spring} className="readout text-maroon-3">
              In your anthology. It will come back one morning.
            </motion.p>
          ) : (
            <>
              <Field value={note} onChange={setNote} onSubmit={keep} placeholder="Why it hit you (optional)" />
              <Button tone="wax" disabled={save.busy} onClick={keep}>This line hit me</Button>
            </>
          )}
        </div>
      )}
      <Wait state={save} steps={["Saving…"]} />
      <Loaded state={list} label="Opening your anthology…">
        {(d) => (
          <div className="space-y-3">
            <Kicker>{`Your anthology · ${d.lines.length}`}</Kicker>
            {!d.lines.length && <Empty>Keep a line that hits you. It comes back one morning.</Empty>}
            {/* only lines inside the spoiler wall */}
            {d.lines.filter((l) => l.position <= position).map((l, i) => (
              <Card key={l.id} i={i}>
                <button onClick={() => onJump(l.position)} className="text-left font-serif text-[17px] leading-relaxed text-ivory hover:text-maroon-3">{l.line}</button>
                <div className="readout mt-2 flex items-center justify-between">
                  <span>{l.role ? `${l.role} · ` : ""}{l.chapter_title}</span>
                  <button onClick={() => remove(l.id)} aria-label="Remove from anthology" className="hover:text-ivory"><Trash2 size={12} /></button>
                </div>
                {l.note && <p className="mt-1 text-sm text-maroon-3">{l.note}</p>}
              </Card>
            ))}
          </div>
        )}
      </Loaded>
    </div>
  );
}
