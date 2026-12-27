import { AnimatePresence, motion } from "motion/react";
import { Heart } from "lucide-react";
import { useState } from "react";
import { loadError, type FavKind } from "@/lib/api-foryou";
import { cx, useNote } from "@/ui/kit";
import { toggleFavourite, useFavourites } from "./favStore";

export type FavouriteButtonProps = {
  kind: FavKind;
  refId: string;
  bookId?: string;
  workId?: string;
  chapter?: number;
  text?: string;
  title?: string;
  /** icon size in pixels */
  size?: number;
};

/** A heart that keeps a line, page, post, comment or message. */
export function FavouriteButton({ kind, refId, bookId, workId, chapter, text, title, size = 16 }: FavouriteButtonProps) {
  const { items } = useFavourites();
  const note = useNote();
  const [burst, setBurst] = useState(0);
  const on = !!items?.some((f) => f.kind === kind && f.ref === refId);

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.8 }}
      aria-pressed={on}
      aria-label={on ? "Remove from favourites" : "Add to favourites"}
      title={on ? "Kept in your favourites" : "Keep this"}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (!on) setBurst((n) => n + 1);
        else setBurst(0);
        toggleFavourite({ kind, ref: refId, book_id: bookId, work_id: workId, chapter, text, title }).catch((x) => {
          setBurst(0);
          note(loadError(x, "Couldn't save that favourite."));
        });
      }}
      className={cx("relative inline-grid shrink-0 place-items-center rounded-full p-1.5 transition-colors", on ? "text-maroon-3" : "text-ivory-3 hover:text-ivory")}
    >
      <motion.span key={on ? "on" : "off"} initial={on && burst ? { scale: 0.3 } : false} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 12 }} className="grid">
        <Heart size={size} fill={on ? "currentColor" : "none"} />
      </motion.span>
      <AnimatePresence>
        {on && burst > 0 && (
          <span key={burst} aria-hidden className="pointer-events-none absolute inset-0">
            <motion.span className="absolute inset-0 rounded-full border border-maroon-3" initial={{ scale: 0.4, opacity: 0.9 }} animate={{ scale: 1.7, opacity: 0 }} transition={{ duration: 0.55 }} />
            {Array.from({ length: 8 }, (_, i) => (
              <motion.span
                key={i}
                className="absolute top-1/2 left-1/2 -mt-0.5 -ml-0.5 h-1 w-1 rounded-full bg-maroon-3"
                initial={{ x: 0, y: 0, opacity: 1 }}
                animate={{ x: Math.cos((i * Math.PI) / 4) * size * 1.3, y: Math.sin((i * Math.PI) / 4) * size * 1.3, opacity: 0, scale: 0.4 }}
                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              />
            ))}
          </span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

export default FavouriteButton;
