import { AnimatePresence, motion } from "motion/react";
import { RANK, useTimeUp, useTurn } from "@/moments/stage";
import { ArrowRight, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { local } from "@/lib/local";
import { Scramble } from "@/ui/fx";
import { cx, softSpring, spring } from "@/ui/kit";

/**
 * First-time guidance (PRD G-onboarding): a spotlight tour that dims the room and rings one control at
 * a time, genre intros the first time you open a kind of book, and "What's new" when features ship.
 * Every flag is per device; Settings → "Show me around again" clears them.
 */

export type TourStep = { target: () => Element | null; kicker: string; title: string; body: string };

const byText = (sel: string, text: string) => () => Array.from(document.querySelectorAll(sel)).find((e) => e.textContent?.includes(text)) ?? null;

/** No tour on first open of a book: tips arrive one at a time from the moment queue instead. */
export const READER_TOUR: TourStep[] = [];

export const HOME_TOUR: TourStep[] = [
  { target: () => byText("button", "Step back in")() ?? byText("button", "Go to the shelf")(), kicker: "TIP", title: "One door into your book", body: "Pick a book and the room remembers where you stopped." },
  { target: () => document.querySelector('button[aria-label^="Hold to talk to Saathi"]'), kicker: "TIP", title: "Hold to talk to Saathi", body: "Ask about what you have read, or say where to go. Holding Space works too." },
];

export function tourDone(id: string) {
  return local.get<boolean>(`tour:${id}`, false);
}
export function resetGuidance() {
  try {
    for (const k of Object.keys(localStorage)) if (/^bb:(tour:|genreMet:|seenNew)/.test(k)) localStorage.removeItem(k);
  } catch {}
}

/** The spotlight: a dimmed room with a soft ring cut around the target, and a caption card beside it. */
export function Spotlight({ id, steps, delay = 1800, onDone }: { id: string; steps: TourStep[]; delay?: number; onDone?: () => void }) {
  const [i, setI] = useState(-1);
  const [box, setBox] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!steps.length || tourDone(id)) return;
    (window as unknown as { __bbTour?: boolean }).__bbTour = true; // page moments wait until the tour ends
    const t = setTimeout(() => setI(0), delay);
    return () => clearTimeout(t);
  }, [id, delay, steps.length]);
  const step = i >= 0 ? steps[i] : null;
  const [snap, setSnap] = useState(false); // while the page scrolls the ring must not trail behind
  const measure = useCallback(() => {
    if (!step) return;
    setSnap(false);
    const el = step.target();
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    if (r.top < 60 || r.bottom > innerHeight - 60) el.scrollIntoView({ block: "center", behavior: "smooth" });
    setBox(el.getBoundingClientRect());
  }, [step]);
  useLayoutEffect(() => {
    measure();
    const t = setTimeout(measure, 450);
    const t2 = setTimeout(measure, 900);
    // keep the ring on the target while the page scrolls it into view
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      // next frame: the target's own scroll-linked motion has settled by then
      frame = requestAnimationFrame(() => {
        const el = step?.target();
        if (!el) return;
        setSnap(true);
        setBox(el.getBoundingClientRect());
      });
    };
    addEventListener("resize", measure);
    addEventListener("scroll", onScroll, true);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
      cancelAnimationFrame(frame);
      removeEventListener("resize", measure);
      removeEventListener("scroll", onScroll, true);
    };
  }, [measure]);
  const finish = useCallback(() => {
    (window as unknown as { __bbTour?: boolean }).__bbTour = false;
    local.set(`tour:${id}`, true);
    dispatchEvent(new CustomEvent("bb:tour-done", { detail: id }));
    setI(-1);
    onDone?.();
  }, [id, onDone]);
  const next = useCallback(() => (i + 1 >= steps.length ? finish() : setI(i + 1)), [i, steps.length, finish]);
  useEffect(() => {
    if (!step) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        e.stopImmediatePropagation();
        next();
      }
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [step, next, finish]);
  if (!step) return null;
  (window as unknown as { __bbTour?: boolean }).__bbTour = true;
  const pad = 10;
  const hole = box && { x: box.left - pad, y: box.top - pad, w: Math.min(box.width, innerWidth - 40) + pad * 2, h: Math.min(box.height, innerHeight * 0.6) + pad * 2 };
  // caption beside the ring: below if there's room, else above; centred if no target
  const cardW = 340;
  const below = hole ? hole.y + hole.h + 220 < innerHeight : true;
  // beside the target when there is room, so the card never sits on a headline
  const beside = hole && hole.x + hole.w + cardW + 32 < innerWidth;
  const cardStyle = beside
    ? { left: hole.x + hole.w + 16, top: Math.max(16, Math.min(hole.y, innerHeight - 260)) }
    : hole
    ? { left: Math.max(16, Math.min(innerWidth - cardW - 16, hole.x + hole.w / 2 - cardW / 2)), ...(below ? { top: Math.min(innerHeight - 250, hole.y + hole.h + 16) } : { bottom: Math.min(innerHeight - 16 - 200, innerHeight - hole.y + 16) }) }
    : { left: innerWidth / 2 - cardW / 2, top: innerHeight / 2 - 100 };
  return (
    <div role="dialog" aria-modal="true" aria-label="Tour" className="fixed inset-0 z-[90]" onClick={next}>
      <svg className="absolute inset-0 h-full w-full">
        <defs>
          <mask id="tour-hole">
            <rect width="100%" height="100%" fill="white" />
            {hole && <motion.rect animate={{ x: hole.x, y: hole.y, width: hole.w, height: hole.h }} transition={snap ? { duration: 0 } : softSpring} rx={14} fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(4,2,3,0.78)" mask="url(#tour-hole)" />
        {hole && (
          <motion.rect animate={{ x: hole.x, y: hole.y, width: hole.w, height: hole.h }} transition={snap ? { duration: 0 } : softSpring} rx={14} fill="none" stroke="rgba(var(--glow),0.9)" strokeWidth={1.5} style={{ filter: "drop-shadow(0 0 12px rgba(var(--glow),0.8))" }} />
        )}
      </svg>
      <AnimatePresence mode="wait">
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 12, filter: "blur(8px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -8 }}
          transition={spring}
          onClick={(e) => e.stopPropagation()}
          className="absolute rounded-2xl border border-maroon-3/40 bg-room-2/95 p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,1)] backdrop-blur-xl"
          style={{ ...cardStyle, width: cardW }}
        >
          <div className="readout flex items-center justify-between text-maroon-3">
            <Scramble text={step.kicker} />
            <button onClick={finish} aria-label="Skip the tour" className="text-ivory-3 hover:text-ivory">
              <X size={14} />
            </button>
          </div>
          <h3 className="mt-2 font-serif text-2xl leading-tight text-ivory">{step.title}</h3>
          <p className="mt-2 text-[14px] leading-relaxed text-ivory-2">{step.body}</p>
          <div className="mt-4 flex items-center justify-between">
            <div className="flex gap-1">
              {steps.map((_, k) => (
                <span key={k} className={cx("h-1 rounded-full transition-all", k === i ? "w-5 bg-maroon-3" : "w-1.5 bg-ivory-3/40")} />
              ))}
            </div>
            <button onClick={next} className="inline-flex items-center gap-1.5 rounded-full bg-maroon px-4 py-1.5 text-sm text-ivory hover:bg-maroon-2">
              {i + 1 >= steps.length ? "Got it" : "Next"} <ArrowRight size={13} />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ---------- genre intros ----------

/** Removed from first open (PRD 6.0); the room guide lists what each kind of book turns on. */
export function GenreIntro(_: { genre: string | null | undefined; tools: { id: string; title: string; blurb: string }[]; onShow: () => void }) {
  return null;
}

// ---------- what's new ----------

/** Shipped features, newest first. Add one line per feature; readers see what they haven't seen yet. */
export const WHATS_NEW: { id: string; title: string; body: string; to?: string }[] = [
  { id: "social-1", title: "Community and chats", body: "Every book has a room of readers. Send a friend a line; it opens when they reach it.", to: "/community" },
  { id: "reels-1", title: "Reels", body: "Swipe through lines, character posts and theories from your books, with the cast reading.", to: "/" },
  { id: "voices-1", title: "Choose their voices", body: "Tap a name and change how they sound. The cast now starts reading in about a second." },
  { id: "call-1", title: "Call a character", body: "Hold to talk; they answer in their own voice, and remember what you asked last time." },
];

export function WhatsNew() {
  const [seen, setSeen] = useState<string[]>(() => local.get<string[]>("seenNew", []));
  const fresh = WHATS_NEW.filter((w) => !seen.includes(w.id));
  const [show, setShow] = useState(false);
  useEffect(() => {
    // brand-new readers get the tour instead; they've "seen" everything already
    if (!tourDone("home") && !tourDone("reader")) {
      local.set("seenNew", WHATS_NEW.map((w) => w.id));
      return;
    }
    if (fresh.length) {
      const t = setTimeout(() => setShow(true), 1500);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const turn = useTurn("whats-new", RANK.news, show && fresh.length > 0);
  useTimeUp(turn, 20000, () => setShow(false)); // unread, it comes back next visit
  const close = () => {
    const all = WHATS_NEW.map((w) => w.id);
    local.set("seenNew", all);
    setSeen(all);
    setShow(false);
  };
  return (
    <AnimatePresence>
      {turn && (
        <motion.aside initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={softSpring} className="fixed bottom-6 left-6 z-[80] w-[min(360px,90vw)] rounded-2xl border border-maroon-3/40 bg-room-2/95 p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,1)] backdrop-blur-xl">
          <div className="readout flex items-center justify-between text-maroon-3">
            <Scramble text={`NEW · ${fresh.length} THING${fresh.length > 1 ? "S" : ""} SINCE YOU WERE HERE`} />
            <button onClick={close} aria-label="Close" className="text-ivory-3 hover:text-ivory"><X size={14} /></button>
          </div>
          <ul className="mt-3 space-y-3">
            {fresh.map((w, k) => (
              <motion.li key={w.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: 0.15 + k * 0.07 }}>
                {w.to ? (
                  <a href={w.to} onClick={close} className="font-serif text-lg text-ivory hover:text-maroon-3">{w.title} →</a>
                ) : (
                  <span className="font-serif text-lg text-ivory">{w.title}</span>
                )}
                <p className="text-[13px] text-ivory-3">{w.body}</p>
              </motion.li>
            ))}
          </ul>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
