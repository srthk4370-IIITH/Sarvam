import { AnimatePresence, motion } from "motion/react";
import { Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n";
import { demoSession } from "@/social/auth";
import { useRoomFor } from "@/ui/VoiceAgent";
import { softSpring } from "@/ui/kit";
import { NUDGES, nextNudge, settle, shown, type Nudge, type Where } from "./nudges";
import { RANK, useScreen, useTurn } from "./stage";
import { readMomentPrefs } from "./store";

const FIRST_MS = 7000;
const STAY_MS = 14000;
const NEXT_MS = 3000;
/** Something else is speaking: one thing at a time. */
const GAMES = new Set(["guess", "relationship", "forecasts", "guess_next_step", "guess_duel", "fair_play", "decision_points", "heard_it"]);
const FIRST_HELP_MS = 15000;
const BUSY = '[aria-modal="true"],[role="dialog"]';

/**
 * Every feature the reader hasn't met and this page allows, queued and offered one after another. Features that want input float as a
 * chip with tags popping around it. It sits in the margin, or just above the bar on narrow screens,
 * where the page gets extra room below so the last lines can always be scrolled clear.
 */
export function Nudges({ where, page = 99, later = false, extra = [], names, onAct }: {
  where: Where;
  /** pages turned this visit */
  page?: number;
  /** a chapter is done or ending: only now are guessing games offered */
  later?: boolean;
  /** nudges built from what this book offers (its tools) */
  extra?: Nudge[];
  /** two people on this page, from the book's own annotations */
  names?: [string, string];
  onAct: (n: Nudge) => void;
}) {
  const t = useT();
  const [current, setCurrent] = useState<Nudge | null>(null);
  const [tag, setTag] = useState(0);
  const [opened, setOpened] = useState<string | null>(null);
  const [width, setWidth] = useState(() => innerWidth);
  const { lift } = useRoomFor();
  const screen = useScreen();
  const [busy, setBusy] = useState(false);
  const turn = useTurn("nudge", RANK.nudge, !!current && !busy);
  // this page's queue: what has had its go, when the last one left, how long this one has been up
  const q = useRef({ passed: new Set<string>(), free: Date.now(), first: true, up: 0, counted: "" });
  const onStage = useRef(false);
  onStage.current = turn;
  const list = useRef<Nudge[]>([]);
  const demo = !!demoSession();
  // the basics first: the whole queue is long, and this chapter's many tools come after them
  const all = [...NUDGES, ...extra];
  // on the very first page: only the one quiet note about the helpers (calm start)
  list.current = all.filter((n) => n.on === where && (page < 1 ? n.id === "first_help" : n.id !== "first_help" && (n.from ?? 0) <= page) && (later || !GAMES.has(n.id)) && !(demo && n.account) && (n.id !== "relationship" || names));

  useEffect(() => {
    const on = () => setWidth(innerWidth);
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);

  // a new page clears the queue and builds its own
  useEffect(() => {
    q.current = { passed: new Set(), free: Date.now(), first: true, up: 0, counted: "" };
    setCurrent(null);
  }, [screen]);

  const now = useRef<Nudge | null>(null);
  now.current = current;
  useEffect(() => {
    const tick = setInterval(() => {
      const prefs = readMomentPrefs();
      const s = q.current;
      const blocked = !!document.querySelector(BUSY) || !!getSelection()?.toString() || document.hidden;
      setBusy(blocked);
      if (blocked) return;
      const c = now.current;
      if (c) {
        if (!onStage.current) return;
        if (s.counted !== c.id) shown((s.counted = c.id));
        if ((s.up += 500) < STAY_MS) return;
        s.passed.add(c.id);
        s.free = Date.now();
        return setCurrent(null);
      }
      const wait = (s.first ? (list.current[0]?.id === "first_help" ? FIRST_HELP_MS : FIRST_MS) : NEXT_MS) * (prefs.frequency === "rarely" ? 3 : 1);
      if (!prefs.glimpses || Date.now() - s.free < wait) return;
      // "questions off" keeps the chips that ask for input away, not the knowing about features
      const n = nextNudge(list.current.filter((x) => !s.passed.has(x.id) && (prefs.questions || !x.tags) && (x.id !== "names" || !!document.querySelector(".book button[data-name]"))));
      if (!n) return;
      s.first = false;
      s.up = 0;
      setCurrent(n);
    }, 500);
    const settled = (e: Event) => {
      if (now.current?.id !== (e as CustomEvent<string>).detail) return;
      q.current.free = Date.now();
      setCurrent(null);
    };
    // the voice button has no state to watch from outside
    const mic = (e: Event) => (e.target as Element).closest?.('[aria-label^="Hold to talk to Saathi"]') && settle("saathi");
    addEventListener("bb:nudge-settled", settled);
    addEventListener("pointerdown", mic, true);
    return () => {
      clearInterval(tick);
      removeEventListener("bb:nudge-settled", settled);
      removeEventListener("pointerdown", mic, true);
    };
  }, []);

  useEffect(() => {
    setTag(0);
    if (!current?.tags) return;
    const i = setInterval(() => setTag((n) => n + 1), 3500);
    return () => clearInterval(i);
  }, [current]);

  // the reading column is 44rem: below this there's no margin to sit in
  const docked = width < (where === "reader" ? 1180 : 768);
  useEffect(() => {
    if (!turn || !docked) return;
    document.body.style.paddingBottom = "4rem";
    return () => void (document.body.style.paddingBottom = "");
  }, [turn, docked]);

  const fill = (s: string) => (names ? s.replace("{a}", names[0]).replace("{b}", names[1]) : s);
  const say = (key: string, english: string) => fill(t(`nudge.${current!.id}.${key}`, english));
  const act = () => {
    const n = current!;
    settle(n.id);
    onAct(n);
  };

  return (
    <div
      data-nudge={turn ? current?.id : undefined}
      className={docked ? "pointer-events-none fixed inset-x-3 z-30 flex justify-center" : "pointer-events-none fixed right-3 z-30 flex justify-end"}
      style={{ bottom: docked ? Math.max(88, lift + 12) : 176, width: docked ? undefined : where === "reader" ? "clamp(180px, calc((100vw - 44rem) / 2 - 1.5rem), 290px)" : 290 }}
    >
      <AnimatePresence mode="wait">
        {turn && current && docked && opened !== current.id ? (
          // narrow screens: one line only, so the page stays readable; a tap opens it
          <motion.div
            key={`${current.id}:line`}
            role="status"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={softSpring}
            className="pointer-events-auto flex max-w-full items-center gap-1 rounded-full border border-maroon-3/50 bg-room-2/95 pl-3.5 font-sans shadow-[0_0_18px_rgba(226,100,120,0.4)]"
          >
            <Sparkles size={13} className="shrink-0 text-maroon-3" />
            <button type="button" onClick={() => ((q.current.up = 0), setOpened(current.id))} className="min-w-0 truncate py-2 pl-1 text-left font-serif text-[14px] text-ivory">
              {current.tags ? say(`tag${tag % current.tags.length}`, current.tags[tag % current.tags.length]) : say("title", current.title)}
            </button>
            <button type="button" onClick={act} className="min-h-10 shrink-0 px-2 text-xs font-medium text-maroon-3">{say("cta", current.cta)}</button>
            <button type="button" onClick={() => settle(current.id, "no")} aria-label={t("nudge.dismiss", "Dismiss")} className="grid h-10 w-10 shrink-0 place-items-center text-ivory-3 hover:text-ivory">
              <X size={13} />
            </button>
          </motion.div>
        ) : turn && current && (
          <motion.aside
            key={current.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={softSpring}
            className="pointer-events-auto relative w-full max-w-[400px] rounded-2xl border border-maroon-3/40 bg-room-2/95 px-3.5 py-2.5 font-sans shadow-[0_0_24px_rgba(226,100,120,0.35)] backdrop-blur-xl"
          >
            {current.tags && (
              <AnimatePresence mode="wait">
                <motion.button
                  key={tag % current.tags.length}
                  type="button"
                  onClick={act}
                  initial={{ opacity: 0, y: 8, scale: 0.8 }}
                  animate={{ opacity: 1, y: [0, -3, 0], scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ y: { duration: 2.4, repeat: Infinity } }}
                  className="absolute -top-3.5 left-4 rounded-full bg-maroon px-3 py-1 text-[11px] text-ivory"
                >
                  {say(`tag${tag % current.tags.length}`, current.tags[tag % current.tags.length])}
                </motion.button>
              </AnimatePresence>
            )}
            <div className={current.tags ? "flex items-start gap-2 pt-2" : "flex items-start gap-2"}>
              <Sparkles size={13} className="mt-1 shrink-0 text-maroon-3" />
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[15px] leading-snug text-ivory">{say("title", current.title)}</p>
                <p className="text-[12px] leading-snug text-ivory-3">{say("text", current.text)}</p>
                <div className="mt-1 flex gap-4 text-xs">
                  <button type="button" onClick={act} className="py-1 font-medium text-maroon-3 hover:text-ivory">{say("cta", current.cta)}</button>
                  <button type="button" onClick={() => settle(current.id, "no")} className="py-1 text-ivory-3 hover:text-ivory">{t("nudge.no", "No thanks")}</button>
                </div>
              </div>
              <button type="button" onClick={() => settle(current.id, "no")} aria-label={t("nudge.dismiss", "Dismiss")} className="p-1 text-ivory-3 hover:text-ivory">
                <X size={13} />
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
