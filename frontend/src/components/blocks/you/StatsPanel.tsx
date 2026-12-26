"use client";

/**
 * G7 reading stats: minutes, pages, books, words learned, memories kept; a 14-day bar line;
 * today's goal ring; and the books you've opened (PE3 history). Feedback, not points (PRD rule 9).
 *
 * Mount in the You tab: <StatsPanel onOpenBook={(id) => router.push(`/read/${id}`)} />
 */
import { motion } from "motion/react";
import { BookOpen, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { youApi, type Stats } from "@/lib/api-you";
import { Alert, Loading, Panel, Stat, cn } from "./kit";

export function StatsPanel({ onOpenBook, className }: { onOpenBook?: (bookId: string) => void; className?: string }) {
  const { t } = useT();
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    youApi
      .stats()
      .then(setS)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load stats."));
  };
  useEffect(load, []);

  return (
    <Panel kicker={t("stats.kicker")} title={t("stats.title")} className={className} actions={s && <GoalRing s={s} />}>
      {error && <Alert onRetry={load}>{error}</Alert>}
      {!s && !error && <Loading label={t("common.loading")} />}
      {s && (
        <>
          <div className="grid grid-cols-3 gap-x-4 gap-y-5 sm:grid-cols-6">
            <Stat value={Math.round(s.minutes)} label={t("stats.minutes")} />
            <Stat value={s.pages} label={t("stats.pages")} />
            <Stat value={s.books_started} label={t("stats.books")} />
            <Stat value={s.books_finished} label={t("stats.finished")} />
            <Stat value={s.words_learned} label={t("stats.words")} accent="var(--ideas)" />
            <Stat value={s.memories_kept} label={t("stats.memories")} accent="var(--threads)" />
          </div>

          <div className="mt-6">
            <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-text-3">{t("stats.last_14_days")}</div>
            <Bars days={s.last_14_days} goal={s.today.goal_minutes} />
          </div>

          {s.books.length === 0 ? (
            <p className="mt-6 text-sm text-text-3">{t("stats.empty")}</p>
          ) : (
            <ul className="mt-6 divide-y divide-white/[0.06]">
              {s.books.map((b) => (
                <li key={b.book_id}>
                  <button
                    onClick={() => onOpenBook?.(b.book_id)}
                    className="group flex w-full items-center gap-4 py-3 text-left"
                    disabled={!onOpenBook}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/[0.08] text-text-3 group-hover:text-glow">
                      {b.finished ? <Check size={14} /> : <BookOpen size={14} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-base italic text-text">{b.title}</span>
                      <span className="mt-1 block h-[2px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <motion.span
                          className="block h-full bg-glow"
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(2, b.progress * 100)}%` }}
                          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                        />
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-text-3">
                      {b.pages_read}/{b.pages_total}
                      {b.minutes != null && ` · ${Math.round(b.minutes)}m`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {s.minor_mode && <p className="mt-4 text-xs text-text-3">{t("stats.minor_note")}</p>}
        </>
      )}
    </Panel>
  );
}

function Bars({ days, goal }: { days: { day: string; minutes: number }[]; goal: number }) {
  const max = Math.max(goal, ...days.map((d) => d.minutes), 1);
  return (
    <div className="relative flex h-20 items-end gap-1" role="img" aria-label={days.map((d) => `${d.day}: ${d.minutes} min`).join(", ")}>
      <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-white/10" style={{ bottom: `${(goal / max) * 100}%` }} />
      {days.map((d, i) => (
        <motion.div
          key={d.day}
          title={`${d.day} · ${d.minutes} min`}
          className={cn("flex-1 rounded-t-[3px]", d.minutes >= goal ? "bg-glow" : d.minutes > 0 ? "bg-glow/40" : "bg-white/[0.05]")}
          initial={{ height: 0 }}
          animate={{ height: `${Math.max(d.minutes > 0 ? 6 : 3, (d.minutes / max) * 100)}%` }}
          transition={{ delay: i * 0.025, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
    </div>
  );
}

function GoalRing({ s }: { s: Stats }) {
  const { t } = useT();
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-2" title={t("stats.today_goal", { m: Math.round(s.today.minutes), g: s.today.goal_minutes })}>
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden>
        <circle cx="22" cy="22" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
        <motion.circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--glow)"
          strokeWidth="3"
          strokeLinecap="round"
          transform="rotate(-90 22 22)"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - s.today.progress) }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span className="font-mono text-[11px] tabular-nums text-text-2">
        {Math.round(s.today.minutes)}/{s.today.goal_minutes}m
      </span>
    </div>
  );
}
