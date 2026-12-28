import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import { countParts, useBrainCount } from "./useBrainCount";

/** R19: the Brain growing as you read. */
export function BrainCounter({ bookId, position, chapter }: { bookId: string; position: number; chapter: number }) {
  const count = useBrainCount(bookId, position);
  const parts = count ? countParts(count).filter((p) => p.n > 0).slice(0, 3) : [];
  if (!parts.length) return null;
  return (
    <Link to={`/read/${bookId}/brain`} title={`The Story map at chapter ${chapter}`} className="readout inline-flex items-center gap-2 hover:text-ivory max-sm:absolute max-sm:bottom-full max-sm:left-1/2 max-sm:mb-1 max-sm:-translate-x-1/2 max-sm:rounded-full max-sm:border max-sm:border-line-2 max-sm:bg-room-2 max-sm:px-3 max-sm:py-0.5 max-sm:whitespace-nowrap">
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
