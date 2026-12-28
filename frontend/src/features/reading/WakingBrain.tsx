import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { errorText } from "@/lib/api";
import { readingApi, type BrainProgress } from "@/lib/api-reading";
import { Count } from "@/ui/fx";
import { Button, ErrorLine, Kicker, cx } from "../kit";
import { softSpring } from "@/ui/kit";

/** 1.8: the book's thread being spun. Unnamed knots only, so nothing can spoil. */
export function WakingBrain({ bookId, onRead }: { bookId: string; onRead?: () => void }) {
  const [p, setP] = useState<BrainProgress | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: number;
    setError("");
    const tick = async (first: boolean) => {
      try {
        const r = first ? await readingApi.wakeBrain(bookId) : await readingApi.brainProgress(bookId);
        if (!alive) return;
        setP(r);
        if (r.status === "building") timer = window.setTimeout(() => void tick(false), 2000);
      } catch (e) {
        if (alive) setError(errorText(e));
      }
    };
    void tick(true);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [bookId, tries]);
  const knots = p?.silhouettes ?? [];
  const total = Math.max(p?.chapters_total ?? 1, 1);
  const first = knots.length ? Math.min(...knots.map((k) => k.chapter)) : 0;
  const stacked: Record<number, number> = {};
  return (
    <div className="space-y-3">
      <Kicker decode>{p?.status === "done" ? "The Story map is awake" : "Reading ahead of you"}</Kicker>
      <div className="relative h-24" aria-hidden>
        <div className="absolute inset-x-0 top-1/2 h-px bg-line-2" />
        <motion.div className="absolute top-1/2 left-0 h-px bg-ivory-2" animate={{ width: `${Math.round((p?.fraction ?? 0) * 100)}%` }} transition={softSpring} />
        {knots.map((k, i) => {
          const slot = (stacked[k.chapter] = (stacked[k.chapter] ?? 0) + 1);
          const x = Math.min(((k.chapter - first + 0.5) / total) * 100, 97);
          const y = 50 + (slot % 2 ? -1 : 1) * Math.ceil(slot / 2) * 9;
          return <motion.span key={`${k.kind}-${i}`} title={k.kind} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cx("absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 border border-ivory-2 bg-room-2", k.kind === "person" ? "rounded-full" : k.kind === "place" ? "rounded-[2px]" : "rotate-45")} style={{ left: `${x}%`, top: `${Math.max(6, Math.min(94, y))}%` }} />;
        })}
      </div>
      <p className="readout text-[10px]">
        ● <Count value={p?.counts.people ?? 0} /> PEOPLE · ■ <Count value={p?.counts.places ?? 0} /> PLACES · ◆ <Count value={p?.counts.threads ?? 0} /> QUESTIONS · {p?.chapters_done ?? 0}/{p?.chapters_total ?? "…"} CHAPTERS
      </p>
      {(error || p?.status === "error") && <ErrorLine onRetry={() => setTries((t) => t + 1)}>{error || p?.error}</ErrorLine>}
      {onRead && <Button tone="wax" onClick={onRead}>Start reading now</Button>}
    </div>
  );
}
