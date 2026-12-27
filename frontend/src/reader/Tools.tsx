import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";
import { Brain, Headphones, Lightbulb, Mail, MessageCircleQuestion, MessagesSquare, Music2, Send as SendIcon, Square, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Envelope, Pin } from "@/lib/api";
import type { LooseThread } from "@/lib/threads";
import { bouncy, cx, softSpring, spring } from "@/ui/kit";
import { PinHead } from "./Pins";
import type { FeatureDef } from "@/features/types";

export type DeskTool = { def: FeatureDef; why?: string; active?: boolean };

// ---------- selection bar: tools come to the text ----------

export type Picked = { text: string; position: number; rect: DOMRect };

/** Watches text selections inside the page and reports what was picked and where. */
export function useSelection(container: RefObject<HTMLElement | null>) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const held = useRef(0);
  useEffect(() => {
    const up = () => {
      // a long press just chose a whole line: lifting the finger must not clear it
      if (Date.now() - held.current < 900) return;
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
    return () => {
      document.removeEventListener("pointerup", up);
      document.removeEventListener("keyup", clear);
    };
  }, [container]);
  return {
    picked,
    clear: () => setPicked(null),
    /** hold-a-line on a phone: pick a whole passage without the phone's own selection */
    hold: (p: Picked) => {
      held.current = Date.now();
      setPicked(p);
    },
  };
}

export function SelectionBar({
  picked,
  onAsk,
  onExplain,
  onPin,
  onClose,
  lineTools = [],
  onLineTool,
  onSend,
  extra,
}: {
  onSend?: (picked: Picked) => void;
  /** more controls at the end of the bar (the favourite heart) */
  extra?: (picked: Picked) => ReactNode;
  lineTools?: FeatureDef[];
  onLineTool?: (def: FeatureDef, picked: Picked) => void;
  picked: Picked | null;
  onAsk: (q: string) => void;
  onExplain: (text: string) => void;
  onPin: (q: string, position: number) => void;
  onClose: () => void;
}) {
  const [pinning, setPinning] = useState(false);
  const [more, setMore] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    setPinning(false);
    setMore(false);
    setQ("");
  }, [picked]);
  if (!picked) return null;
  const half = innerWidth < 640 ? 130 : 240;
  const x = Math.max(half, Math.min(innerWidth - half, picked.rect.left + picked.rect.width / 2));
  const y = picked.rect.top - 12;
  const short = picked.text.length > 40 ? picked.text.slice(0, 40) + "…" : picked.text;
  return (
    <AnimatePresence>
      <motion.div
        key={picked.text}
        initial={{ opacity: 0, y: 8, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0 }}
        transition={bouncy}
        className="fixed z-50 -translate-x-1/2 -translate-y-full"
        style={{ left: x, top: y }}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-0.5 rounded-full border border-line-2 bg-room-3/95 p-1 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.95)] backdrop-blur-xl">
          {pinning ? (
            <form
              className="flex items-center gap-2 px-2"
              onSubmit={(e) => {
                e.preventDefault();
                onPin(q.trim() || `Why “${short}”?`, picked.position);
                getSelection()?.removeAllRanges();
                onClose();
              }}
            >
              <PinHead size={11} />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`hm, why “${short}”?`} className="w-64 bg-transparent py-1.5 font-serif text-[15px] text-ivory italic placeholder:text-ivory-3 focus:outline-none" />
              <button className="rounded-full bg-maroon px-3 py-1 text-xs text-ivory">pin</button>
            </form>
          ) : (
            <>
              <BarItem icon={<MessageCircleQuestion size={14} />} label="Ask" onClick={() => { onAsk(`About “${short}”: `); onClose(); }} />
              <BarItem icon={<Lightbulb size={14} />} label="Explain" onClick={() => { onExplain(picked.text); onClose(); }} />
              <BarItem icon={<PinHead size={9} />} label="Pin a question" onClick={() => setPinning(true)} />
              {onSend && <BarItem icon={<SendIcon size={14} />} label="Send" onClick={() => { onSend(picked); getSelection()?.removeAllRanges(); onClose(); }} />}
              {extra?.(picked)}
              {lineTools.length > 0 && <BarItem icon={<span className="font-mono text-[11px]">···</span>} label="More" onClick={() => setMore((m) => !m)} />}
            </>
          )}
        </div>
        <AnimatePresence>
          {more && !pinning && (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-1.5 grid max-h-64 grid-cols-2 gap-0.5 overflow-y-auto rounded-2xl border border-line-2 bg-room-3/95 p-1 backdrop-blur-xl">
              {lineTools.map((d) => (
                <button
                  key={d.id}
                  onClick={() => {
                    onLineTool?.(d, picked);
                    onClose();
                  }}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-ivory-2 hover:bg-white/[0.06] hover:text-ivory"
                >
                  <d.icon size={13} />
                  {d.title}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </AnimatePresence>
  );
}

export function BarItem({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.94 }} transition={bouncy} onClick={onClick} aria-label={label} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 whitespace-nowrap sm:px-3 text-[13px] text-ivory-2 hover:bg-white/[0.06] hover:text-ivory">
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </motion.button>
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

// ---------- your desk: the right edge, a drawer of your things ----------

export function Desk({
  pins,
  envelopes,
  threads,
  onJump,
  onOpenEnvelope,
  tools = [],
  onTool,
}: {
  tools?: DeskTool[];
  onTool?: (def: FeatureDef) => void;
  pins: Pin[];
  envelopes: Envelope[];
  threads: LooseThread[];
  onJump: (position: number) => void;
  onOpenEnvelope: (e: Envelope) => void;
}) {
  const [open, setOpen] = useState(false);
  const openPins = pins.filter((p) => !p.answered);
  const sealed = envelopes.filter((e) => e.status === "sealed");
  const count = openPins.length + sealed.length + tools.filter((t) => t.active).length;
  const bookThreads = threads.filter((t) => t.kind === "question" && !t.closed).slice(0, 6);
  return (
    <div className="fixed top-0 right-0 bottom-0 z-40 hidden md:block" onMouseLeave={() => setOpen(false)}>
      {/* the tab */}
      <motion.button
        onMouseEnter={() => setOpen(true)}
        onClick={() => setOpen((o) => !o)}
        animate={{ x: open ? -340 : 0 }}
        transition={softSpring}
        className="absolute top-1/2 right-0 flex -translate-y-1/2 flex-col items-center gap-3 rounded-l-2xl border border-r-0 border-line-2 bg-room-2/85 px-2.5 py-5 backdrop-blur-xl"
        aria-label="Your desk: pins and sealed guesses"
      >
        <span className="text-[10px] font-semibold tracking-[0.2em] text-ivory-3 uppercase [writing-mode:vertical-rl]">{tools.length ? "desk · tools" : "your desk"}</span>
        <span className="flex flex-col items-center gap-1.5">
          {openPins.slice(0, 3).map((p) => (
            <PinHead key={p.id} size={9} />
          ))}
          {sealed.slice(0, 3).map((e) => (
            <span key={e.id} className="block h-2.5 w-3.5 rounded-[1px] bg-[#e7dccb] shadow-[inset_0_-4px_0_rgba(0,0,0,0.08)]" />
          ))}
        </span>
        {count > 0 && <span className="text-[11px] font-bold text-maroon-3 tabular-nums">{count}</span>}
      </motion.button>
      {/* the drawer */}
      <motion.div
        initial={false}
        animate={{ x: open ? 0 : 360 }}
        transition={softSpring}
        className="scroll-thin absolute top-0 right-0 h-full w-[340px] overflow-y-auto border-l border-line-2 bg-room-2/95 px-6 py-8 shadow-[-30px_0_80px_-30px_rgba(0,0,0,0.95)] backdrop-blur-2xl"
      >
        {tools.length > 0 && (
          <section className="mb-9">
            <div className="kicker mb-1">tools for this book</div>
            <h3 className="font-serif text-2xl text-ivory">Reach for one</h3>
            <div className="mt-4 space-y-1.5">
              {tools.map((t, i) => (
                <motion.button
                  key={t.def.id}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: open ? 1 : 0, x: open ? 0 : 20 }}
                  transition={{ ...spring, delay: open ? 0.03 * i : 0 }}
                  onClick={() => onTool?.(t.def)}
                  className="group flex w-full items-start gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/[0.04]"
                >
                  <span className={cx("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border", t.active ? "border-maroon-3/50 text-maroon-3" : "border-line-2 text-ivory-3")}>
                    <t.def.icon size={14} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] text-ivory-2 group-hover:text-ivory">{t.def.title}</span>
                    <span className="readout block truncate text-[9.5px]">{t.why ? t.why.toUpperCase() : t.def.blurb}</span>
                  </span>
                </motion.button>
              ))}
            </div>
          </section>
        )}
        <div className="kicker mb-1">your desk</div>
        <h3 className="font-serif text-2xl text-ivory">What you're waiting on</h3>

        <section className="mt-7">
          <div className="kicker mb-3">pinned questions · {openPins.length}</div>
          {openPins.length === 0 && <p className="font-serif text-sm text-ivory-3 italic">Select a line and pin a question; the book will tell you when it answers.</p>}
          <div className="space-y-3">
            {pins.map((p, i) => (
              <motion.button
                key={p.id}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: open ? 1 : 0, x: open ? 0 : 20 }}
                transition={{ ...spring, delay: open ? 0.05 * i : 0 }}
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
          <div className="kicker mb-3">sealed guesses · {sealed.length}</div>
          {envelopes.length === 0 && <p className="font-serif text-sm text-ivory-3 italic">Seal a guess from the dock; it opens itself when the story gets there.</p>}
          <div className="grid grid-cols-2 gap-3">
            {envelopes.map((e, i) => (
              <motion.button
                key={e.id}
                initial={{ opacity: 0, y: 10, rotate: 0 }}
                animate={{ opacity: open ? 1 : 0, y: open ? 0 : 10, rotate: ((i % 3) - 1) * 2 }}
                whileHover={{ y: -3, rotate: 0 }}
                transition={{ ...spring, delay: open ? 0.05 * i : 0 }}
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
            <div className="kicker mb-3">the book's open questions</div>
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
      </motion.div>
    </div>
  );
}
