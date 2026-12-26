"use client";

import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { errorText, isComingSoon, todayApi, type BookSummary, type TodayEpisode, type TodayItem } from "@/lib/api";
import { VoiceQueue } from "@/lib/sound";
import { Button, ComingSoon, Dots, ErrorNote, cx, ease } from "@/components/ui";
import { MicButton } from "@/components/reader/MicButton";

/** Today: a 3-5 minute audio episode across your books, plus one recall question. Plays only when tapped. */
export function TodayCard({
  books,
  positions,
  language,
}: {
  books: BookSummary[];
  positions: Record<string, number>;
  language: string;
}) {
  const [episode, setEpisode] = useState<TodayEpisode | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "soon" | "error">("idle");
  const [err, setErr] = useState("");
  const [playing, setPlaying] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const voice = useMemo(() => new VoiceQueue(), []);

  useEffect(() => {
    voice.subscribe(setPlaying);
    return () => voice.stop();
  }, [voice]);

  const started = books.filter((b) => positions[b.id] !== undefined);

  async function play() {
    if (playing) {
      voice.stop();
      return;
    }
    if (episode) {
      voice.play(episode.audios);
      return;
    }
    setState("loading");
    setErr("");
    try {
      const ep = await todayApi.episode(
        started.map((b) => ({ book_id: b.id, position: positions[b.id] })),
        language,
      );
      setEpisode(ep);
      setState("idle");
      if (ep.audios?.length) voice.play(ep.audios);
    } catch (e) {
      if (isComingSoon(e)) setState("soon");
      else {
        setErr(errorText(e));
        setState("error");
      }
    }
  }

  if (!started.length) return null;
  const titles = started.map((b) => b.title);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, ease, delay: 0.3 }}
      className="relative mb-20 overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-white/[0.04] to-transparent p-6 sm:p-8"
      aria-label="Today's episode"
    >
      <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-glow/10 blur-3xl" />
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <button
          onClick={play}
          disabled={state === "loading"}
          aria-label={playing ? "Pause today's episode" : "Play today's episode"}
          className={cx(
            "relative grid h-16 w-16 shrink-0 place-items-center rounded-full border transition",
            playing ? "border-glow bg-glow text-ink" : "border-glow/40 text-glow hover:bg-glow/10",
          )}
        >
          {playing && <span className="absolute inset-0 animate-ping rounded-full border border-glow/40" />}
          {state === "loading" ? (
            <span className="breathe h-2 w-2 rounded-full bg-glow" />
          ) : playing ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={20} fill="currentColor" className="ml-0.5" />
          )}
        </button>
        <div className="flex-1">
          <div className="label mb-1.5">Today · a few minutes</div>
          <h2 className="font-serif text-2xl text-text">Your daily episode</h2>
          <p className="mt-1 text-sm text-text-3">
            Where you left {titles.slice(0, 2).join(" and ")}
            {titles.length > 2 ? ` and ${titles.length - 2} more` : ""}, and one thing to remember.
          </p>
        </div>
      </div>

      {state === "loading" && (
        <div className="mt-6">
          <Dots label="Recording today's episode. This takes a few seconds…" />
        </div>
      )}
      {state === "soon" && (
        <div className="mt-6">
          <ComingSoon what="Today" />
        </div>
      )}
      {state === "error" && (
        <div className="mt-6">
          <ErrorNote onRetry={play}>{err}</ErrorNote>
        </div>
      )}

      {episode && (
        <div className="mt-6 space-y-5">
          {episode.script && (
            <div>
              <button
                onClick={() => setShowScript((s) => !s)}
                className="inline-flex items-center gap-1 text-xs text-text-3 hover:text-text"
                aria-expanded={showScript}
              >
                Read along <ChevronDown size={12} className={cx("transition", showScript && "rotate-180")} />
              </button>
              <AnimatePresence initial={false}>
                {showScript && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-3 overflow-hidden font-serif text-[17px] leading-relaxed whitespace-pre-line text-text-2"
                  >
                    {episode.script}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          )}
          {episode.items.map((item) => (
            <Recall
              key={item.id}
              item={item}
              title={books.find((b) => b.id === item.book_id)?.title ?? ""}
              language={language}
            />
          ))}
        </div>
      )}
    </motion.section>
  );
}

function Recall({ item, title, language }: { item: TodayItem; title: string; language: string }) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ correct: boolean; feedback: string; next_in_days: number } | null>(null);
  const [err, setErr] = useState("");

  async function send(text = answer) {
    if (!text.trim()) return;
    setBusy(true);
    setErr("");
    try {
      setResult(await todayApi.answer(item.book_id, item.id, text.trim()));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-ink/40 p-5">
      <div className="label mb-2">
        {title} · chapter {item.chapter}
      </div>
      <p className="font-serif text-xl text-text">{item.question}</p>
      {result ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4">
          <p className={cx("text-sm", result.correct ? "text-glow-2" : "text-text-2")}>{result.feedback}</p>
          <p className="mt-1 font-mono text-[10px] text-text-3">
            we&apos;ll ask again in {result.next_in_days} day{result.next_in_days === 1 ? "" : "s"}
          </p>
        </motion.div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="mt-4 flex items-center gap-2"
        >
          <MicButton
            language={language}
            onText={(t) => {
              setAnswer(t);
              void send(t);
            }}
            onError={setErr}
          />
          <input
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="From memory…"
            aria-label="Your answer"
            className="min-w-0 flex-1 border-b border-line-2 bg-transparent py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
          />
          <Button type="submit" variant="ghost" disabled={!answer.trim() || busy}>
            {busy ? "…" : "Check"}
          </Button>
        </form>
      )}
      {err && (
        <div className="mt-3">
          <ErrorNote>{err}</ErrorNote>
        </div>
      )}
    </div>
  );
}
