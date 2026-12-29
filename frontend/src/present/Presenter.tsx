/**
 * Presenter mode (demo branch only). Open the site with ?present to switch it on, or press Shift+P.
 *
 * A quiet guide for a live demo: it walks the room one feature at a time. Each step opens the right
 * screen, rings the feature on the page and shows a caption with what it is and the line to say.
 * Nothing is dimmed or blocked, so the presenter still clicks, listens and asks for real.
 *
 *   ]  or  Shift+→    next feature          [  or  Shift+←    back
 *   \                 do it (the step's own action, e.g. press Listen)
 *   Shift+P           hide / show the guide (it stays on the same step)
 */
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Play, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cx, softSpring, spring } from "@/ui/kit";
import { WHATS_NEW } from "@/tour/Tour";

type Nav = (to: string) => void;
type Step = {
  /** the screen this feature lives on */
  at: string;
  /** what to ring; null rings nothing (a whole-screen step) */
  ring: () => Element | null;
  name: string;
  /** what it is, in a few words */
  what: string;
  /** the line to say out loud */
  say: string;
  /** the step's action, run on "\" */
  act?: { label: string; run: () => void };
};

const BOOK = new URLSearchParams(location.search).get("book") || "bcb6f082a4dd"; // Pride and Prejudice
const read = `/read/${BOOK}`;

/** the innermost visible element matching sel whose text contains text (ancestors come first in document order) */
function byText(sel: string, text: string): Element | null {
  let found: Element | null = null;
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height && (el.textContent ?? "").includes(text) && (!found || found.contains(el))) found = el;
  }
  return found;
}

/*
 * Opening the site with ?present sets this device up like the seeded account (scripts/seed_presentation.py):
 * a saved place in Pride and Prejudice from before Chapter VI is cleared so the account's place is used, and the
 * first-visit tours are marked seen so no dimmed overlay covers the room mid-demo.
 */
if (new URLSearchParams(location.search).has("present")) {
  try {
    // only an older place than the seeded one (Chapter VI starts at 684), so a rehearsal's progress is kept
    const spot = JSON.parse(localStorage.getItem(`bb:spot:${BOOK}`) ?? "null") as { position?: number } | null;
    if (spot && (spot.position ?? 0) < 684) {
      localStorage.removeItem(`bb:spot:${BOOK}`);
      localStorage.removeItem(`bb:lastRoom:${BOOK}`); // the scene Today names comes from the last page seen here
    }
    for (const id of ["home", "helpers", "reader"]) localStorage.setItem(`bb:tour:${id}`, "true");
    localStorage.setItem("bb:seenNew", JSON.stringify(WHATS_NEW.map((w) => w.id)));
    sessionStorage.setItem("bb:present-step", "0");
  } catch {
    /* private mode: the demo still runs, it just may open on an older page */
  }
}
const q = (sel: string) => () => document.querySelector(sel);
const press = (key: string) => () => dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
const click = (find: () => Element | null) => () => (find() as HTMLElement | null)?.click();

const STEPS: Step[] = [
  {
    at: "/",
    ring: () => byText("p, h2, div", "You left")?.closest("p, h2") ?? byText("p, h2, div", "You left"),
    name: "Today remembers the story",
    what: "Not a progress bar: where you were in the plot, and who was in the room.",
    say: "Most apps would show me a percentage. This shows me where I left the story, and who was there.",
  },
  {
    at: "/",
    ring: () => byText("div, [role=group]", "15 min")?.closest("div") ?? null,
    name: "A session that fits your time",
    what: "Pick 5, 15 or 30 minutes; it turns that into pages and a place to stop.",
    say: "I've got fifteen minutes on the metro. It works out how many pages that is, and where a good place to stop is.",
    act: { label: "Pick 15 min", run: click(() => byText("button", "15 min")) },
  },
  {
    at: "/",
    ring: q('button[aria-label="Notifications"]'),
    name: "The book reaches out",
    what: "Characters text you, friends send lines and voice notes, all in one bell.",
    say: "Meera, who's two chapters ahead, sent me a line from the ball. Arjun wants to read with me. Characters text me too, in character.",
    act: { label: "Open the bell", run: click(q('button[aria-label="Notifications"]')) },
  },
  {
    at: read,
    ring: q(".book"),
    name: "The room sets itself",
    what: "Sarvam-105b reads the scene; the light and a composed score follow it.",
    say: "Chapter VI: Charlotte and Lizzy talking about Jane. The light and the music in the room are written for this page.",
  },
  {
    at: read,
    ring: q('nav[aria-label="Reader controls"] button[aria-label="Listen"], nav[aria-label="Reader controls"] button[aria-label="Pause"]'),
    name: "Listen: a full cast",
    what: "Every character gets their own Bulbul voice; the narrator softens in sad scenes.",
    say: "Charlotte and Lizzy each get their own voice. The line lights up as it's read, and the page turns by itself.",
    act: { label: "Press Listen", run: press("l") },
  },
  {
    at: read,
    ring: q(".book button[data-name]"),
    name: "Who is this again?",
    what: "Tap any name: who they are so far, nothing from later chapters.",
    say: "This is the moment people quit a book. Tap the name and it's sorted, without a single spoiler.",
    act: { label: "Tap the name", run: click(q(".book button[data-name]")) },
  },
  {
    at: read,
    ring: q('nav[aria-label="Reader controls"] button[aria-label="Ask"]'),
    name: "Ask, behind the spoiler wall",
    what: "Answers come only from pages you've read, with the lines they came from.",
    say: "Why does Charlotte think Jane is making a mistake? It answers from this page and quotes the line. Does Elizabeth marry Darcy? It pins the question and won't answer.",
    act: { label: "Open Ask", run: press("a") },
  },
  {
    at: read,
    ring: () => document.querySelector('aside[aria-label="In this scene"]') ?? byText("div, span", "In the room")?.parentElement ?? null,
    name: "Talk to a character, or call them",
    what: "Whoever is in this scene can talk back, in their own voice, knowing only what you've read.",
    say: "Charlotte is in this scene, so I can ask her myself: why should Jane show Bingley more than she feels? And if I ask how it ends, she won't know.",
    act: { label: "Talk to Charlotte", run: () => ((document.querySelector('button[aria-label^="Talk to "]') as HTMLElement | null)?.click() ?? press("t")()) },
  },
  {
    at: read,
    ring: q(".book p"),
    name: "Any line is a starting point",
    what: "Select a line: ask about it, hear it in Hindi, keep it, or say you're lost here.",
    say: "Select a line. 'I'm lost here' catches me up on just this bit. 'Hear it in Hindi' reads it in Hindi.",
  },
  {
    at: read,
    ring: q('nav[aria-label="Reader controls"] button[aria-label="Tools"]'),
    name: "Tools for this book",
    what: "Hot seat, relationship weather, book club, sealed predictions, and your pinned questions.",
    say: "The tools change with the book. A novel gets hot seat and relationship weather; a textbook gets study tools.",
    act: { label: "Open Tools", run: click(q('nav[aria-label="Reader controls"] button[aria-label="Tools"]')) },
  },
  {
    at: read,
    ring: () => document.querySelector('button[aria-label^="Hold to talk to Saathi"]'),
    name: "Saathi: just say it",
    what: "One voice agent for the whole app. Hold Space, say what you want, it does the steps.",
    say: "Hold Space: 'read this page slowly in Hindi'. Saaras hears it, Saathi plans it, Bulbul reads it.",
  },
  {
    at: `${read}/brain`,
    ring: () => document.querySelector("main, #root > div"),
    name: "The story map",
    what: "People, places and open questions so far, each thread tied to the line that raised it.",
    say: "Everything I've read, as a map. Nothing past my page is on it.",
  },
  {
    at: "/you",
    ring: () => byText("section div", "PEOPLE")?.closest("section") ?? null,
    name: "Your reading life",
    what: "Every book, person and open question you've met, as a sky.",
    say: "This is what I've read, and everyone I've met in it.",
  },
  {
    at: "/you/memory",
    ring: () => document.querySelector("main") ?? null,
    name: "What the room remembers",
    what: "Everything it knows about you: see it, change it, erase it.",
    say: "It adapts how it shows the book, never what the book says, and you can see and erase every bit of it.",
  },
  {
    at: "/community",
    ring: () => byText("a, div", "READERS")?.closest("a, div[class*=rounded]") ?? null,
    name: "Read with people, spoiler-safe",
    what: "Every book has a room; you only see posts from pages you've reached.",
    say: "Readers discuss chapter by chapter. Posts from chapters I haven't read yet stay sealed.",
  },
];

export function Presenter({ navigate, path }: { navigate: Nav; path: () => string }) {
  const [on, setOn] = useState(() => new URLSearchParams(location.search).has("present") || sessionStorage.getItem("bb:present") === "1");
  const [i, setI] = useState(() => Number(sessionStorage.getItem("bb:present-step") ?? 0) || 0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const step = STEPS[Math.min(i, STEPS.length - 1)];

  useEffect(() => {
    sessionStorage.setItem("bb:present", on ? "1" : "0");
    sessionStorage.setItem("bb:present-step", String(i));
  }, [on, i]);

  // go to the step's screen once, when the step changes; after that the presenter may click anywhere
  const went = useRef(-1);
  useEffect(() => {
    if (!on) {
      went.current = -1;
      return;
    }
    if (went.current === i) return;
    went.current = i;
    if (path() !== step.at) navigate(step.at);
  }, [on, i, step, navigate, path]);

  // keep the ring on its target as screens load, scroll and animate
  const measure = useCallback(() => {
    const el = on ? step.ring() : null;
    setBox(el ? el.getBoundingClientRect() : null);
  }, [on, step]);
  useLayoutEffect(() => {
    if (!on) return;
    const el0 = step.ring();
    if (el0) {
      const r = el0.getBoundingClientRect();
      if (r.top < 70 || r.bottom > innerHeight - 140) el0.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    measure();
    const t = setInterval(measure, 300); // screens load lazily; poll briefly-cheaply for the target
    addEventListener("scroll", measure, true);
    addEventListener("resize", measure);
    return () => {
      clearInterval(t);
      removeEventListener("scroll", measure, true);
      removeEventListener("resize", measure);
    };
  }, [on, step, measure]);

  const go = useCallback((d: number) => setI((x) => Math.max(0, Math.min(STEPS.length - 1, x + d))), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as Element)?.closest?.("input,textarea,[contenteditable=true]")) return;
      if (e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setOn((v) => !v);
        return;
      }
      if (!on) return;
      const next = e.key === "]" || (e.shiftKey && e.key === "ArrowRight");
      const back = e.key === "[" || (e.shiftKey && e.key === "ArrowLeft");
      if (next || back) {
        e.preventDefault();
        e.stopImmediatePropagation();
        go(next ? 1 : -1);
      } else if (e.key === "\\" && step.act) {
        e.preventDefault();
        step.act.run();
      }
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [on, go, step]);

  if (!on) return null;
  const pad = 8;
  return (
    <>
      {/* the ring: never takes a click, so the feature under it works as usual */}
      <AnimatePresence>
        {box && (
          <motion.div
            key={i}
            aria-hidden
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1, left: box.left - pad, top: box.top - pad, width: Math.min(box.width, innerWidth - 16) + pad * 2, height: Math.min(box.height, innerHeight * 0.7) + pad * 2 }}
            exit={{ opacity: 0 }}
            transition={softSpring}
            className="pointer-events-none fixed z-[95] rounded-2xl ring-2 ring-maroon-3 shadow-[0_0_0_9999px_rgba(4,2,3,0.28),0_0_28px_rgba(var(--glow),0.75)]"
          />
        )}
      </AnimatePresence>
      <motion.aside
        role="region"
        aria-label="Presenter guide"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring}
        className="fixed bottom-4 left-4 z-[96] w-[min(380px,calc(100vw-2rem))] rounded-2xl border border-maroon-3/50 bg-room-2/95 p-4 font-sans text-ivory shadow-[0_30px_80px_-20px_rgba(0,0,0,1)] backdrop-blur-xl max-sm:bottom-auto max-sm:top-2"
      >
        <div className="flex items-center justify-between text-[11px] text-maroon-3 tabular-nums">
          <span>
            Feature {i + 1} of {STEPS.length}
          </span>
          <button onClick={() => setOn(false)} aria-label="Hide the guide (Shift+P)" className="text-ivory-3 hover:text-ivory">
            <X size={14} />
          </button>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={i} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={spring}>
            <h3 className="mt-1 font-serif text-xl leading-tight">{step.name}</h3>
            <p className="mt-1 text-[13px] text-ivory-2">{step.what}</p>
            <p className="mt-2 border-l-2 border-maroon-3/70 pl-2.5 font-serif text-[14px] text-ivory italic">“{step.say}”</p>
          </motion.div>
        </AnimatePresence>
        <div className="mt-3 flex items-center gap-2">
          <button onClick={() => go(-1)} disabled={i === 0} aria-label="Previous feature ([)" className="rounded-full border border-line-2 p-1.5 text-ivory-2 disabled:opacity-30">
            <ArrowLeft size={14} />
          </button>
          <button onClick={() => go(1)} disabled={i === STEPS.length - 1} aria-label="Next feature (])" className="rounded-full border border-line-2 p-1.5 text-ivory-2 disabled:opacity-30">
            <ArrowRight size={14} />
          </button>
          {step.act && (
            <button onClick={step.act.run} className="inline-flex items-center gap-1.5 rounded-full bg-maroon px-3 py-1 text-xs text-ivory hover:bg-maroon-2">
              <Play size={11} /> {step.act.label} <kbd className="opacity-70">\</kbd>
            </button>
          )}
          <div className="ml-auto flex gap-1">
            {STEPS.map((_, k) => (
              <button key={k} aria-label={`Feature ${k + 1}`} onClick={() => setI(k)} className={cx("h-1.5 rounded-full transition-all", k === i ? "w-4 bg-maroon-3" : "w-1.5 bg-ivory-3/40")} />
            ))}
          </div>
        </div>
      </motion.aside>
    </>
  );
}
