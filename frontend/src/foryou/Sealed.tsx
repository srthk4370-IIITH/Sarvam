import { motion } from "motion/react";
import { Lock } from "lucide-react";

/** Something from further into the book than you are: a wax seal, no contents. */
export function Sealed({ chapter, about }: { chapter?: number; about?: string }) {
  return (
    <div className="flex items-center gap-4">
      <motion.span
        whileHover={{ rotate: -10, scale: 1.06 }}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#b02a40,#6d1423_60%,#3a0a12)] text-ivory shadow-[0_8px_24px_-8px_rgba(176,42,64,0.9),inset_0_0_0_3px_rgba(0,0,0,0.18)]"
      >
        <Lock size={16} />
      </motion.span>
      <div className="min-w-0">
        {about && <div className="readout truncate text-[9px] uppercase">{about}</div>}
        <p className="font-serif text-[18px] leading-snug text-ivory-2 italic">
          From chapter {chapter ?? "ahead"} · opens when you get there
        </p>
      </div>
    </div>
  );
}
