import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";
import { Link } from "react-router";
import { Brain, Headphones, Lock, Mail, MessageCircleQuestion, MessagesSquare, Music2, Square, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Envelope, Pin } from "@/lib/api";
import type { LooseThread } from "@/lib/threads";
import { bouncy, cx, softSpring, spring } from "@/ui/kit";
import { PinHead } from "./Pins";
import { DEMO_TOOLS } from "@/auth/demo";
import type { FeatureDef } from "@/features/types";

export type DeskTool = { def: FeatureDef; why?: string; active?: boolean };

// ---------- selection bar: tools come to the text ----------

export type Picked = { text: string; position: number; rect: DOMRect };

/** Watches text selections inside the page and reports what was picked and where. */
export function useSelection(container: RefObject<HTMLElement | null>) {
  const [picked, setPicked] = useState<Picked | null>(null);
  useEffect(() => {
    let late: ReturnType<typeof setTimeout>;
    const changed = () => {
      clearTimeout(late);
      late = setTimeout(() => {
        if (getSelection()?.toString().trim()) up();
      }, 450);
    };
    const up = () => {
      setTimeout(() => {
        const sel = getSelection();
        const text = sel?.toString().trim() ?? "";
        if (!sel || !text || text.length < 2 || !container.current || !sel.rangeCount) return setPicked(null);
        const range = sel.getRangeAt(0);
        if (!container.current.contains(range.commonAncestorContainer)) return setPicked(null);
        const p = (range.startContainer.parentElement?.closest("[data-start]") as HTMLElement | null)?.dataset.start;
        setPicked({ text: text.slice(0, 300), position: Number(p ?? 0), rect: range.getBoundingClientRect() });
      }, 10);
    };
    const clear = (e: KeyboardEvent) => e.key === "Escape" && setPicked(null);
    document.addEventListener("pointerup", up);
    document.addEventListener("keyup", clear);
    document.addEventListener("selectionchange", changed);
    return () => {
      clearTimeout(late);
      document.removeEventListener("selectionchange", changed);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("keyup", clear);
    };
  }, [container]);
  return { picked, clear: () => setPicked(null) };
}

export type LineActions = {
  keep: (p: Picked) => void;
  keepWord: (p: Picked) => void;
  voiceNote: (p: Picked) => void;
  comment: (p: Picked) => void;
  ask: (p: Picked) => void;
  lost: (p: Picked) => void;
  goingOn: (p: Picked) => void;
  hear: (p: Picked) => void;
  hearHindi: (p: Picked) => void;
  seal: (p: Picked) => void;
  pin: (q: string, position: number) => void;
  send: (p: Picked) => void;
};

const SAVES = new Set(["Keep", "Send", "Voice note", "Keep this word", "Comment", "I'm lost here", "Make a prediction here"]);

/** Hold or select a line: one menu with everything you can do to it. */
export function SelectionBar({
  picked,
  onClose,
  actions,
  lineTools = [],
  onLineTool,
  locked = false,
}: {
  /** no account: what needs saving shows a lock, and its action says so */
  locked?: boolean;
  picked: Picked | null;
  onClose: () => void;
  actions: LineActions;
  lineTools?: FeatureDef[];
  onLineTool?: (def: FeatureDef, picked: Picked) => void;
}) {
  const [pinning, setPinning] = useState(false);
  const [more, setMore] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    setPinning(false);
    setMore(false);
    setChoosing(false);
    setQ("");
  }, [picked]);
  useEffect(() => {
    if (!picked) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [picked, onClose]);
  if (!picked) return null;
  const short = picked.text.length > 40 ? picked.text.slice(0, 40) + "…" : picked.text;
  const done = () => {
    getSelection()?.removeAllRanges();
    onClose();
  };
  const oneWord = picked.text.split(/\s+/).length <= 3;
  type Item = [string, (p: Picked) => void];
  const first: Item[] = [
    ["Keep", actions.keep],
    ["Send", actions.send],
    ["Ask about this", actions.ask],
    ["Voice note", actions.voiceNote],
    ["Hear it read", actions.hear],
  ];
  const rest: Item[] = [
    ["Keep this word", actions.keepWord],
    ["Comment", actions.comment],
    ["I'm lost here", actions.lost],
    ["What's going on here", actions.goingOn],
    ["Hear it in Hindi", actions.hearHindi],
    ["Make a prediction here", actions.seal],
  ];
  // Send covers the share card
  const extra = lineTools.filter((d) => d.id !== "take_card");
  const words = [...new Set(picked.text.split(/\s+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "")).filter(Boolean))];
  const cell = "min-h-11 rounded-xl px-2 py-2 text-[13px] leading-tight text-ivory-2 hover:bg-white/[0.06] hover:text-ivory disabled:opacity-35";
  const button = ([label, run]: Item) => (
    <button
      key={label}
      type="button"
      role="menuitem"
      className={cell}
      onClick={() => {
        // a longer selection: ask which word
        if (run === actions.keepWord && !oneWord && !locked) return setChoosing(true);
        run(picked);
        done();
      }}
    >
      {label}
      {locked && SAVES.has(label) && <Lock size={10} aria-label="needs an account" className="ml-1 inline text-ivory-3" />}
    </button>
  );
  return (
    <motion.div
      role="menu"
      aria-label="This line"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={bouncy}
      className="scroll-thin fixed inset-x-2 bottom-[5.25rem] z-50 mx-auto max-h-[55dvh] max-w-xl overflow-y-auto rounded-2xl border border-line-2 bg-room-3 p-2 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.95)]"
      onPointerUp={(e) => e.stopPropagation()}
    >
      <p className="truncate px-2 pb-1 font-serif text-sm text-ivory-3 italic">“{short}”</p>
      {pinning ? (
        <form
          className="flex items-center gap-2 px-2"
          onSubmit={(e) => {
            e.preventDefault();
            actions.pin(q.trim() || `Why “${short}”?`, picked.position);
            done();
          }}
        >
          <PinHead size={11} />
          <input autoFocus aria-label="Your question" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`hm, why “${short}”?`} className="min-w-0 flex-1 bg-transparent py-2 font-serif text-[15px] text-ivory italic placeholder:text-ivory-3 focus:outline-none" />
          <button className="rounded-full bg-maroon px-3 py-1 text-xs text-ivory">pin</button>
        </form>
      ) : choosing ? (
        <div className="px-2">
          <p className="pb-1 text-xs text-ivory-3">Which word?</p>
          <div className="flex flex-wrap gap-1">
            {words.map((w) => (
              <button
                key={w}
                type="button"
                role="menuitem"
                className={cell}
                onClick={() => {
                  actions.keepWord({ ...picked, text: w });
                  done();
                }}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-0.5">
            {first.map(button)}
            <button type="button" role="menuitem" aria-expanded={more} className={cell} onClick={() => setMore((m) => !m)}>
              More ···
            </button>
          </div>
          {more && (
            <div className="mt-1.5 border-t border-line pt-1.5">
              <div className="grid grid-cols-3 gap-0.5">
                {rest.map(button)}
                <button
                  type="button"
                  role="menuitem"
                  className={cell}
                  onClick={() => {
                    if (!locked) return setPinning(true);
                    actions.pin("", picked.position);
                    done();
                  }}
                >
                  Pin a question
                  {locked && <Lock size={10} aria-label="needs an account" className="ml-1 inline text-ivory-3" />}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-0.5">
                {extra.map((d) => (
                  <button
                    key={d.id}
                    role="menuitem"
                    onClick={() => {
                      onLineTool?.(d, picked);
                      done();
                    }}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-ivory-2 hover:bg-white/[0.06] hover:text-ivory"
                  >
                    <d.icon size={13} />
                    {d.title}
                    {locked && !DEMO_TOOLS.has(d.id) && <Lock size={10} aria-label="needs an account" className="shrink-0 text-ivory-3" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </motion.div>
  );
}

// ---------- the dock: only what you reach for, waking as you come near ----------

export type DockItem = { id: string; label: string; icon: ReactNode; active?: boolean; badge?: number; onClick: () => void };

export function Dock({ items, awake }: { items: DockItem[]; awake: boolean }) {
  const mouseX = useMotionValue(Infinity);
  return (
    <motion.nav
      aria-label="Reader tools"
      initial={{ y: 80, opacity: 0 }}
      animate={{ y: awake ? 0 : 26, opacity: awake ? 1 : 0.35 }}
      transition={softSpring}
      onMouseMove={(e) => mouseX.set(e.pageX)}
      onMouseLeave={() => mouseX.set(Infinity)}
      className="fixed bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-end gap-2 rounded-[22px] border border-line-2 bg-room-2/80 px-3 pt-2.5 pb-2.5 shadow-[0_30px_80px_-30px_rgba(0,0,0,1),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-2xl"
    >
      {items.map((it) => (
        <DockButton key={it.id} item={it} mouseX={mouseX} />
      ))}
    </motion.nav>
  );
}

function DockButton({ item, mouseX }: { item: DockItem; mouseX: MotionValue<number> }) {
  const ref = useRef<HTMLButtonElement>(null);
  const dist = useTransform(mouseX, (x) => {
    const b = ref.current?.getBoundingClientRect();
    return b ? x - (b.left + b.width / 2) : Infinity;
  });
  const size = useSpring(useTransform(dist, [-140, 0, 140], [42, 60, 42]), { stiffness: 320, damping: 22 });
  const [hover, setHover] = useState(false);
  return (
    <motion.button
      ref={ref}
      style={{ width: size, height: size }}
      whileTap={{ scale: 0.9 }}
      onClick={item.onClick}
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
      aria-label={item.label}
      aria-pressed={item.active}
      className={cx(
        "relative grid place-items-center rounded-2xl transition-colors",
        item.active ? "bg-maroon text-ivory shadow-[0_10px_30px_-10px_rgba(var(--glow-deep),0.9)]" : "bg-white/[0.04] text-ivory-2 ring-1 ring-white/[0.06] hover:text-ivory",
      )}
    >
      {item.icon}
      {!!item.badge && <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-maroon-2 px-1 text-[9px] font-bold text-ivory">{item.badge}</span>}
      <AnimatePresence>
        {hover && (
          <motion.span initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={spring} className="pointer-events-none absolute -top-9 rounded-lg border border-line-2 bg-room-3 px-2.5 py-1 text-xs whitespace-nowrap text-ivory">
            {item.label}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

export const DockIcons = { Headphones, Square, MessageCircleQuestion, MessagesSquare, Mail, Brain, Music2, VolumeX };

// ---------- your desk: the Tools drawer ----------

const GROUPS = { understand: "Understand", play: "Play", remember: "Remember", share: "Share", more: "More" } as const;

// an unknown group must not make a tool vanish
function groupOf(d: FeatureDef): keyof typeof GROUPS {
  const g = (d as { group?: string }).group;
  return g && g in GROUPS ? (g as keyof typeof GROUPS) : "more";
}

export function Desk({
  open,
  onClose,
  picks,
  pins,
  envelopes,
  threads,
  onJump,
  onOpenEnvelope,
  tools = [],
  onTool,
  quick = [],
  simple,
  locked,
  lockedQuick = [],
}: {
  /** no account: which tools and which top actions wear a lock */
  locked?: (def: FeatureDef) => boolean;
  lockedQuick?: string[];
  open: boolean;
  onClose: () => void;
  /** the three for this book and chapter, each with its reason */
  picks: { def: FeatureDef; why: string }[];
  /** plain actions at the top (talk, seal, Brain, settings) */
  quick?: { label: string; run: () => void }[];
  /** kids: one list, no grouping */
  simple?: boolean;
  tools?: DeskTool[];
  onTool?: (def: FeatureDef) => void;
  pins: Pin[];
  envelopes: Envelope[];
  threads: LooseThread[];
  onJump: (position: number) => void;
  onOpenEnvelope: (e: Envelope) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, onClose]);
  // the three for this chapter lead; the rest wait behind one button so the sheet isn't a catalogue
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!open) setAll(false);
  }, [open]);
  const openPins = pins.filter((p) => !p.answered);
  const sealed = envelopes.filter((e) => e.status === "sealed");
  const bookThreads = threads.filter((t) => t.kind === "question" && !t.closed).slice(0, 6);
  if (!open) return null;
  const others = tools.map((t) => t.def).filter((d) => !picks.some((p) => p.def.id === d.id));
  const grouped = simple
    ? [["more", others] as const]
    : (Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => [g, others.filter((d) => groupOf(d) === g)] as const);
  const row = (def: FeatureDef, why: string, picked: boolean) => (
    <button
      key={def.id}
      type="button"
      onClick={() => {
        onTool?.(def);
        onClose();
      }}
      className="group flex w-full items-start gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/[0.04]"
    >
      <span className={cx("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border", picked ? "border-maroon-3/50 text-maroon-3" : "border-line-2 text-ivory-3")}>
        <def.icon size={14} />
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] text-ivory-2 group-hover:text-ivory">
          {def.title}
          {locked?.(def) && <Lock size={11} aria-label="needs an account" className="ml-1.5 inline text-ivory-3" />}
        </span>
        <span className="block text-[12px] leading-snug text-ivory-3">{why}</span>
      </span>
    </button>
  );
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} aria-hidden />
      <motion.div
        role="dialog"
        aria-label="Tools"
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={softSpring}
        className="scroll-thin fixed top-0 right-0 z-50 h-full w-[min(340px,100vw)] overflow-y-auto border-l border-line-2 bg-room-2 px-5 py-6 pb-28 shadow-[-30px_0_80px_-30px_rgba(0,0,0,0.95)]"
      >
        <button type="button" autoFocus onClick={onClose} className="readout float-right p-2 hover:text-ivory">
          CLOSE
        </button>
        {quick.length > 0 && (
          <div className="clear-both mb-5 grid grid-cols-2 gap-1.5 pt-2">
            {quick.map((a) => (
              <button
                key={a.label}
                type="button"
                onClick={() => {
                  onClose();
                  a.run();
                }}
                className="rounded-full border border-line-2 px-3 py-1.5 text-[13px] text-ivory-2 hover:text-ivory"
              >
                {a.label}
                {lockedQuick.includes(a.label) && <Lock size={11} aria-label="needs an account" className="ml-1.5 inline text-ivory-3" />}
              </button>
            ))}
          </div>
        )}
        {picks.length > 0 && (
          <section className="mb-6">
            <div className="kicker mb-2">For this chapter</div>
            {picks.map((p) => row(p.def, p.why, true))}
          </section>
        )}
        {others.length > 0 && !all && (picks.length > 0 || simple) && (
          <button type="button" onClick={() => setAll(true)} className="mb-6 w-full rounded-xl border border-line-2 px-3 py-2.5 text-left text-[13px] text-ivory-2 hover:border-maroon-3/50 hover:text-ivory">
            More for this book · {others.length}
          </button>
        )}
        {(all || (picks.length === 0 && !simple)) && grouped.map(
          ([g, list]) =>
            list.length > 0 && (
              <section key={g} className="mb-5">
                <div className="kicker mb-2">{simple ? "More to try" : GROUPS[g]}</div>
                {list.map((d) => row(d, d.blurb, false))}
              </section>
            ),
        )}
        <div className="kicker mb-1">Your desk</div>
        <h3 className="font-serif text-2xl text-ivory">What you're waiting on</h3>

        <section className="mt-7">
          <div className="kicker mb-3">Pinned questions · {openPins.length}</div>
          {openPins.length === 0 && <p className="font-serif text-sm text-ivory-3 italic">Select a line and pin a question; the book will tell you when it answers.</p>}
          <div className="space-y-3">
            {pins.map((p, i) => (
              <motion.button
                key={p.id}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...spring, delay: 0.03 * i }}
                onClick={() => p.position != null && onJump(p.answered && p.answer_position != null ? p.answer_position : p.position)}
                className="flex w-full items-start gap-3 text-left"
              >
                <span className="mt-0.5">
                  <PinHead size={12} answered={p.answered} />
                </span>
                <span className={cx("font-serif text-[15px] leading-snug", p.answered ? "text-ivory-3 line-through decoration-ivory-3/40" : "text-ivory-2 hover:text-ivory")}>{p.question}</span>
              </motion.button>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <div className="kicker mb-3">Sealed guesses · {sealed.length}</div>
          {envelopes.length === 0 && <p className="font-serif text-sm text-ivory-3 italic">Make a prediction from Tools; it opens itself when the story gets there.</p>}
          <div className="grid grid-cols-2 gap-3">
            {envelopes.map((e, i) => (
              <motion.button
                key={e.id}
                initial={{ opacity: 0, y: 10, rotate: 0 }}
                animate={{ opacity: 1, y: 0, rotate: ((i % 3) - 1) * 2 }}
                whileHover={{ y: -3, rotate: 0 }}
                transition={{ ...spring, delay: 0.03 * i }}
                onClick={() => e.status === "opened" && onOpenEnvelope(e)}
                className="relative h-20 rounded-[4px] bg-[#e7dccb] p-2 text-left shadow-[0_10px_24px_-10px_rgba(0,0,0,0.8)]"
                title={e.question}
              >
                <span className="absolute inset-x-0 top-0 h-9" style={{ clipPath: "polygon(0 0,100% 0,50% 100%)", background: e.status === "opened" ? "transparent" : "#d6c8b2" }} />
                {e.status === "sealed" ? (
                  <span className="absolute top-6 left-1/2 h-5 w-5 -translate-x-1/2 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #c4485a, #8e1f2f 60%, #4f0d17)" }} />
                ) : (
                  <span className="absolute right-2 bottom-1.5 left-2 font-serif text-[11px] leading-tight text-[#3b2c1c] italic">opened · tap to read</span>
                )}
              </motion.button>
            ))}
          </div>
        </section>

        {bookThreads.length > 0 && (
          <section className="mt-8">
            <div className="kicker mb-3">The book's open questions</div>
            <ul className="space-y-2.5">
              {bookThreads.map((t) => (
                <li key={t.id}>
                  <button onClick={() => t.position != null && onJump(t.position)} className="group flex items-start gap-2.5 text-left">
                    <span className="mt-2.5 h-px w-5 shrink-0 bg-maroon-3 transition-all group-hover:w-8" />
                    <span className="font-serif text-[15px] leading-snug text-ivory-2 group-hover:text-ivory">{t.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Link to="/room-guide" className="mt-8 block text-sm text-ivory-3 underline hover:text-ivory">
          Room guide: every tool, what it does, and when it appears
        </Link>
      </motion.div>
    </>
  );
}
