import { AnimatePresence, motion } from "motion/react";
import { Flame, Snowflake } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { youApi, type Streak } from "@/lib/api-you";
import { Count } from "@/ui/fx";
import { t, useT } from "@/i18n";
import { Button, ErrorLine, Kicker, Loaded, cx, spring, useLoad } from "../kit";

/** The daily goal is its own ring: the streak only needs 5 minutes. */
function GoalRing({ s }: { s: Streak }) {
  const { minutes_today: done = 0, goal_minutes: goal } = s as Streak & { minutes_today?: number; goal_minutes?: number };
  if (!goal) return null;
  return (
    <div className="flex items-center gap-3 text-sm text-ivory-2">
      <svg viewBox="0 0 36 36" className="h-9 w-9 -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
        <circle cx="18" cy="18" r="15" fill="none" stroke="#e26478" strokeWidth="4" strokeDasharray={94.25} strokeDashoffset={94.25 * (1 - Math.min(1, done / goal))} />
      </svg>
      Daily goal: {Math.floor(done)} of {goal} min
    </div>
  );
}

/** G3 streak, opt-in. A lost streak is never shown as a loss: it is a fresh start. */
function StreakDetail({ s, set }: { s: Streak; set: (s: Streak) => void }) {
  useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle(on: boolean) {
    setBusy(true);
    setError("");
    try {
      set(await youApi.setStreak(on));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <Kicker>Daily reading</Kicker>
      {!s.opt_in ? (
        <>
          <p className="font-serif text-lg text-ivory-2">{t("streak.pitch", "Count the days you read, if you want to. Reading also earns skip days that cover the days you can't.")}</p>
          <Button tone="wax" disabled={busy} onClick={() => void toggle(true)}>{t("streak.keep", "Keep a streak")}</Button>
        </>
      ) : (
        <>
          {s.fresh_start && <p className="font-serif text-lg text-ivory-2 italic">{s.fresh_start}</p>}
          {s.current > 0 ? (
            <div className="flex items-baseline gap-3">
              <Count value={s.current} className="font-serif text-6xl text-maroon-3" />
              <span className="readout">{s.current === 1 ? "DAY" : "DAYS"} · BEST {s.best}</span>
            </div>
          ) : (
            <p className="font-serif text-2xl text-ivory">Streak starts today</p>
          )}
          <p className="text-sm text-ivory-2">{s.today_done ? "Today is counted." : `${s.minutes_needed_today} more minutes keeps the streak (5 minutes is enough).`}</p>
          <GoalRing s={s} />
          <div className="flex items-center gap-2" aria-label={`${s.freezes} skip days`}>
            {Array.from({ length: s.max_freezes }, (_, i) => (
              <motion.span key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...spring, delay: i * 0.04 }} className={cx("grid h-8 w-8 place-items-center rounded-full border", i < s.freezes ? "border-ivory-2 text-ivory" : "border-line text-ivory-3/50")}>
                <Snowflake size={13} />
              </motion.span>
            ))}
            <span className="readout">{s.freezes} {s.freezes === 1 ? t("streak.skip_day", "SKIP DAY") : t("streak.skip_days", "SKIP DAYS")}</span>
          </div>
          <p className="text-xs text-ivory-3">{s.goal_days_to_next_freeze != null ? t("streak.next", "{n} more goal days earns a skip day.").replace("{n}", String(s.goal_days_to_next_freeze)) : t("streak.auto", "Skip days are earned by reading, and used for you.")}</p>
          <button disabled={busy} onClick={() => void toggle(false)} className="text-xs text-ivory-3 underline hover:text-ivory">Stop counting</button>
        </>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}

export function StreakPanel() {
  const state = useLoad(() => youApi.streak(), []);
  return <Loaded state={state} label="counting…">{(s) => <StreakDetail s={s} set={state.setData} />}</Loaded>;
}

/** Small header chip; opens its detail in a popover. */
export function StreakChip() {
  useT();
  const { data: s, setData } = useLoad(() => youApi.streak(), []);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    const down = (e: Event) => !box.current?.contains(e.target as Node) && close();
    addEventListener("keydown", key);
    addEventListener("pointerdown", down);
    addEventListener("scroll", down, true); // scrolling inside the popover keeps it open
    return () => {
      removeEventListener("keydown", key);
      removeEventListener("pointerdown", down);
      removeEventListener("scroll", down, true);
    };
  }, [open]);
  if (!s) return null;
  return (
    <div ref={box} className="relative inline-block">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className={cx("readout inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5", s.opt_in && s.today_done ? "border-maroon-3/50 bg-maroon/10 text-maroon-3" : "border-line-2 hover:text-ivory")}>
        <Flame size={12} />
        {/* phones get the short form so the header stays one line */}
        <span className="max-sm:hidden">{!s.opt_in ? t("streak.chip_keep", "KEEP A STREAK") : s.current > 0 ? t("streak.chip_days", "{n}-DAY STREAK").replace("{n}", String(s.current)) : t("streak.chip_start", "STREAK STARTS TODAY")}</span>
        <span className="sm:hidden">{!s.opt_in ? t("streak.chip_short", "STREAK") : s.current > 0 ? t("streak.chip_days_short", "{n} DAYS").replace("{n}", String(s.current)) : t("streak.chip_today", "DAY 1")}</span>
        {s.opt_in && s.freezes > 0 && <><Snowflake size={10} />{s.freezes}</>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="dialog" aria-label="Daily streak" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring} className="absolute left-0 z-30 mt-2 w-72 max-sm:fixed max-sm:inset-x-3 max-sm:top-14 max-sm:mt-0 max-sm:w-auto rounded-2xl border border-line-2 bg-room-2 p-4 shadow-2xl">
            <StreakDetail s={s} set={setData} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
