import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { Link } from "react-router";
import { t, useT } from "@/i18n";
import { Count } from "@/ui/fx";
import { Button, spring } from "@/ui/kit";
import { Skel } from "./Skel";
import { countParts, useBrainCount } from "./useBrainCount";

type Props = { bookId: string; position: number; open: boolean; onClose: () => void };

/** R19: after the first chapter, what you now carry. */
export function BrainReveal(p: Props) {
  return <AnimatePresence>{p.open && <Reveal {...p} />}</AnimatePresence>;
}

function Reveal({ bookId, position, onClose }: Props) {
  const count = useBrainCount(bookId, position);
  useT();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <motion.div role="dialog" aria-modal="true" aria-label={t("brain.yours", "Your Story map")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6 backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ y: 40, scale: 0.95 }} animate={{ y: 0, scale: 1 }} transition={spring} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl border border-maroon-3/30 bg-room-2 p-7">
        <div className="readout text-maroon-3">{t("brain.woke", "YOUR STORY MAP JUST WOKE UP")}</div>
        <p className="mt-2 font-serif text-3xl text-ivory">{t("brain.carry", "This is what you carry so far.")}</p>
        {!count ? (
          <Skel className="mt-6" />
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-5">
            {countParts(count).map((x, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.2 + i * 0.15 }} className="border-l border-maroon-3/40 pl-3">
                <Count value={x.n} className="block font-mono text-4xl text-ivory" />
                <span className="readout">{x.label.toUpperCase()}</span>
              </motion.div>
            ))}
          </div>
        )}
        <div className="mt-7 flex items-center gap-4">
          <Button tone="wax" autoFocus onClick={onClose}>{t("brain.keep_reading", "Keep reading")}</Button>
          <Link to={`/read/${bookId}/brain`} className="text-sm text-ivory-2 underline hover:text-ivory">{t("brain.open", "Open the Story map")}</Link>
        </div>
      </motion.div>
    </motion.div>
  );
}
