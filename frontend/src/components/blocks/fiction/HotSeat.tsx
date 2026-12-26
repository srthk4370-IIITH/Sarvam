"use client";

import { motion } from "motion/react";
import { Armchair } from "lucide-react";
import { useState } from "react";
import { brainApi, errorText } from "@/lib/api";
import { fictionApi, type HotSeatAnswer } from "@/lib/api-fiction";
import { Dots, ErrorNote, cx, ease } from "@/components/ui";
import { LoadState, Panel, PlayButton, useLoad } from "./instrument";

/**
 * T4 Two-character hot seat: one question, two characters you've met; the second hears the first and
 * disagrees where they honestly would. Both only know your page and refuse spoilers in character.
 * Mount: Talk screen (a "Hot seat" tab beside talk to a character). Registry: `talk_to_character`.
 */
export function HotSeat({ bookId, position, language }: { bookId: string; position: number; language: string }) {
  const people = useLoad(() => brainApi.view(bookId, position), [bookId, position]);
  const [pair, setPair] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<HotSeatAnswer[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [err, setErr] = useState("");

  function toggle(name: string) {
    setPair((p) => (p.includes(name) ? p.filter((n) => n !== name) : p.length < 2 ? [...p, name] : [p[1], name]));
  }

  async function ask() {
    if (pair.length !== 2 || !question.trim()) return;
    setState("loading");
    setAnswers(null);
    try {
      const r = await fictionApi.hotSeat(bookId, [pair[0], pair[1]], question.trim(), position, language);
      setAnswers(r.answers);
      setState("idle");
    } catch (e) {
      setErr(errorText(e));
      setState("error");
    }
  }

  return (
    <Panel kicker="hot seat" title="Two chairs, one question">
      <LoadState state={people.state} error={people.error} label="Finding who you've met…" what="Hot seat" onRetry={people.reload} />
      {people.data && (
        <>
          <div className="label mb-2">pick two ({pair.length}/2)</div>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {people.data.people.map((p) => (
              <button
                key={p.name}
                onClick={() => toggle(p.name)}
                aria-pressed={pair.includes(p.name)}
                className={cx(
                  "rounded-full border px-3 py-1 text-sm transition",
                  pair.includes(p.name) ? "border-glow/60 bg-glow/10 text-glow-2" : "border-white/10 text-text-2 hover:border-white/25",
                )}
              >
                {p.name}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask();
            }}
            className="flex gap-2"
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={500}
              placeholder={pair.length === 2 ? `Ask ${pair[0]} and ${pair[1]}…` : "Your question"}
              aria-label="Question for both characters"
              className="flex-1 rounded-full border border-white/12 bg-transparent px-4 py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={pair.length !== 2 || !question.trim() || state === "loading"}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 text-sm text-text transition hover:border-white/35 disabled:opacity-40"
            >
              <Armchair size={14} /> Ask both
            </button>
          </form>
        </>
      )}
      {state === "loading" && (
        <div className="py-5">
          <Dots label={`${pair[0]} answers first, then ${pair[1]} hears it…`} />
        </div>
      )}
      {state === "error" && (
        <div className="mt-3">
          <ErrorNote onRetry={ask}>{err}</ErrorNote>
        </div>
      )}
      {answers && (
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {answers.map((a, i) => (
            <motion.div
              key={a.character}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.25, duration: 0.45, ease }}
              className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-serif text-lg text-text">{a.character}</span>
                <PlayButton audios={a.audios} label="Hear" />
              </div>
              <p className="text-[15px] leading-relaxed text-text-2">{a.reply}</p>
              {a.refused_spoiler && (
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">kept a secret: the book tells you later</p>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </Panel>
  );
}
