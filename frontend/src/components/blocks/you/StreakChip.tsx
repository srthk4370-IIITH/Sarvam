"use client";

/**
 * G3 daily streak, OPT-IN (guardrail 4.2a). A small mono chip for the Today header / top bar.
 * Off → a quiet "Keep a streak" offer (or nothing with `hideWhenOff`). On → "4-day streak · 2 ❄".
 * Click opens a popover: freezes, how to earn them, fresh-start message, turn off.
 * A lost streak is never shown as a loss: it's a fresh start (PRD rule 10).
 *
 * Mount: <StreakChip />  (optionally pass `streak` from a ProgressResult to refresh live).
 */
import { AnimatePresence, motion } from "motion/react";
import { Flame, Snowflake, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { youApi, type Streak } from "@/lib/api-you";
import { Btn, cn } from "./kit";

export function StreakChip({ streak: live, hideWhenOff = false }: { streak?: Streak | null; hideWhenOff?: boolean }) {
  const { t } = useT();
  const [s, setS] = useState<Streak | null>(live ?? null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (live) setS(live);
  }, [live]);
  useEffect(() => {
    if (!live) youApi.streak().then(setS).catch(() => setS({ opt_in: false }));
  }, [live]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  async function toggle(on: boolean) {
    setBusy(true);
    try {
      setS(await youApi.setStreak(on));
    } catch {
    } finally {
      setBusy(false);
    }
  }

  if (!s) return null;
  if (!s.opt_in && hideWhenOff) return null;

  return (
    <div ref={ref} className="relative inline-block">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={s.opt_in ? t("streak.days", { n: s.current }) : t("streak.opt_in")}
        className={cn(
          "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[11px] tabular-nums transition",
          s.opt_in && s.today_done
            ? "border-glow/40 bg-glow/10 text-glow-2"
            : "border-white/[0.1] text-text-2 hover:border-white/20 hover:text-text",
        )}
      >
        {s.opt_in ? (
          <>
            <Flame size={13} className={s.today_done ? "text-glow" : "text-text-3"} />
            <span>{t("streak.days", { n: s.current })}</span>
            {s.freezes > 0 && (
              <span className="flex items-center gap-0.5 text-sky">
                <Snowflake size={11} />
                {s.freezes}
              </span>
            )}
          </>
        ) : (
          <>
            <Sparkles size={12} className="text-text-3" />
            <span>{t("streak.opt_in")}</span>
          </>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={t("streak.title")}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="absolute right-0 z-50 mt-2 w-[300px] rounded-2xl border border-white/[0.08] bg-[#0d0d10]/95 p-4 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl"
          >
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-3">{t("streak.title")}</div>
            {!s.opt_in ? (
              <>
                <p className="mt-2 text-sm leading-relaxed text-text-2">{t("streak.opt_in_hint")}</p>
                <Btn variant="primary" className="mt-4" disabled={busy} onClick={() => void toggle(true)}>
                  {t("streak.opt_in")}
                </Btn>
              </>
            ) : (
              <>
                {s.fresh_start && <p className="mt-2 font-serif text-base italic leading-snug text-glow-2">{s.fresh_start}</p>}
                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <div className="font-mono text-3xl tabular-nums text-text">{s.current}</div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">{t("streak.best", { n: s.best })}</div>
                  </div>
                  <div className="text-right text-xs text-text-2">
                    {s.today_done ? t("streak.today_done") : t("streak.minutes_to_go", { n: s.minutes_needed_today })}
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1.5" aria-label={t("streak.freezes", { n: s.freezes })}>
                  {Array.from({ length: s.max_freezes }).map((_, i) => (
                    <span
                      key={i}
                      className={cn(
                        "grid h-7 w-7 place-items-center rounded-full border",
                        i < s.freezes ? "border-sky/50 bg-sky/10 text-sky" : "border-white/[0.08] text-text-3/50",
                      )}
                    >
                      <Snowflake size={13} />
                    </span>
                  ))}
                  <span className="ml-2 text-xs text-text-3">{t("streak.freezes", { n: s.freezes })}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-text-3">{t("streak.freeze_hint")}</p>
                <button onClick={() => void toggle(false)} disabled={busy} className="mt-4 text-xs text-text-3 underline-offset-4 hover:text-text hover:underline">
                  {t("streak.turn_off")}
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
