"use client";

/**
 * G10 end of a book: no special screen. On the last page these moments appear inline, one after
 * another: "why I started" plays back, envelopes crack, questions you carried close, letters are
 * answered, and an offer to recommend it (SH4). Peak-end, light.
 *
 * Mount at the bottom of the reader's last page: <EndOfBook bookId={id} position={pos} onRecommend={() => ...} />
 * Renders nothing until the reader is actually at the end.
 */
import { motion, useReducedMotion } from "motion/react";
import { MailOpen, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { playClips, youApi, type Ending } from "@/lib/api-you";
import { Btn, Kicker, Loading, cn } from "./kit";

export function EndOfBook({ bookId, position, onRecommend, className }: { bookId: string; position: number; onRecommend?: () => void; className?: string }) {
  const { t } = useT();
  const reduce = useReducedMotion();
  const [ending, setEnding] = useState<Ending | null>(null);
  const [loading, setLoading] = useState(true);
  const stop = useRef<() => void>(() => {});

  useEffect(() => {
    setLoading(true);
    youApi
      .ending(bookId, position)
      .then(setEnding)
      .catch(() => setEnding(null))
      .finally(() => setLoading(false));
    return () => stop.current();
  }, [bookId, position]);

  if (loading) return <div className={className}><Loading label={t("common.loading")} /></div>;
  if (!ending?.at_end) return null;

  return (
    <div className={cn("mx-auto max-w-[66ch] space-y-8 py-10", className)}>
      {ending.moments.map((m, i) => (
        <motion.div
          key={m.kind}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, delay: i * 0.15 }}
        >
          {m.kind === "why_i_started" && (
            <div>
              <Kicker>{t("ending.why_started")}</Kicker>
              <p className="mt-2 font-serif text-2xl italic leading-snug text-glow-2">“{m.text}”</p>
              {m.audios?.length ? (
                <button onClick={() => (stop.current(), (stop.current = playClips(m.audios ?? [])))} className="mt-2 flex items-center gap-1.5 text-xs text-text-3 hover:text-text">
                  <Play size={12} /> {t("common.play")}
                </button>
              ) : null}
            </div>
          )}
          {m.kind === "envelopes" && (
            <div>
              <Kicker>
                {t("ending.envelopes")} · {m.called_it}/{m.total}
              </Kicker>
              <ul className="mt-3 space-y-2">
                {m.opened.map((e) => (
                  <li key={e.id} className={cn("rounded-xl border p-3", e.correct ? "border-glow/40 bg-glow/[0.05]" : "border-white/[0.07]")}>
                    <p className="text-sm text-text-2">{e.question}</p>
                    <p className="mt-1 text-sm text-text">“{e.guess}”</p>
                    {e.outcome && <p className="mt-1 text-xs text-text-3">{e.outcome}</p>}
                  </li>
                ))}
              </ul>
              {m.never_answered.length > 0 && (
                <p className="mt-3 text-xs text-text-3">
                  {t("ending.never_answered")}: {m.never_answered.map((e) => e.question).join(" · ")}
                </p>
              )}
            </div>
          )}
          {m.kind === "pins" && m.answered.length > 0 && (
            <div>
              <Kicker>{t("ending.pins_closed")}</Kicker>
              <ul className="mt-2 space-y-1 text-sm text-text-2">
                {m.answered.map((p) => (
                  <li key={p.id}>✓ {p.question}</li>
                ))}
              </ul>
            </div>
          )}
          {m.kind === "letters" && (
            <div>
              <Kicker>{t("ending.letters")}</Kicker>
              {m.letters.map((l, j) => (
                <div key={j} className="mt-3 rounded-xl border border-white/[0.07] p-4">
                  <p className="text-xs text-text-3">{l.text}</p>
                  <p className="mt-2 flex gap-2 font-serif italic text-text">
                    <MailOpen size={14} className="mt-1 shrink-0 text-glow" />
                    {l.reply}
                  </p>
                </div>
              ))}
            </div>
          )}
          {m.kind === "journey" && (
            <p className="font-mono text-xs text-text-3">
              {t("ending.journey", { days: m.days })}
              {m.minutes != null && ` · ${m.minutes} min`}
            </p>
          )}
          {m.kind === "recommend" && onRecommend && (
            <Btn variant="ghost" onClick={onRecommend}>
              {t("ending.recommend")}
            </Btn>
          )}
        </motion.div>
      ))}
    </div>
  );
}
