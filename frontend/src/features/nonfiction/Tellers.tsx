import { motion } from "motion/react";
import { getTellers, type Tellers as Frames } from "@/lib/api-genre";
import type { FeatureProps } from "../types";
import { Empty, Kicker, Loaded, cx, spring, useLoad } from "../kit";

export default function Tellers({ bookId, chapter, page }: FeatureProps) {
  const state = useLoad(() => getTellers(bookId, chapter, page), [bookId, chapter, page]);
  return (
    <Loaded state={state} label="following the thread of who tells whom…">
      {(d) => (d.stack.length ? <Frame d={d} /> : <Empty>No one is telling a tale to anyone here. When a story opens inside the story, the thread nests.</Empty>)}
    </Loaded>
  );
}

/** Outermost teller first; each inner telling sits inside the one before. */
function nest(stack: Frames["stack"], i: number): React.ReactNode {
  const f = stack[i];
  if (!f) return null;
  const inner = i === stack.length - 1;
  return (
    <motion.div initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ ...spring, delay: i * 0.12 }} className={cx("rounded-l-2xl border-y border-l py-3 pl-4", inner ? "border-maroon-3/60 bg-maroon/10" : "border-line-2")}>
      <p className={cx("pr-3 font-serif leading-snug", inner ? "text-xl text-ivory" : "text-[16px] text-ivory-2")}>
        {f.teller} <span className="text-ivory-3 italic">is telling</span> {f.listener}
      </p>
      {inner ? <p className="readout mt-1 text-maroon-3">the voice you are hearing now</p> : <div className="mt-3">{nest(stack, i + 1)}</div>}
    </motion.div>
  );
}

function Frame({ d }: { d: Frames }) {
  const deepest = Math.max(...d.passage_layers.map((p) => p.depth), 1);
  return (
    <div className="space-y-4">
      <Kicker>{`Who is telling this · ${d.stack.length} ${d.stack.length === 1 ? "layer" : "layers"} deep`}</Kicker>
      {nest(d.stack, 0)}
      {d.passage_layers.length > 1 && (
        <div>
          <Kicker>Down this page</Kicker>
          <svg viewBox={`0 0 100 ${d.passage_layers.length * 10}`} preserveAspectRatio="none" className="mt-2 h-24 w-full text-ivory-2" role="img" aria-label="How deep the telling goes, passage by passage">
            <motion.path
              d={d.passage_layers.map((p, i) => `${i ? "L" : "M"}${4 + (p.depth / deepest) * 92},${i * 10} L${4 + (p.depth / deepest) * 92},${i * 10 + 10}`).join(" ")}
              fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2 }}
            />
          </svg>
          <div className="readout flex justify-between text-[10px]"><span>outer</span><span>deeper inside</span></div>
        </div>
      )}
    </div>
  );
}
