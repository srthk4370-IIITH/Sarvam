import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import { countParts, useBrainCount } from "./useBrainCount";

/** R19: the Brain growing as you read. */
export function BrainCounter({ bookId, position, chapter }: { bookId: string; position: number; chapter: number }) {
  const count = useBrainCount(bookId, position);
  const parts = count ? countParts(count).filter((p) => p.n > 0).slice(0, 3) : [];
  if (!parts.length) return null;
  return (
    <Link to={`/read/${bookId}/brain`} title={`The Brain at chapter ${chapter}`} className="readout inline-flex items-center gap-2 hover:text-ivory">
      {parts.map((p) => (
        <span key={p.label.slice(0, 3)} className="inline-flex gap-1">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={p.n} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} className="text-ivory">
              {p.n}
            </motion.span>
          </AnimatePresence>
          {p.label.toUpperCase()}
        </span>
      ))}
    </Link>
  );
}
