import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Brain, CornerDownLeft, Headphones, Mail, MessageCircleQuestion, MessagesSquare, Music2, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cx, softSpring, spring } from "@/ui/kit";
import { Mic } from "./Mic";

export type Command = { id: string; label: string; hint?: string; icon: ReactNode; run: () => void; keys?: string };

/**
 * The one control at the bottom (Farsight's centre pill): "Ask the book… /". It opens upward into
 * a command line: type a question (Enter asks the book), or pick an action; speak instead with
 * the mic. Everything else in the reader arrives on its own.
 */
export function CommandLine({
  open,
  setOpen,
  commands,
  onAsk,
  language,
  awake,
  extra,
}: {
  /** more matches for a typed query (every feature in the registry) */
  extra?: (q: string) => Command[];
  open: boolean;
  setOpen: (o: boolean) => void;
  commands: Command[];
  onAsk: (q: string) => void;
  language: string;
  awake: boolean;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  useEffect(() => {
    if (!open) setQ("");
    setSel(0);
  }, [open]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target as Element)?.closest?.("input,textarea")) {
        e.preventDefault();
        setOpen(true);
      }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [setOpen]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return commands;
    const own = commands.filter((c) => c.label.toLowerCase().includes(t) || c.hint?.toLowerCase().includes(t));
    const more = (extra?.(t) ?? []).filter((c) => !own.some((o) => o.id === c.id));
    // anything typed can also go to the voice agent, which can do several things at once
    const agent: Command = { id: "agent", label: `Ask Saathi: “${q.trim()}”`, hint: "the voice agent · does it for you", icon: <Sparkles size={16} />, run: () => window.dispatchEvent(new CustomEvent("bb:agent-text", { detail: q.trim() })) };
    return [...[...own, ...more].slice(0, 8), agent];
  }, [q, commands, extra]);

  return (
    <>
      <AnimatePresence>{open && <motion.div className="fixed inset-0 z-40 bg-[rgba(4,2,3,0.5)] backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />}</AnimatePresence>
      <motion.div layout transition={softSpring} className={cx("fixed bottom-5 left-1/2 z-50 -translate-x-1/2", open ? "w-[min(600px,94vw)]" : "hidden w-auto md:block")} animate={{ opacity: open || awake ? 1 : 0.55 }}>
        {open ? (
          <motion.div layoutId="cmd" transition={softSpring} className="overflow-hidden rounded-2xl border border-line-2 bg-room-2/95 shadow-[0_40px_100px_-30px_rgba(0,0,0,1)] backdrop-blur-2xl">
            <div className="max-h-[50vh] overflow-y-auto p-2">
              {q.trim() && (
                <button onClick={() => { onAsk(q.trim()); setOpen(false); }} className={cx("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", sel === -1 ? "bg-white/[0.06]" : "hover:bg-white/[0.04]")}>
                  <MessageCircleQuestion size={16} className="text-maroon-3" />
                  <span className="flex-1 truncate text-sm text-ivory">Ask the book: <span className="font-serif italic">“{q.trim()}”</span></span>
                  <CornerDownLeft size={13} className="text-ivory-3" />
                </button>
              )}
              {list.map((c, i) => (
                <motion.button
                  key={c.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...spring, delay: i * 0.025 }}
                  onMouseEnter={() => setSel(i)}
                  onClick={() => { c.run(); setOpen(false); }}
                  className={cx("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", sel === i && !q.trim() ? "bg-white/[0.06]" : "hover:bg-white/[0.04]")}
                >
                  <span className="text-ivory-2">{c.icon}</span>
                  <span className="flex-1 text-sm text-ivory">{c.label}</span>
                  {c.hint && <span className="readout">{c.hint}</span>}
                  {c.keys && <kbd className="readout rounded border border-line-2 px-1.5">{c.keys}</kbd>}
                </motion.button>
              ))}
            </div>
            <form
              className="flex items-center gap-2 border-t border-line p-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (q.trim() && !list.length) {
                  onAsk(q.trim());
                  setOpen(false);
                } else if (q.trim()) {
                  onAsk(q.trim());
                  setOpen(false);
                } else list[sel]?.run();
              }}
            >
              <Mic language={language} onText={(t) => { onAsk(t); setOpen(false); }} size={38} />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setOpen(false);
                  if (e.key === "ArrowDown") setSel((s) => Math.min(s + 1, list.length - 1));
                  if (e.key === "ArrowUp") setSel((s) => Math.max(s - 1, 0));
                }}
                placeholder="Ask the book anything, or choose…"
                className="min-w-0 flex-1 bg-transparent px-1 text-[15px] text-ivory placeholder:text-ivory-3 focus:outline-none"
              />
              <button className="grid h-9 w-9 place-items-center rounded-full bg-maroon text-ivory" aria-label="Go">
                <ArrowUp size={15} />
              </button>
            </form>
          </motion.div>
        ) : (
          <motion.button layoutId="cmd" transition={softSpring} onClick={() => setOpen(true)} whileHover={{ y: -2 }} className="group flex items-center gap-3 rounded-full border border-line-2 bg-room-2/85 py-2 pr-2.5 pl-4 shadow-[0_20px_60px_-20px_rgba(0,0,0,1)] backdrop-blur-xl">
            <MessageCircleQuestion size={15} className="text-maroon-3" />
            <span className="text-sm text-ivory-2 group-hover:text-ivory">Ask the book…</span>
            <kbd className="readout rounded border border-line-2 px-1.5">/</kbd>
          </motion.button>
        )}
      </motion.div>
    </>
  );
}

export const CmdIcons = { Headphones, MessagesSquare, Mail, Brain, Music2 };
