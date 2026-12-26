"use client";

import { AnimatePresence, motion } from "motion/react";
import { MessagesSquare, Pause, Play, Send } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type BookClub as Club } from "@/lib/api-fiction";
import { MicButton } from "@/components/reader/MicButton";
import { Dots, ErrorNote, cx, ease } from "@/components/ui";
import { Panel, useVoice } from "./instrument";

const WHO: Record<Club["turns"][number]["who"], { name: string; tag: string }> = {
  fan: { name: "The fan", tag: "loves it" },
  critic: { name: "The critic", tag: "pushes back" },
  theorist: { name: "The theorist", tag: "guesses (only guesses)" },
};

/**
 * F11 AI book club: three voices (fan, critic, theorist) talk about the part you just finished,
 * grounded only in what you've read; the theorist's guesses are dropped if the text doesn't motivate them.
 * You can join in (type or hold to talk) and they answer you. Offered after a chapter, never mid-scene.
 * Mount: chapter-end wrap-up ("After" slot) or the `/` bar. No registry id yet (suggest `book_club`).
 */
export function BookClub({
  bookId,
  chapter,
  position,
  language,
}: {
  bookId: string;
  chapter: number;
  position: number;
  language: string;
}) {
  const [club, setClub] = useState<Club | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [err, setErr] = useState("");
  const [now, setNow] = useState(-1);
  const [mine, setMine] = useState("");
  const [youSaid, setYouSaid] = useState<string | null>(null);
  const clipTurn: number[] = club ? club.turns.flatMap((t, i) => t.audios.map(() => i)) : [];
  const v = useVoice((i) => setNow(clipTurn[i] ?? -1));

  async function start(readerSays?: string) {
    setState("loading");
    v.stop();
    try {
      const c = await fictionApi.bookClub(bookId, chapter, position, language, readerSays);
      setClub(c);
      setYouSaid(readerSays ?? null);
      setState("idle");
    } catch (e) {
      setErr(errorText(e));
      setState("error");
    }
  }

  const all = club ? club.turns.flatMap((t) => t.audios) : [];

  return (
    <Panel
      kicker="book club"
      title={club ? `On ${club.chapter_title}` : "Talk it over"}
      actions={
        club && all.length > 0 ? (
          <button
            onClick={() => (v.playing ? v.stop() : v.play(all))}
            className={cx(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition",
              v.playing ? "border-glow/60 text-glow-2" : "border-white/15 text-text-2 hover:text-text",
            )}
          >
            {v.playing ? <Pause size={12} /> : <Play size={12} />} {v.playing ? "Pause" : "Listen"}
          </button>
        ) : null
      }
    >
      {!club && state !== "loading" && (
        <div className="text-center">
          <p className="mx-auto mb-4 max-w-sm text-sm text-text-2">
            Three readers who&apos;ve read exactly as far as you. One loves it, one pushes back, one makes guesses.
          </p>
          <button
            onClick={() => start()}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm text-text transition hover:border-white/35"
          >
            <MessagesSquare size={14} /> Start the club
          </button>
        </div>
      )}
      {state === "loading" && (
        <div className="py-6">
          <Dots label={youSaid === null && !club ? "Gathering the club, re-reading the chapter, finding their voices…" : "They're thinking about what you said…"} />
        </div>
      )}
      {state === "error" && <ErrorNote onRetry={() => start(youSaid ?? undefined)}>{err}</ErrorNote>}

      {club && state !== "loading" && (
        <>
          {youSaid && (
            <div className="mb-3 ml-auto max-w-[85%] rounded-2xl border border-glow/30 bg-glow/[0.06] px-4 py-2 text-sm text-glow-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em]">you · </span>
              {youSaid}
            </div>
          )}
          <ol className="space-y-3">
            {club.turns.map((t, i) => (
              <motion.li
                key={i}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.08, duration: 0.4, ease }}
                className={cx(
                  "rounded-xl border px-4 py-3 transition-colors",
                  now === i && v.playing ? "border-white/25 bg-white/[0.04]" : "border-white/[0.06] bg-white/[0.015]",
                )}
              >
                <div className="mb-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">
                  <span className="text-text-2">{WHO[t.who].name}</span> · {WHO[t.who].tag}
                  {now === i && v.playing && <span className="breathe ml-auto h-1.5 w-1.5 rounded-full bg-glow" />}
                </div>
                <p className="text-[15px] leading-relaxed text-text">{t.text}</p>
              </motion.li>
            ))}
          </ol>
          <AnimatePresence>
            {club.question_for_you && (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 font-serif text-lg italic text-text">
                {club.question_for_you}
              </motion.p>
            )}
          </AnimatePresence>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (mine.trim()) void start(mine.trim());
              setMine("");
            }}
            className="mt-3 flex items-center gap-2"
          >
            <input
              value={mine}
              onChange={(e) => setMine(e.target.value)}
              maxLength={600}
              placeholder="Join in…"
              aria-label="Your reply to the club"
              className="flex-1 rounded-full border border-white/12 bg-transparent px-4 py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
            />
            <MicButton language={language} onText={(t) => void start(t)} onError={(m) => setErr(m)} />
            <button type="submit" aria-label="Send" disabled={!mine.trim()} className="grid h-10 w-10 place-items-center rounded-full text-text-2 hover:text-text disabled:opacity-40">
              <Send size={15} />
            </button>
          </form>
        </>
      )}
    </Panel>
  );
}
