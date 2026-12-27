import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Sparkles, X } from "lucide-react";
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
const q = (sel: string) => () => document.querySelector(sel);

export const READER_TOUR: TourStep[] = [
  { target: q("article [data-name]"), kicker: "01 · THE PEOPLE", title: "Every underlined name is alive", body: "Tap one to see who they are so far, what you've wondered about them, and to talk to them. They only know what you've read." },
  { target: q('[aria-label^="Hold to talk to Saathi"]'), kicker: "02 · SAATHI", title: "Hold Space and just say it", body: "“Read this slowly in Hindi”, “who is Darcy?”, “pin why she's angry”. Saathi does anything in the app for you, by voice." },
  { target: byText("button", "Ask the book"), kicker: "03 · ASK", title: "Ask the book anything", body: "Answers come from the pages you've read, with the lines they came from. Questions about later get pinned, never spoiled." },
  { target: q('[aria-label="Your desk: pins and sealed guesses"]'), kicker: "04 · YOUR DESK", title: "Tools that suit this book", body: "Hover the right edge: the desk changes with the kind of book. A mystery gets a clue board; a textbook gets flashcards." },
  { target: byText("button", "BRAIN"), kicker: "05 · THE BRAIN", title: "Everything so far, nothing ahead", body: "People, places, open threads and a timeline, built as you read. Press B any time." },
  { target: () => document.querySelector("article"), kicker: "06 · LISTEN", title: "Press L to hear it", body: "The whole cast reads, each in their own voice; the sentence being read glows and the page turns itself. Select any line for more." },
];

export const HOME_TOUR: TourStep[] = [
  { target: () => byText("button", "Step back in")() ?? byText("button", "Go to the shelf")(), kicker: "01 · TODAY", title: "One door into your book", body: "Pick a book and the room remembers where you stopped, who was there, and how far you'll get in the time you have." },
  { target: byText("h2", "Meanwhile"), kicker: "02 · FOR YOU", title: "Your books talk back", body: "Characters post about what just happened to them, the book answers your pinned questions, friends share lines. Nothing past your page." },
  { target: byText("a", "Community"), kicker: "03 · COMMUNITY", title: "Every book has a room of readers", body: "Theories, questions and chapter threads. Anything from further ahead stays sealed until you get there." },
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
    if (tourDone(id)) return;
    (window as unknown as { __bbTour?: boolean }).__bbTour = true; // page moments wait until the tour ends
    const t = setTimeout(() => setI(0), delay);
    return () => clearTimeout(t);
  }, [id, delay]);
  const step = i >= 0 ? steps[i] : null;
  const measure = useCallback(() => {
    if (!step) return;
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
    const onScroll = () => {
      const el = step?.target();
      if (el) setBox(el.getBoundingClientRect());
    };
    addEventListener("resize", measure);
    addEventListener("scroll", onScroll, true);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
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
  const cardStyle = hole
    ? { left: Math.max(16, Math.min(innerWidth - cardW - 16, hole.x + hole.w / 2 - cardW / 2)), ...(below ? { top: Math.min(innerHeight - 250, hole.y + hole.h + 16) } : { bottom: Math.min(innerHeight - 16 - 200, innerHeight - hole.y + 16) }) }
    : { left: innerWidth / 2 - cardW / 2, top: innerHeight / 2 - 100 };
  return (
    <div className="fixed inset-0 z-[90]" onClick={next}>
      <svg className="absolute inset-0 h-full w-full">
        <defs>
          <mask id="tour-hole">
            <rect width="100%" height="100%" fill="white" />
            {hole && <motion.rect animate={{ x: hole.x, y: hole.y, width: hole.w, height: hole.h }} transition={softSpring} rx={14} fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(4,2,3,0.78)" mask="url(#tour-hole)" />
        {hole && (
          <motion.rect animate={{ x: hole.x, y: hole.y, width: hole.w, height: hole.h }} transition={softSpring} rx={14} fill="none" stroke="rgba(var(--glow),0.9)" strokeWidth={1.5} style={{ filter: "drop-shadow(0 0 12px rgba(var(--glow),0.8))" }} />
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
              {i + 1 >= steps.length ? "Start reading" : "Next"} <ArrowRight size={13} />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ---------- genre intros ----------

const GENRE: Record<string, { label: string; line: string }> = {
  fiction: { label: "a story", line: "Characters come alive: talk to them, hear the full cast, watch the web of people grow." },
  children: { label: "a children's book", line: "Gentle narration, simple words explained, and characters who talk back kindly." },
  life_history: { label: "a real life", line: "Real people and events: a timeline, the world they lived in, and what was happening around them." },
  self_help: { label: "a self-help book", line: "Ideas you can use: turn each chapter into small steps, and check in on how they went." },
  academic: { label: "a textbook", line: "Learn it properly: flashcards, worked steps, and a check before you move on." },
  ideas: { label: "a book of ideas", line: "Arguments to think with: map the claims, argue back, and see how thinkers answer each other." },
  poetry_plays: { label: "poetry and plays", line: "Hear it performed, read it slowly, and see what each line is doing." },
};

/** First book of a kind: what this genre turns on, with the tools named. Rings the desk on "Show me". */
export function GenreIntro({ genre, tools, onShow }: { genre: string | null | undefined; tools: { id: string; title: string; blurb: string }[]; onShow: () => void }) {
  const [open, setOpen] = useState(false);
  const [toured, setToured] = useState(() => tourDone("reader"));
  useEffect(() => {
    const on = () => setToured(tourDone("reader"));
    addEventListener("bb:tour-done", on);
    return () => removeEventListener("bb:tour-done", on);
  }, []);
  useEffect(() => {
    if (!genre || !GENRE[genre] || local.get<boolean>(`genreMet:${genre}`, false) || !toured) return;
    const t = setTimeout(() => setOpen(true), 1500);
    return () => clearTimeout(t);
  }, [genre, toured]);
  if (!open || !genre) return null;
  const g = GENRE[genre];
  const close = () => {
    local.set(`genreMet:${genre}`, true);
    setOpen(false);
  };
  return (
    <AnimatePresence>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[85] grid place-items-center bg-black/60 backdrop-blur-sm" onClick={close}>
        <motion.div initial={{ y: 30, scale: 0.96, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={softSpring} onClick={(e) => e.stopPropagation()} className="w-[min(520px,92vw)] rounded-2xl border border-maroon-3/40 bg-room-2/95 p-6 shadow-[0_40px_120px_-30px_rgba(0,0,0,1)]">
          <div className="readout text-maroon-3">
            <Scramble text={`YOUR FIRST TIME WITH ${g.label.toUpperCase()}`} />
          </div>
          <h3 className="chrome mt-2 font-serif text-4xl leading-tight">The room changes for {g.label}</h3>
          <p className="mt-3 text-[15px] leading-relaxed text-ivory-2">{g.line}</p>
          {tools.length > 0 && (
            <ul className="mt-5 space-y-2.5">
              {tools.slice(0, 5).map((t, k) => (
                <motion.li key={t.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: 0.2 + k * 0.08 }} className="flex gap-3">
                  <Sparkles size={13} className="mt-1 shrink-0 text-maroon-3" />
                  <span>
                    <span className="font-serif text-[17px] text-ivory">{t.title}</span>
                    <span className="block text-[13px] text-ivory-3">{t.blurb}</span>
                  </span>
                </motion.li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <button onClick={close} className="rounded-full px-4 py-2 text-sm text-ivory-3 hover:text-ivory">Got it</button>
            <button onClick={() => { close(); onShow(); }} className="rounded-full bg-maroon px-4 py-2 text-sm text-ivory hover:bg-maroon-2">Show me the desk</button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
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
  const close = () => {
    const all = WHATS_NEW.map((w) => w.id);
    local.set("seenNew", all);
    setSeen(all);
    setShow(false);
  };
  return (
    <AnimatePresence>
      {show && fresh.length > 0 && (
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
