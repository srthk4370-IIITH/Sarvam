"use client";

import { motion } from "motion/react";
import { ArrowRight, Bell, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { companionApi, errorText, isComingSoon } from "@/lib/api";
import { Button, Dots, ErrorNote, ease } from "@/components/ui";

/**
 * A breath mark between chapters: the only place the app speaks up unasked.
 * Everything here is optional; "Continue" is always the biggest thing on screen.
 */
export function Interlude({
  bookId,
  chapter,
  chapterTitle,
  nextTitle,
  position,
  onContinue,
  onPredict,
}: {
  bookId: string;
  chapter: number;
  chapterTitle: string;
  nextTitle: string | null;
  position: number;
  onContinue: () => void;
  onPredict: (question: string) => void;
}) {
  const [echo, setEcho] = useState<{ prompt: string; about: number | null } | null | "loading">("loading");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [sending, setSending] = useState(false);
  const [echoErr, setEchoErr] = useState("");
  const [suggesting, setSuggesting] = useState(false);

  useEffect(() => {
    let off = false;
    companionApi
      .echo(bookId, chapter)
      .then((r) => !off && setEcho(r.prompt ? { prompt: r.prompt, about: r.about_chapter } : null))
      .catch(() => !off && setEcho(null));
    return () => {
      off = true;
    };
  }, [bookId, chapter]);

  async function predict() {
    setSuggesting(true);
    try {
      const r = await companionApi.suggestEnvelope(bookId, chapter);
      onPredict(r.question ?? "");
    } catch (e) {
      onPredict("");
      if (!isComingSoon(e)) console.warn(e);
    } finally {
      setSuggesting(false);
    }
  }

  async function sendEcho() {
    if (!answer.trim()) return;
    setSending(true);
    setEchoErr("");
    try {
      const r = await companionApi.echoAnswer(bookId, chapter, answer.trim(), position);
      setFeedback(r.feedback);
    } catch (e) {
      setEchoErr(errorText(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, ease }}
      className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center py-16"
      aria-label="End of chapter"
    >
      <div className="label mb-4 text-center">End of chapter</div>
      <h2 className="text-center font-serif text-4xl font-light text-text italic">{chapterTitle}</h2>
      <div className="mx-auto my-10 h-px w-16 bg-gradient-to-r from-transparent via-glow/60 to-transparent" />

      <div className="space-y-4">
        {echo === "loading" && (
          <div className="flex justify-center">
            <Dots label="A moment…" />
          </div>
        )}
        {echo && echo !== "loading" && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ease }}
            className="rounded-2xl border border-line bg-surface p-6"
          >
            <div className="label mb-3 flex items-center gap-2 text-glow/80">
              <Bell size={12} /> Do you remember…
            </div>
            <p className="font-serif text-xl leading-snug text-text">{echo.prompt}</p>
            {feedback ? (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 text-sm leading-relaxed text-glow-2">
                {feedback}
              </motion.p>
            ) : (
              <form
                className="mt-4 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendEcho();
                }}
              >
                <input
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="In your own words… (optional)"
                  aria-label="What you remember"
                  className="min-w-0 flex-1 border-b border-line-2 bg-transparent py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
                />
                <Button type="submit" variant="ghost" disabled={!answer.trim() || sending}>
                  {sending ? "…" : "Check"}
                </Button>
              </form>
            )}
            {echoErr && (
              <div className="mt-3">
                <ErrorNote onRetry={sendEcho}>{echoErr}</ErrorNote>
              </div>
            )}
          </motion.div>
        )}

        {nextTitle && (
          <button
            onClick={predict}
            disabled={suggesting}
            className="flex w-full items-center gap-4 rounded-2xl border border-line p-5 text-left transition hover:border-seal/50"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-seal/15 text-[#e8a597]">
              <Mail size={16} />
            </span>
            <span>
              <span className="block text-sm text-text">{suggesting ? "Finding a good question…" : "Make a prediction"}</span>
              <span className="block text-xs text-text-3">Seal a guess. The book will open it when it knows.</span>
            </span>
          </button>
        )}
      </div>

      <div className="mt-12 flex justify-center">
        {nextTitle ? (
          <Button variant="primary" onClick={onContinue} className="px-6 py-3">
            Continue to {nextTitle.length > 30 ? "the next chapter" : nextTitle} <ArrowRight size={15} />
          </Button>
        ) : (
          <p className="font-serif text-xl text-text-2 italic">The end.</p>
        )}
      </div>
    </motion.section>
  );
}
