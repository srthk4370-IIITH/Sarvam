"use client";

import { AnimatePresence, motion } from "motion/react";
import { MapPin, MessageCircleQuestion, MessagesSquare, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Entity } from "@/lib/api-living";
import { ease } from "@/components/ui";

/**
 * A presence card beside a tapped name: who they are *so far* (never further), and the ways in:
 * talk to them, ask about them, pin a question. Esc or a click outside closes it.
 */
export function PresenceCard({
  entity,
  anchor,
  pinsAbout,
  onClose,
  onTalk,
  onAsk,
  onPin,
}: {
  entity: Entity | null;
  anchor: HTMLElement | null;
  pinsAbout: string[];
  onClose: () => void;
  onTalk: (name: string) => void;
  onAsk: (q: string) => void;
  onPin: (q: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; above: boolean } | null>(null);
  const [pinText, setPinText] = useState("");

  useLayoutEffect(() => {
    if (!anchor || !entity) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const w = 320;
      const x = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2));
      const above = r.bottom + 260 > window.innerHeight;
      setPos({ x, y: above ? r.top - 10 : r.bottom + 10, above });
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [anchor, entity]);

  useEffect(() => {
    if (!entity) return;
    queueMicrotask(() => setPinText(""));
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const click = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && e.target !== anchor) onClose();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", click);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", click);
    };
  }, [entity, anchor, onClose]);

  const person = entity?.kind === "person";
  return (
    <AnimatePresence>
      {entity && pos && (
        <motion.div
          ref={ref}
          key={entity.id}
          role="dialog"
          aria-label={entity.name}
          initial={{ opacity: 0, y: pos.above ? 6 : -6, scale: 0.97, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.98, filter: "blur(3px)" }}
          transition={{ duration: 0.28, ease }}
          className="fixed z-50 w-80 overflow-hidden rounded-2xl border border-line-2 bg-[#0e0e12]/95 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.95)] backdrop-blur-xl"
          style={{ left: pos.x, top: pos.y, translate: pos.above ? "0 -100%" : undefined }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -top-16 -left-10 h-40 w-40 rounded-full blur-3xl"
            style={{ background: person ? "rgba(143,163,255,0.22)" : "rgba(108,201,176,0.2)" }}
          />
          <div className="relative p-4">
            <div className="flex items-start gap-3">
              <div
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full font-serif text-xl"
                style={{
                  background: person
                    ? "radial-gradient(circle at 35% 30%, rgba(255,179,158,0.45), rgba(143,163,255,0.12))"
                    : "radial-gradient(circle at 35% 30%, rgba(108,201,176,0.45), rgba(108,201,176,0.08))",
                  boxShadow: "0 0 24px -6px var(--glow)",
                  color: "var(--glow-2)",
                }}
              >
                {person ? initial(entity.name) : <MapPin size={18} />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="label">{person ? "so far" : "a place you've been"}</div>
                <div className="font-serif text-lg leading-tight text-text">{entity.name}</div>
              </div>
              <button onClick={onClose} aria-label="Close" className="text-text-3 hover:text-text">
                <X size={14} />
              </button>
            </div>
            {entity.summary_so_far && <p className="mt-3 font-serif text-[15px] leading-relaxed text-text-2">{entity.summary_so_far}</p>}
            {pinsAbout.length > 0 && (
              <p className="mt-2 text-xs text-glow-2/80">
                You wondered: “{pinsAbout[0]}”
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {person && entity.can_talk && (
                <button
                  onClick={() => onTalk(entity.name)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-glow px-3.5 py-1.5 text-sm text-ink shadow-[0_0_20px_-4px_var(--glow)] transition hover:brightness-110"
                >
                  <MessagesSquare size={14} /> Talk to {short(entity.name)}
                </button>
              )}
              <button
                onClick={() => onAsk(person ? `What do I know about ${entity.name} so far?` : `What has happened at ${entity.name} so far?`)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line-2 px-3 py-1.5 text-sm text-text-2 transition hover:border-glow/50 hover:text-text"
              >
                <MessageCircleQuestion size={14} /> Ask
              </button>
            </div>
            <form
              className="mt-3 flex items-center gap-2 border-t border-line pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (pinText.trim()) {
                  onPin(pinText.trim());
                  onClose();
                }
              }}
            >
              <span className="font-serif text-sm text-text-3 italic">hm,</span>
              <input
                value={pinText}
                onChange={(e) => setPinText(e.target.value)}
                placeholder={person ? `what is ${short(entity.name)} hiding?` : "what happens here?"}
                aria-label="Pin a question"
                className="min-w-0 flex-1 bg-transparent text-sm text-text placeholder:text-text-3 focus:outline-none"
              />
            </form>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function short(name: string) {
  const bare = name.replace(/^(mr|mrs|ms|miss|dr|sir|lady|lord|captain|colonel)\.?\s+/i, "");
  return /^(mr|mrs|ms|miss|dr|sir|lady|lord)\.?\s/i.test(name) && bare.split(" ").length === 1 ? name : bare.split(" ")[0];
}

export function initial(name: string) {
  const bare = name.replace(/^(mr|mrs|ms|miss|dr|sir|lady|lord|captain|colonel)\.?\s+/i, "");
  return (bare[0] ?? name[0] ?? "?").toUpperCase();
}
