"use client";

import { motion } from "motion/react";
import { Check, PenLine } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi } from "@/lib/api-fiction";
import { cx, ease } from "@/components/ui";
import { LoadState, Panel, Stat, useLoad } from "./instrument";

/**
 * F8 Name your chapter (wrap-up moment at a chapter end). The reader writes the title: no suggestion,
 * so the generation effect is real. Saved titles form "Your contents".
 */
export function NameChapter({
  bookId,
  chapter,
  position,
  originalTitle,
  onSaved,
}: {
  bookId: string;
  chapter: number;
  position: number;
  originalTitle?: string;
  onSaved?: (title: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [err, setErr] = useState("");

  async function save() {
    if (!title.trim()) return;
    setState("saving");
    try {
      await fictionApi.nameChapter(bookId, chapter, title.trim(), position);
      setState("saved");
      onSaved?.(title.trim());
    } catch (e) {
      setErr(errorText(e));
      setState("error");
    }
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-[#08090c]/80 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl">
      <div className="label mb-1">name this chapter</div>
      <p className="mb-4 text-sm text-text-2">
        In a few words, what was this chapter about for you?
        {originalTitle && <span className="text-text-3"> The book calls it “{originalTitle}”.</span>}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="flex items-center gap-2 border-b border-white/15 focus-within:border-glow/70"
      >
        <PenLine size={14} className="text-text-3" />
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (state === "saved") setState("idle");
          }}
          maxLength={80}
          placeholder="Your title"
          aria-label="Your chapter title"
          className="flex-1 bg-transparent py-2 font-serif text-lg italic text-text placeholder:text-text-3 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!title.trim() || state === "saving"}
          className={cx("rounded-full px-3 py-1 text-xs transition disabled:opacity-40", state === "saved" ? "text-glow-2" : "text-text-2 hover:text-text")}
        >
          {state === "saved" ? <Check size={14} /> : state === "saving" ? "…" : "Keep"}
        </button>
      </form>
      {state === "error" && <p className="mt-2 text-xs text-[#f1c9c2]">{err}</p>}
    </div>
  );
}

/** F8: "Your contents" page: the reader's titles beside the book's, for chapters reached. */
export function YourContents({
  bookId,
  position,
  onJump,
}: {
  bookId: string;
  position: number;
  onJump?: (chapter: number) => void;
}) {
  const { data, state, error, reload } = useLoad(() => fictionApi.contents(bookId, position), [bookId, position]);
  const rows = data?.chapters.filter((r) => r.reached) ?? [];
  return (
    <Panel
      kicker="contents"
      title="Your contents"
      readout={data && (
        <>
          <Stat n={data.named} label="named by you" own />
          <Stat n={data.reached} label="chapters reached" />
        </>
      )}
    >
      <LoadState state={state} error={error} label="Opening your contents…" what="Your contents" onRetry={reload} />
      {data && (
        <ol className="divide-y divide-white/[0.06]">
          {rows.map((r, i) => (
            <motion.li
              key={r.index}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: Math.min(i * 0.02, 0.4), duration: 0.3, ease }}
            >
              <button
                onClick={() => onJump?.(r.index)}
                className="flex w-full items-baseline gap-4 py-2.5 text-left transition hover:bg-white/[0.02]"
              >
                <span className="w-8 shrink-0 font-mono text-[10px] tabular-nums text-text-3">{String(r.index).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1">
                  {r.yours ? (
                    <span className="font-serif text-lg italic text-text">
                      <span className="mr-2 inline-block h-1.5 w-1.5 -translate-y-0.5 rounded-full bg-glow" />
                      {r.yours}
                    </span>
                  ) : (
                    <span className="font-serif text-base text-text-3">{r.original}</span>
                  )}
                  {r.yours && <span className="block font-mono text-[10px] text-text-3">{r.original}</span>}
                </span>
                {!r.finished && <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-glow-2">now</span>}
              </button>
            </motion.li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
