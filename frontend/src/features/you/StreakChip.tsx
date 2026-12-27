import { AnimatePresence, motion } from "motion/react";
import { Flame, Snowflake } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { youApi, type Streak } from "@/lib/api-you";
import { Count } from "@/ui/fx";
import { Button, ErrorLine, Kicker, Loaded, cx, spring, useLoad } from "../kit";

/** G3 streak, opt-in. A lost streak is never shown as a loss: it is a fresh start. */
function StreakDetail({ s, set }: { s: Streak; set: (s: Streak) => void }) {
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
          <p className="font-serif text-lg text-ivory-2">A few minutes a day keeps it going. Freezes you earn by reading cover the days you can't.</p>
          <Button tone="wax" disabled={busy} onClick={() => void toggle(true)}>Commit to reading daily</Button>
        </>
      ) : (
        <>
          {s.fresh_start && <p className="font-serif text-lg text-ivory-2 italic">{s.fresh_start}</p>}
          <div className="flex items-baseline gap-3">
            <Count value={s.current} className="font-serif text-6xl text-maroon-3" />
            <span className="readout">{s.current === 1 ? "DAY" : "DAYS"} · BEST {s.best}</span>
          </div>
          <p className="text-sm text-ivory-2">{s.today_done ? "Today is counted. Anything more goes to your daily goal." : `${s.minutes_needed_today} more ${s.minutes_needed_today === 1 ? "minute keeps" : "minutes keep"} the streak today. Your daily goal is separate, in Settings.`}</p>
          <div className="flex items-center gap-2" aria-label={`${s.freezes} freezes`}>
            {Array.from({ length: s.max_freezes }, (_, i) => (
              <motion.span key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...spring, delay: i * 0.04 }} className={cx("grid h-8 w-8 place-items-center rounded-full border", i < s.freezes ? "border-ivory-2 text-ivory" : "border-line text-ivory-3/50")}>
                <Snowflake size={13} />
              </motion.span>
            ))}
            <span className="readout">{s.freezes} FREEZE{s.freezes === 1 ? "" : "S"}</span>
          </div>
          <p className="text-xs text-ivory-3">{s.goal_days_to_next_freeze != null ? `${s.goal_days_to_next_freeze} more goal days earns a freeze.` : "Freezes are earned by reading, and spent on their own."}</p>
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
  const { data: s, setData } = useLoad(() => youApi.streak(), []);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // closes on a click outside, Escape or scroll
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const off = () => setOpen(false);
    addEventListener("pointerdown", away);
    addEventListener("keydown", esc);
    addEventListener("scroll", off, { passive: true });
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", esc);
      removeEventListener("scroll", off);
    };
  }, [open]);
  if (!s) return null;
  return (
    <div ref={box} className="relative inline-block">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className={cx("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium text-ivory-2", s.opt_in && s.today_done ? "border-maroon-3/50 bg-maroon/10 text-maroon-3" : "border-line-2 hover:text-ivory")}>
        <Flame size={12} />
        {s.opt_in ? (s.current > 0 ? `${s.current}-day streak` : "Streak starts today") : "Keep a streak"}
        {s.opt_in && s.freezes > 0 && <><Snowflake size={10} />{s.freezes}</>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="dialog" aria-label="Daily streak" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring} className="absolute left-0 z-30 mt-2 w-72 rounded-2xl border border-line-2 bg-room-2 p-4 shadow-2xl">
            <StreakDetail s={s} set={setData} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
