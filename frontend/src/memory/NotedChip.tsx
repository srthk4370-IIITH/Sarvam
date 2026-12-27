import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { memoryApi, type Fact } from "@/lib/api-memory";
import { useT } from "@/i18n";

const SHOW_MS = 9000;

/** "Noted: … Undo" after the app learns something from what the reader said. */
export function NotedChip() {
  const t = useT();
  const [queue, setQueue] = useState<Fact[]>([]);
  const [failed, setFailed] = useState(false);
  const fact = queue[0];

  useEffect(() => {
    const on = (e: Event) => {
      const facts = (e as CustomEvent<{ facts?: Fact[] }>).detail?.facts ?? [];
      setQueue((q) => [...q, ...facts]);
    };
    addEventListener("bb:noted", on);
    return () => removeEventListener("bb:noted", on);
  }, []);

  useEffect(() => {
    if (!fact) return;
    setFailed(false);
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => clearTimeout(timer);
  }, [fact]);

  const undo = () => {
    if (!fact) return;
    memoryApi
      .remove(fact.id)
      .then(() => setQueue((q) => q.filter((f) => f.id !== fact.id)))
      .catch(() => setFailed(true));
  };

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex justify-center px-4">
      <AnimatePresence mode="wait">
        {fact && (
          <motion.div
            key={fact.id}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="pointer-events-auto flex max-w-full items-center gap-3 rounded-full border border-current/20 bg-[#241c16] py-2 pr-2 pl-4 text-sm text-[#f3ead8] shadow-lg"
          >
            <span className="truncate">
              {failed ? t("memory.undo_failed", "Couldn't undo. Try again.") : `${t("memory.noted", "Noted")}: ${fact.label} · ${fact.value}`}
            </span>
            <button type="button" onClick={undo} className="shrink-0 rounded-full bg-[#f3ead8] px-3 py-1 font-medium text-[#241c16]">
              {t("common.undo", "Undo")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
