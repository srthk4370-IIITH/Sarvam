"use client";

import { AnimatePresence, motion } from "motion/react";
import { Users } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type ScenePeople } from "@/lib/api-fiction";
import { Dots, ErrorNote, ease } from "@/components/ui";
import { INK } from "./instrument";

/**
 * F7 Who's in this scene: button only (autonomy). Shows the 2-4 people taking part on this page,
 * what they're doing, and who is only mentioned. Mount in the Brain/people panel or the `/` bar.
 */
export function SceneCast({ bookId, chapter, page }: { bookId: string; chapter: number; page: number }) {
  const [data, setData] = useState<ScenePeople | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [err, setErr] = useState("");
  const [key, setKey] = useState("");
  const here = `${chapter}:${page}`;
  const stale = key !== here;

  async function load() {
    setState("loading");
    try {
      setData(await fictionApi.scenePeople(bookId, chapter, page));
      setKey(here);
      setState("idle");
    } catch (e) {
      setErr(errorText(e));
      setState("error");
    }
  }

  return (
    <div>
      <button
        onClick={() => (data && !stale ? setData(null) : load())}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/12 px-4 py-2 text-sm text-text-2 transition hover:border-white/30 hover:text-text"
      >
        <Users size={14} /> {data && !stale ? "Hide who's here" : "Who's in this scene?"}
      </button>
      {state === "loading" && (
        <div className="py-4">
          <Dots label="Reading who's on this page…" />
        </div>
      )}
      {state === "error" && (
        <div className="mt-3">
          <ErrorNote onRetry={load}>{err}</ErrorNote>
        </div>
      )}
      <AnimatePresence initial={false}>
        {data && !stale && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.35, ease }}
            className="overflow-hidden"
          >
            <ul className="mt-4 space-y-2">
              {data.present.map((p, i) => (
                <motion.li
                  key={p.name}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.06, duration: 0.35, ease }}
                  className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5"
                >
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: INK.people }} />
                  <div className="min-w-0">
                    <div className="font-serif text-base text-text">{p.name}</div>
                    {p.doing && <div className="text-xs text-text-2">{p.doing}</div>}
                  </div>
                </motion.li>
              ))}
              {!data.present.length && <li className="text-sm text-text-3">No one you&apos;ve met takes part on this page.</li>}
            </ul>
            {data.also_mentioned.length > 0 && (
              <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">
                mentioned · {data.also_mentioned.join(" · ")}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
