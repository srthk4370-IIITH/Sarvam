import { motion } from "motion/react";
import { PenLine } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi } from "@/lib/api-fiction";
import { Count } from "@/ui/fx";
import { Block, Button, ErrorLine, Field, Kicker, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** F8: your own chapter titles (never suggested) form your contents page. */
export default function ChapterNaming({ bookId, position, chapter, onJump }: FeatureProps) {
  const state = useLoad(() => fictionApi.contents(bookId, position), [bookId, position]);
  const [editing, setEditing] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  return (
    <Loaded state={state} label="opening your contents…">
      {(d) => {
        const rows = d.chapters.filter((r) => r.reached);
        const current = rows.find((r) => r.index === chapter);
        const target = editing ?? (current && !current.yours ? chapter : null);
        const row = rows.find((r) => r.index === target);
        async function save() {
          if (!row || !title.trim() || busy) return;
          setBusy(true);
          setErr("");
          try {
            await fictionApi.nameChapter(bookId, row.index, title.trim(), position);
            state.setData({ ...d, named: d.named + (row.yours ? 0 : 1), chapters: d.chapters.map((c) => (c.index === row.index ? { ...c, yours: title.trim() } : c)) });
            setTitle("");
            setEditing(null);
          } catch (e) {
            setErr(errorText(e));
          } finally {
            setBusy(false);
          }
        }
        return (
          <Block
            kicker="YOUR CONTENTS"
            title="The book, in your words"
            aside={
              <div className="text-right">
                <Count value={d.named} className="font-mono text-2xl text-maroon-3" />
                <Kicker>{`named of ${d.reached}`}</Kicker>
              </div>
            }
          >
            {row && (
              <motion.div key={row.index} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="space-y-2 rounded-xl border border-maroon-3/40 bg-maroon/10 p-3">
                <p className="font-serif text-[15px] text-ivory-2">
                  Chapter {row.index}. In a few words, what was it about for you?
                </p>
                <Field value={title} onChange={setTitle} placeholder="Your title" onSubmit={() => void save()} />
                <Button tone="wax" disabled={!title.trim() || busy} onClick={() => void save()}>
                  Keep
                </Button>
                {err && <ErrorLine onRetry={() => void save()}>{err}</ErrorLine>}
              </motion.div>
            )}
            <ol className="divide-y divide-line">
              {rows.map((r, i) => (
                <motion.li key={r.index} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 10) * 0.04 }} className="flex items-center gap-3 py-2.5">
                  <span className="readout">{String(r.index).padStart(2, "0")}</span>
                  <button
                    onClick={() => onJump(r.start)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className={`block font-serif ${r.yours ? "text-lg text-ivory" : "text-[15px] text-ivory-3"}`}>{r.yours ?? r.original}</span>
                    {r.yours && <span className="block text-xs text-ivory-3">{r.original}</span>}
                  </button>
                  {!r.finished && <span className="readout text-maroon-3">NOW</span>}
                  <button
                    aria-label={`Name chapter ${r.index}`}
                    onClick={() => {
                      setEditing(r.index);
                      setTitle(r.yours ?? "");
                    }}
                    className="text-ivory-3 hover:text-ivory"
                  >
                    <PenLine size={13} />
                  </button>
                </motion.li>
              ))}
            </ol>
          </Block>
        );
      }}
    </Loaded>
  );
}
