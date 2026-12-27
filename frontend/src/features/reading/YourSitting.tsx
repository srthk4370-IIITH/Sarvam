/** 2.3 head start + 1.12 bite meter + your next sitting, as one desk card. */
import { motion } from "motion/react";
import { Play } from "lucide-react";
import { useEffect, useState } from "react";
import { readingApi, type Bites } from "@/lib/api-reading";
import { Count } from "@/ui/fx";
import { Button, Card, Choice, Empty, Kicker, Loaded, useLoad } from "../kit";
import { softSpring } from "@/ui/kit";
import type { FeatureProps } from "../types";

const ENDS: Record<string, string> = { chapter_end: "the chapter's end", scene_break: "a scene break", paragraph: "a pause" };
const mins = (n: number) => Math.max(1, Math.round(n));

/** 1.12: "4 min to the chapter's end", for the reader's footer. */
export function BiteMeter({ bookId, position, minutes = 15 }: { bookId: string; position: number; minutes?: number }) {
  const [b, setB] = useState<Bites | null>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => readingApi.bites(bookId, position, minutes).then((r) => alive && setB(r)).catch(() => {}), 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [bookId, position, minutes]);
  const nb = b?.next_break;
  if (!nb) return null;
  return <span className="readout text-[10px]" title={`Ends in ${nb.end_chapter_title}`}>{mins(nb.minutes)} MIN TO {ENDS[nb.ends_at].toUpperCase()}</span>;
}

function Bar({ percent }: { percent: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
      <motion.div className="h-full rounded-full bg-maroon-3" initial={{ width: 0 }} animate={{ width: `${Math.min(100, percent)}%` }} transition={softSpring} />
    </div>
  );
}

export default function YourSitting({ bookId, position, language, onClose }: FeatureProps) {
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
            <h3 className="font-serif text-2xl leading-tight text-ivory">{p.next_goal}</h3>
            <Bar percent={p.chapter.percent} />
            <p className="readout text-[10px]">
              <Count value={Math.round(p.book_percent)} />% OF THE BOOK · <Count value={p.endowed.people_met} /> PEOPLE MET · <Count value={p.endowed.questions_open} /> OPEN QUESTIONS · {p.daily.done_today}/{p.daily.chapters_per_day} CHAPTERS TODAY
            </p>
          </div>
        )}
      </Loaded>
      <BiteMeter bookId={bookId} position={position} minutes={Number(minutes)} />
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
                  {step.kind === "warmup" ? step.why : step.kind === "recall" ? step.question : step.kind === "end" ? step.message : `${step.pages ?? 0} pages to ${ENDS[step.ends_at ?? "paragraph"]}, about ${mins(step.est_minutes ?? 0)} min`}
                </p>
              </Card>
            ))}
            <Button tone="wax" onClick={onClose}><Play size={13} /> Start the sitting</Button>
          </div>
        )}
      </Loaded>
    </div>
  );
}
