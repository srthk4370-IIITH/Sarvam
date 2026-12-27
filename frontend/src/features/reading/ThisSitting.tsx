/** "This sitting": 2.3 head start, 1.12 bite meter and 2.23 heartbeat as one ring with one number. */
import { motion } from "motion/react";
import { softSpring } from "@/ui/kit";
import { Play } from "lucide-react";
import { useState } from "react";
import { readingApi } from "@/lib/api-reading";
import { Count } from "@/ui/fx";
import { Button, Card, Choice, Empty, Kicker, Loaded, useLoad } from "../kit";
import HeartbeatLine from "./HeartbeatLine";
import type { FeatureProps } from "../types";

const ENDS: Record<string, string> = { chapter_end: "the chapter's end", scene_break: "a scene break", paragraph: "a pause" };
const mins = (n: number) => Math.max(1, Math.round(n));

function Ring({ percent, minutes }: { percent: number; minutes: number }) {
  return (
    <div className="relative mx-auto h-40 w-40">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="44" fill="none" strokeWidth="6" className="stroke-white/10" />
        <motion.circle cx="50" cy="50" r="44" fill="none" strokeWidth="6" strokeLinecap="round" className="stroke-maroon-3" initial={{ pathLength: 0 }} animate={{ pathLength: Math.min(1, percent / 100) }} transition={softSpring} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-serif text-3xl text-ivory"><Count value={minutes} /> min</span>
        <span className="text-xs text-ivory-3">to the chapter's end</span>
      </div>
    </div>
  );
}

export default function ThisSitting(props: FeatureProps) {
  const { bookId, position, language, onClose } = props;
  const [minutes, setMinutes] = useState<"5" | "15" | "30">("15");
  const [mode, setMode] = useState<"read" | "listen">("read");
  const progress = useLoad(() => readingApi.progress(bookId, position), [bookId, position]);
  const plan = useLoad(() => readingApi.sitting(bookId, position, Number(minutes) as 5 | 15 | 30, mode, 0, language), [bookId, position, minutes, mode, language]);
  if (!bookId) return <Empty>Open a book and your next sitting is laid out here.</Empty>;
  return (
    <div className="space-y-5">
      <Loaded state={progress} label="counting your pages…">
        {(p) => (
          <div className="space-y-2.5">
            <Ring percent={p.chapter.percent} minutes={p.chapter.minutes_left > 0.3 ? mins(p.chapter.minutes_left) : 0} />
            <p className="readout text-center text-[10px]">
              <Count value={Math.round(p.book_percent)} />% OF THE BOOK · {p.daily.done_today}/{p.daily.chapters_per_day} CHAPTERS TODAY
            </p>
          </div>
        )}
      </Loaded>
      <div className="space-y-2">
        <Kicker>YOUR NEXT SITTING</Kicker>
        <Choice id="sit-min" value={minutes} onChange={setMinutes} options={[{ id: "5", label: "5 min" }, { id: "15", label: "15 min" }, { id: "30", label: "30 min" }]} />
        <Choice id="sit-mode" value={mode} onChange={setMode} options={[{ id: "read", label: "Read" }, { id: "listen", label: "Listen" }]} />
      </div>
      <Loaded state={plan} label="finding a good place to stop…">
        {(s) => (
          <div className="space-y-2">
            {s.steps.map((step, i) => (
              <Card key={`${step.kind}-${i}`} i={i} tone={step.kind === "read" ? "yours" : undefined}>
                <Kicker>{step.kind === "warmup" ? "WARM-UP · 30 S" : step.kind === "recall" ? "ONE THING TO RECALL" : step.kind === "read" ? mode.toUpperCase() : step.end === "knot" ? "ENDS ON A KNOT YOU TIED" : "ENDS HERE"}</Kicker>
                <p className="mt-1 font-serif text-[16px] text-ivory">
                  {step.kind === "warmup" ? step.why : step.kind === "recall" ? step.question : step.kind === "end" ? step.message : `Read on to ${ENDS[step.ends_at ?? "paragraph"]}`}
                </p>
              </Card>
            ))}
            <Button tone="wax" onClick={onClose}><Play size={13} /> Start the sitting</Button>
          </div>
        )}
      </Loaded>
      <HeartbeatLine {...props} />
    </div>
  );
}
