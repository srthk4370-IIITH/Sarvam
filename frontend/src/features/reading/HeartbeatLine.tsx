import { motion } from "motion/react";
import { readingApi } from "@/lib/api-reading";
import { BookQuote, Button, Empty, Kicker, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";

const W = 320;
const H = 80;

/** 2.23: the tension line of today's pages, with the peak to replay. */
export default function HeartbeatLine({ bookId, position, onJump }: FeatureProps) {
  const state = useLoad(() => readingApi.heartbeat(bookId), [bookId, position]);
  if (!bookId) return <Empty>Read a few pages and their pulse draws itself here.</Empty>;
  return (
    <Loaded state={state} label="taking the pulse of today's pages…">
      {(d) => {
        const pts = d.points.filter((p) => p.position <= position);
        if (!pts.length) return <Empty>{d.message ?? "Nothing read today yet. The line starts with your first page."}</Empty>;
        const x = (i: number) => (i / Math.max(pts.length - 1, 1)) * (W - 8) + 4;
        const y = (t: number) => H - 8 - t * (H - 16);
        const peak = d.peak && d.peak.position <= position ? d.peak : null;
        const at = peak ? pts.findIndex((p) => p.position === peak.position) : -1;
        return (
          <div className="space-y-3">
            <Kicker>TODAY'S HEARTBEAT</Kicker>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Tension across today's pages">
              <motion.path d={pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.tension)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={1.2} className="text-ivory-2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: "easeInOut" }} />
              {at >= 0 && <motion.circle cx={x(at)} cy={y(pts[at].tension)} r={4} className="fill-maroon-3" animate={{ scale: [1, 1.5, 1] }} transition={{ duration: 1.1, repeat: Infinity }} style={{ transformBox: "fill-box", transformOrigin: "center" }} />}
            </svg>
            {peak && (
              <>
                <Kicker>{`PEAK · ${peak.chapter_title.toUpperCase()}`}</Kicker>
                {peak.line && <BookQuote text={peak.line} />}
                <Button tone="ghost" onClick={() => onJump(peak.position)}>Go back to it</Button>
              </>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}
