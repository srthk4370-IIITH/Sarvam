"use client";

import { AnimatePresence, motion } from "motion/react";
import { CornerDownLeft, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Kbd, cx, ease } from "@/components/ui";

export type Command = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon?: ReactNode;
  keywords?: string;
  shortcut?: string;
  run: () => void;
};

function score(c: Command, q: string) {
  if (!q) return 1;
  const hay = `${c.label} ${c.keywords ?? ""} ${c.group}`.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  for (const w of words) {
    const i = hay.indexOf(w);
    if (i < 0) return 0;
    s += i === 0 ? 3 : hay[i - 1] === " " ? 2 : 1;
  }
  return s;
}

/**
 * The "/" command bar. Type to filter commands; anything typed can also become a free-text action
 * (in the reader: "Ask the book: …"). Arrow keys move, Enter runs, Esc closes.
 */
export function CommandBar({
  open,
  onClose,
  commands,
  placeholder = "Search or jump to…",
  freeText,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  commands: Command[];
  placeholder?: string;
  /** Turn typed text into a top action, e.g. ask the book. */
  freeText?: { label: (q: string) => string; run: (q: string) => void; icon?: ReactNode };
  /** extra tools under the list (voice command, rewind) */
  footer?: ReactNode;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setQ("");
      setSel(0);
    });
    const t = setTimeout(() => input.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [open]);

  const items = useMemo(() => {
    const ranked = commands
      .map((c) => ({ c, s: score(c, q.trim()) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.c)
      .slice(0, 40);
    if (freeText && q.trim().length > 1) {
      const t = q.trim();
      const free = { id: "__free", label: freeText.label(t), group: "Ask", icon: freeText.icon, run: () => freeText.run(t) } as Command;
      // a question goes first; a query that clearly names a command keeps the command first
      const questionLike = !ranked.length || t.includes("?") || t.split(/\s+/).length > 3 || /^(who|what|why|how|where|when|is|did|does)\b/i.test(t);
      return questionLike ? [free, ...ranked] : [...ranked, free];
    }
    return ranked;
  }, [commands, q, freeText]);

  const groups = useMemo(() => {
    const g: { name: string; items: { c: Command; i: number }[] }[] = [];
    items.forEach((c, i) => {
      let grp = g.find((x) => x.name === c.group);
      if (!grp) g.push((grp = { name: c.group, items: [] }));
      grp.items.push({ c, i });
    });
    return g;
  }, [items]);

  useEffect(() => {
    list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  function run(c: Command | undefined) {
    if (!c) return;
    onClose();
    // let the bar close before the action opens its own surface
    setTimeout(c.run, 20);
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-[80] bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command bar"
            className="glass fixed top-[12vh] left-1/2 z-[90] w-[min(620px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-2xl"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.22, ease }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(s + 1, items.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(s - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(items[sel]);
              }
            }}
          >
            <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
              <Search size={16} className="text-text-3" />
              <input
                ref={input}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSel(0);
                }}
                placeholder={placeholder}
                aria-label={placeholder}
                className="min-w-0 flex-1 bg-transparent text-[15px] text-text placeholder:text-text-3 focus:outline-none"
              />
              <Kbd>esc</Kbd>
            </div>
            <div ref={list} className="scrollbar-thin max-h-[52vh] overflow-y-auto py-2" role="listbox">
              {groups.map((g) => (
                <div key={g.name} className="pb-1">
                  <div className="label px-4 pt-2 pb-1">{g.name}</div>
                  {g.items.map(({ c, i }) => (
                    <button
                      key={c.id}
                      data-i={i}
                      role="option"
                      aria-selected={i === sel}
                      onMouseMove={() => setSel(i)}
                      onClick={() => run(c)}
                      className={cx(
                        "flex w-full items-center gap-3 px-4 py-2 text-left text-sm transition",
                        i === sel ? "bg-white/[0.06] text-text" : "text-text-2",
                      )}
                    >
                      <span className={cx("grid w-5 place-items-center", i === sel ? "text-glow" : "text-text-3")}>
                        {c.icon}
                      </span>
                      <span className="flex-1 truncate">{c.label}</span>
                      {c.hint && <span className="readout hidden truncate text-text-3 sm:inline">{c.hint}</span>}
                      {c.shortcut && <Kbd>{c.shortcut}</Kbd>}
                      {i === sel && <CornerDownLeft size={13} className="text-text-3" />}
                    </button>
                  ))}
                </div>
              ))}
              {!items.length && <p className="px-4 py-6 text-center text-sm text-text-3">Nothing matches.</p>}
            </div>
            {footer && <div className="border-t border-line px-4 py-3">{footer}</div>}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/** Open on "/" (or Ctrl/Cmd+K) unless typing in a field. */
export function useSlashKey(onOpen: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target;
      const typing = t instanceof Element && t.closest("input, textarea, select, [contenteditable=true]");
      if ((e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        onOpen();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpen, enabled]);
}
