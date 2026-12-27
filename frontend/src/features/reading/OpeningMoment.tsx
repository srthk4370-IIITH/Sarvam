import { motion } from "motion/react";
import { Lock, Play } from "lucide-react";
import { useState } from "react";
import { readingApi, type WhyLine } from "@/lib/api-reading";
import { Button, Card, ErrorLine, Field, Ink, Kicker, Loaded, cx, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { HoldMic, useAction, usePlayer } from "./lib";

/** "Why this book?" in the reader's own voice; it plays back on the last page. */
export function WhyThisBook({ bookId, initial }: { bookId: string; initial?: WhyLine | null }) {
  const [why, setWhy] = useState<WhyLine | null>(initial ?? null);
  const [text, setText] = useState("");
  const call = useAction<WhyLine>();
  const player = usePlayer();
  const save = async (input: { audio?: Blob; text?: string }) => {
    const r = await call.run(() => readingApi.setWhy(bookId, input));
    if (r) setWhy(r);
  };
  if (why?.text || why?.has_audio)
    return (
      <Card tone="yours">
        <span className="readout flex items-center gap-2 text-[10px]"><Lock size={11} /> WHY YOU STARTED · KEPT FOR THE LAST PAGE</span>
        {why.text && <p className="mt-1.5 font-serif text-[17px] text-ivory italic">“{why.text}”</p>}
        <div className="mt-2 flex gap-2">
          {why.has_audio && <Button tone="ghost" onClick={() => player.play([readingApi.whyAudioUrl(bookId)])}><Play size={13} /> Listen</Button>}
          <Button tone="quiet" onClick={() => setWhy(null)}>Change</Button>
        </div>
      </Card>
    );
  return (
    <div className="space-y-3">
      <Kicker>Why this book? (optional)</Kicker>
      <HoldMic label="Hold and say why you're starting it" disabled={call.busy} onAudio={(audio) => void save({ audio })} />
      <Field value={text} onChange={setText} onSubmit={() => text.trim() && void save({ text })} placeholder="A line for future you" />
      {text.trim() && <Button tone="ghost" disabled={call.busy} onClick={() => void save({ text })}>Keep it</Button>}
      {call.busy && <Ink label="keeping it safe…" />}
      {call.error && <ErrorLine>{call.error}</ErrorLine>}
      <p className="text-xs text-ivory-3">It plays back to you on the last page.</p>
    </div>
  );
}

/** 2.1: three shadowed figures from chapter 1, lit once met, then "why this book?". */
export function OpeningMoment({ bookId, book, position, onClose }: FeatureProps) {
  const state = useLoad(() => readingApi.opening(bookId, position), [bookId, position]);
  return (
    <div className="space-y-5">
      <div>
        <Kicker decode>Before you begin</Kicker>
        {book && <h3 className="mt-1 font-serif text-3xl leading-tight text-ivory">{book.title}</h3>}
      </div>
      <Loaded state={state} label="looking into the first chapter…">
        {(o) => (
          <div className="space-y-5">
            {o.silhouettes.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {/* the model sometimes names the same person twice: show each person once */}
                {o.silhouettes.filter((s, i, all) => all.findIndex((t) => (t.name || t.hint).toLowerCase() === (s.name || s.hint).toLowerCase()) === i).map((s, i) => (
                  <motion.div key={s.index} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.15 + i * 0.18 }} className={cx("relative flex min-h-40 flex-col justify-end overflow-hidden rounded-xl border p-2.5", s.lit ? "border-ivory-3/40 bg-white/[0.04]" : "border-line bg-black/40")}>
                    <motion.div aria-hidden className={cx("absolute inset-x-5 top-4 flex flex-col items-center", !s.lit && "blur-[3px]")} animate={s.lit ? { opacity: 0.7 } : { opacity: [0.18, 0.34, 0.18] }} transition={s.lit ? undefined : { duration: 4, repeat: Infinity, delay: i }}>
                      <span className="h-7 w-7 rounded-full bg-ivory/50" />
                      <span className="mt-1 h-10 w-12 rounded-t-full bg-ivory/40" />
                    </motion.div>
                    <span className="readout relative text-[11px] capitalize">{s.kind}</span>
                    <span className={cx("relative font-serif leading-tight", s.lit ? "text-lg text-ivory" : "text-sm text-ivory-2 italic")}>{s.lit ? s.name : s.hint}</span>
                    {s.lit && s.note && <span className="relative mt-1 text-[11px] text-ivory-3">{s.note}</span>}
                  </motion.div>
                ))}
              </div>
            )}
            {o.message && <p className="font-serif text-ivory-3 italic">{o.message}</p>}
            <WhyThisBook bookId={bookId} initial={o.why} />
          </div>
        )}
      </Loaded>
      <Button tone="wax" onClick={onClose}>Begin</Button>
    </div>
  );
}
