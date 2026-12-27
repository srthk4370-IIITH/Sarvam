"use client";

import { AnimatePresence, motion } from "motion/react";
import { MapPin, MessageCircleQuestion, MessagesSquare, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Entity } from "@/lib/api-living";
import { revisitImpression, saveImpression, type Impression } from "@/lib/api-genre";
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
  bookId,
  position,
  impression,
  onImpression,
}: {
  entity: Entity | null;
  anchor: HTMLElement | null;
  pinsAbout: string[];
  onClose: () => void;
  onTalk: (name: string) => void;
  onAsk: (q: string) => void;
  onPin: (q: string) => void;
  bookId: string;
  position: number;
  /** the reader's first-impression word for this character, if any (RD3) */
  impression: Impression | null;
  onImpression: () => void;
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
            {entity.summary_so_far &&
              (entity.summary_so_far.startsWith("\u201c") ? (
                <p className="mt-3 font-serif text-[15px] leading-relaxed text-text-2 italic">
                  <span className="label mr-1 not-italic">first seen</span> {entity.summary_so_far}
                </p>
              ) : (
                <p className="mt-3 font-serif text-[15px] leading-relaxed text-text-2">{entity.summary_so_far}</p>
              ))}
            {person && (
              <FirstImpression
                key={entity.id}
                bookId={bookId}
                position={position}
                name={entity.name}
                ask={!!entity.impression_prompt}
                impression={impression}
                onDone={onImpression}
              />
            )}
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

/**
 * RD3 First impressions: one word early on; at a turning point the card asks "you said proud.
 * Still?" The reader's own word, held up against the story (self-reference, hypercorrection).
 */
function FirstImpression({
  bookId,
  position,
  name,
  ask,
  impression,
  onDone,
}: {
  bookId: string;
  position: number;
  name: string;
  ask: boolean;
  impression: Impression | null;
  onDone: () => void;
}) {
  const [word, setWord] = useState("");
  const [changing, setChanging] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const charName = impression?.character ?? name;

  if (said) return <p className="mt-3 font-serif text-sm text-glow-2 italic">{said}</p>;

  if (impression?.revisit && !impression.revisited)
    return (
      <div className="mt-3 rounded-xl border border-glow/30 bg-glow/[0.06] p-3">
        <p className="font-serif text-[15px] text-text">
          You said <em className="text-glow-2">{impression.word}</em>. Still?
        </p>
        {impression.turning_point?.what && <p className="mt-1 text-xs text-text-3">since then: {impression.turning_point.what}</p>}
        {changing ? (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!word.trim()) return;
              void revisitImpression(bookId, { character: charName, still: false, new_word: word.trim(), position }).then(onDone).catch(() => {});
              setSaid(`From “${impression.word}” to “${word.trim()}”. Noted in your margin.`);
            }}
          >
            <input autoFocus value={word} onChange={(e) => setWord(e.target.value)} placeholder="now…" className="min-w-0 flex-1 border-b border-line-2 bg-transparent text-sm text-text focus:border-glow/60 focus:outline-none" />
            <button className="text-xs text-glow">keep</button>
          </form>
        ) : (
          <div className="mt-2 flex gap-2">
            <button
              onClick={() => {
                void revisitImpression(bookId, { character: charName, still: true, position }).then(onDone).catch(() => {});
                setSaid(`Still “${impression.word}”. You read them early.`);
              }}
              className="rounded-full border border-line-2 px-3 py-1 text-xs text-text-2 hover:border-glow/50 hover:text-text"
            >
              still
            </button>
            <button onClick={() => setChanging(true)} className="rounded-full border border-line-2 px-3 py-1 text-xs text-text-2 hover:border-glow/50 hover:text-text">
              not any more
            </button>
          </div>
        )}
      </div>
    );

  if (impression)
    return (
      <p className="mt-3 text-xs text-text-3">
        your first word: <em className="font-serif text-sm text-text-2">{impression.word}</em>
      </p>
    );

  if (!ask) return null;
  return (
    <form
      className="mt-3 flex items-center gap-2 rounded-xl border border-line px-3 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        const w = word.trim().split(/\s+/)[0];
        if (!w) return;
        void saveImpression(bookId, name, w, position).then(onDone).catch(() => {});
        setSaid(`“${w}”. The book will check back with you.`);
      }}
    >
      <span className="text-xs text-text-3">first impression?</span>
      <input
        value={word}
        onChange={(e) => setWord(e.target.value)}
        placeholder="one word"
        aria-label={`One word for ${name}`}
        className="min-w-0 flex-1 bg-transparent font-serif text-sm text-text italic placeholder:text-text-3 focus:outline-none"
      />
    </form>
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
