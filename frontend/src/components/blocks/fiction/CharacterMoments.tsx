"use client";

import { motion } from "motion/react";
import { fictionApi } from "@/lib/api-fiction";
import { cx, ease } from "@/components/ui";
import { Empty, LoadState, Panel, PlayButton, useLoad } from "./instrument";

/**
 * T5 Reveal reactions: when one of your sealed predictions about a character opens, that character
 * reacts to your guess, in their voice. Only fires when you had predicted (hypercorrection, peak-end).
 * Mount: the chapter-end moment right after an envelope opens (priority 1 in PRD 4.2a), or the envelope drawer.
 * Renders nothing when there's no reaction, so it can sit in the breath-mark slot unconditionally.
 */
export function RevealReactions({ bookId, position, language }: { bookId: string; position: number; language: string }) {
  const { data, state, error, reload } = useLoad(() => fictionApi.revealReactions(bookId, position, language), [bookId, position, language]);
  if (state === "loading" || state === "error") return <LoadState state={state} error={error} label="Opening your envelopes…" what="Reveal reactions" onRetry={reload} />;
  if (!data?.reactions.length) return null;
  return (
    <div className="space-y-3">
      {data.reactions.map((r, i) => (
        <motion.div
          key={r.envelope_id}
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: i * 0.15, duration: 0.5, ease }}
          className="rounded-2xl border border-white/10 bg-[#0c0c10]/85 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl"
        >
          <div className="mb-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">
            <span className={cx("h-1.5 w-1.5 rounded-full", r.correct ? "bg-[var(--gold)]" : "bg-glow")} />
            {r.correct ? "you called it" : "the knot is open"} · {r.character} has something to say
          </div>
          <p className="mb-1 text-xs text-text-3">You guessed</p>
          <p className="mb-3 border-l border-glow/50 pl-3 text-sm italic text-glow-2">{r.guess}</p>
          <p className="mb-3 font-serif text-lg leading-snug text-text">“{r.reaction}”</p>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-text-3">{r.character}</span>
            <PlayButton audios={r.audios} label={`Hear ${r.character.split(" ").slice(-1)[0]}`} />
          </div>
        </motion.div>
      ))}
    </div>
  );
}

/**
 * T6 Farewell card: when a character you talked to leaves the story, their last line (quoted only if
 * it's really in the text) and your chats with them. Mount: chapter-end moment; also in the Talk screen.
 * Renders nothing when there's no farewell.
 */
export function FarewellCards({ bookId, position, asPanel = false }: { bookId: string; position: number; asPanel?: boolean }) {
  const { data, state, error, reload } = useLoad(() => fictionApi.farewells(bookId, position), [bookId, position]);
  const body = (
    <>
      <LoadState state={state} error={error} label="Looking for goodbyes…" what="Farewell cards" onRetry={reload} />
      {asPanel && data && !data.cards.length && <Empty>No one you talked to has left the story.</Empty>}
      <div className="space-y-3">
        {data?.cards.map((c) => (
          <motion.article
            key={`${c.character}-${c.position}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease }}
            className="rounded-2xl border border-white/10 bg-[#0c0c10]/85 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          >
            <div className="label mb-1">farewell · ch {c.chapter}</div>
            <h4 className="mb-1 font-serif text-2xl italic text-text">{c.character}</h4>
            <p className="mb-3 text-sm text-text-2">{c.how}</p>
            {c.last_line && <blockquote className="mb-4 border-l border-white/20 pl-3 font-serif text-base italic text-text">“{c.last_line}”</blockquote>}
            {c.your_chats.length > 0 && (
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.015] p-3">
                <div className="label mb-2">what you two said</div>
                <ul className="space-y-1.5 text-sm">
                  {c.your_chats.map((m, i) => (
                    <li key={i} className={m.role === "user" ? "text-glow-2" : "text-text-2"}>
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">{m.role === "user" ? "you" : c.character.split(" ").slice(-1)[0]} · </span>
                      {m.content}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">{c.note}</p>
          </motion.article>
        ))}
      </div>
    </>
  );
  if (!asPanel) return data?.cards.length || state !== "ready" ? body : null;
  return (
    <Panel kicker="farewells" title="People who left">
      {body}
    </Panel>
  );
}
