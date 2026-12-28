import { AnimatePresence, motion } from "motion/react";
import { VoiceSwap } from "./VoiceSwap";
import { Link } from "react-router";
import { fictionApi, type Relations } from "@/lib/api-fiction";
import { MapPin, MessageCircleQuestion, MessagesSquare, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Entity, Present } from "@/lib/api-living";
import { revisitImpression, saveImpression, type Impression } from "@/lib/api-genre";
import { useBrainCount } from "@/brain/useBrainCount";
import { bouncy, cx, softSpring, spring } from "@/ui/kit";

const TITLE = /^(mr|mrs|ms|miss|dr|sir|lady|lord|captain|colonel)\.?\s+/i;
export const initial = (n: string) => (n.replace(TITLE, "")[0] ?? n[0] ?? "?").toUpperCase();
export function shortName(n: string) {
  const m = n.match(/^(Mr|Mrs|Ms|Miss|Dr|Sir|Lady|Lord|Captain|Colonel)\.?\s+(.+)$/i);
  // keep the book's own form: "Mrs. Long", never "Long" or "Mrs Long"
  return m ? `${/^(mr|mrs|ms|dr)$/i.test(m[1]) ? `${m[1]}.` : m[1]} ${m[2].split(" ").pop()}` : n.split(" ")[0];
}

/** A cameo: a small lit portrait (the initial on warm velvet). */
export function Cameo({ name, size = 44, live = false }: { name: string; size?: number; live?: boolean }) {
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      {live && (
        <motion.span
          className="absolute inset-0 rounded-full ring-1 ring-maroon-3"
          animate={{ scale: [1, 1.45], opacity: [0.8, 0] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      <span
        className="grid h-full w-full place-items-center rounded-full font-serif text-ivory"
        style={{
          fontSize: size * 0.42,
          background: "radial-gradient(circle at 35% 28%, rgba(var(--glow),0.55), rgba(var(--glow-deep),0.55) 45%, rgba(20,8,10,0.95) 78%)",
          boxShadow: live
            ? "0 0 0 1px rgba(var(--glow),0.9), 0 0 30px -4px rgba(var(--glow),0.8)"
            : "0 0 0 1px rgba(var(--wash),0.1), 0 10px 24px -10px rgba(0,0,0,0.9)",
        }}
      >
        {initial(name)}
      </span>
    </span>
  );
}

/**
 * Who is in the room (PRD 6.3): cameos slide into the left margin when a person is in the scene
 * and fade when they leave; the one speaking glows. Tap to talk.
 */
export function Cameos({ present, speaking, onTalk, hint }: { present: Present[]; speaking: string | null; onTalk: (n: string) => void; hint: boolean }) {
  return (
    <aside aria-label="In this scene" className="fixed top-1/2 left-6 z-20 hidden -translate-y-1/2 flex-col items-center gap-5 lg:flex">
      <AnimatePresence initial={false} mode="popLayout">
        {present.slice(0, 5).map((p, i) => (
          <motion.button
            key={p.id}
            layout
            initial={{ opacity: 0, x: -40, filter: "blur(8px)" }}
            animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, x: -30, filter: "blur(8px)" }}
            transition={{ ...softSpring, delay: i * 0.09 }}
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => onTalk(p.name)}
            className="group flex flex-col items-center gap-1.5"
            aria-label={`Talk to ${p.name}`}
          >
            <Cameo name={p.name} live={speaking === p.name} />
            <span className="max-w-20 truncate text-[10px] text-ivory-3 transition group-hover:text-ivory-2">{shortName(p.name)}</span>
          </motion.button>
        ))}
      </AnimatePresence>
      <AnimatePresence>
        {hint && present.length > 0 && (
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ delay: 2 }} className="w-24 text-center font-serif text-xs text-ivory-3 italic">
            in the room · tap to talk
          </motion.span>
        )}
      </AnimatePresence>
    </aside>
  );
}

/**
 * The card beside a tapped name: who they are so far, your first impression, and the ways in
 * (talk, ask, pin). It grows out of the name.
 */
export function PresenceCard({
  entity,
  anchor,
  bookId,
  position,
  impression,
  onImpression,
  onClose,
  onTalk,
  onAsk,
  onPin,
  yours,
  language,
}: {
  language?: string;
  entity: Entity | null;
  anchor: HTMLElement | null;
  bookId: string;
  position: number;
  impression: Impression | null;
  onImpression: () => void;
  onClose: () => void;
  onTalk: (n: string) => void;
  onAsk: (q: string) => void;
  onPin: (q: string) => void;
  /** the reader's own pins and sealed guesses that mention this name */
  yours?: { pins: { id: string; question: string; answered: boolean }[]; guesses: { id: string; question: string; guess: string; status: string }[] };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean; ox: number } | null>(null);
  const shown = !!pos;
  const [pin, setPin] = useState("");

  useLayoutEffect(() => {
    if (!anchor || !entity) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const w = 330;
      const x = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
      // the card's real height decides the side, and it never leaves the screen
      const h = Math.min(ref.current?.offsetHeight ?? 300, innerHeight - 24);
      const below = innerHeight - r.bottom - 24;
      const up = h > below && r.top - 24 > below;
      const y = Math.max(12, Math.min(up ? r.top - 12 - h : r.bottom + 12, innerHeight - h - 12));
      setPos({ x, y, up, ox: r.left + r.width / 2 - x });
    };
    place();
    addEventListener("scroll", place, { passive: true });
    addEventListener("resize", place);
    const grown = new ResizeObserver(place); // relations and voices arrive after the card opens
    if (ref.current) grown.observe(ref.current);
    return () => {
      grown.disconnect();
      removeEventListener("scroll", place);
      removeEventListener("resize", place);
    };
  }, [anchor, entity, shown]);

  useEffect(() => {
    if (!entity) return;
    setPin("");
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && e.target !== anchor) onClose();
    };
    addEventListener("keydown", key);
    addEventListener("pointerdown", down);
    return () => {
      removeEventListener("keydown", key);
      removeEventListener("pointerdown", down);
    };
  }, [entity, anchor, onClose]);

  const person = entity?.kind === "person";
  const quote = entity?.summary_so_far?.startsWith("\u201c");
  // one pair of quote marks, however the text arrived
  const summary = quote ? `\u201c${entity!.summary_so_far!.replace(/^["\u201c\s]+|["\u201d\s]+$/g, "")}\u201d` : entity?.summary_so_far;
  return (
    <AnimatePresence>
      {entity && pos && (
        <motion.div
          ref={ref}
          key={entity.id}
          role="dialog"
          aria-label={entity.name}
          initial={{ opacity: 0, scale: 0.6, y: pos.up ? 10 : -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.18 } }}
          transition={spring}
          className="scroll-thin fixed z-50 max-h-[calc(100dvh-1.5rem)] w-[min(330px,calc(100vw-1.5rem))] overflow-x-hidden overflow-y-auto rounded-2xl border border-line-2 bg-room-2/97 shadow-[0_40px_90px_-30px_rgba(0,0,0,1)] backdrop-blur-xl"
          style={{ left: pos.x, top: pos.y, transformOrigin: `${pos.ox}px ${pos.up ? "100%" : "0%"}` }}
        >
          <div aria-hidden className="pointer-events-none absolute -top-20 -left-12 h-44 w-44 rounded-full bg-maroon/40 blur-3xl" />
          <div className="relative p-5">
            <div className="flex items-start gap-3.5">
              {person ? (
                <Cameo name={entity.name} size={48} />
              ) : (
                <span className="grid h-12 w-12 place-items-center rounded-full bg-white/5 text-ivory-2 ring-1 ring-line-2">
                  <MapPin size={18} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="kicker">{person ? "so far" : "a place you've been"}</div>
                <div className="font-serif text-2xl leading-tight text-ivory">{entity.name}</div>
              </div>
              <button onClick={onClose} aria-label="Close" className="text-ivory-3 hover:text-ivory">
                <X size={15} />
              </button>
            </div>
            {entity.summary_so_far && (
              <p className={cx("mt-3 font-serif text-[16px] leading-relaxed text-ivory-2", quote && "italic")}>
                {quote && <span className="kicker mr-1.5 not-italic">first seen</span>}
                {summary}
              </p>
            )}
            {yours && (yours.pins.length > 0 || yours.guesses.length > 0) && (
              <div className="mt-3 space-y-1.5 border-l-2 border-maroon-3/70 pl-3">
                <div className="readout text-maroon-3">YOURS ABOUT {entity.name.toUpperCase()}</div>
                {yours.guesses.slice(0, 2).map((g) => (
                  <p key={g.id} className="text-[13px] leading-snug text-ivory-2">
                    <span className="readout mr-1.5">{g.status === "sealed" ? "SEALED" : "OPENED"}</span>
                    <span className="font-serif italic">“{g.guess}”</span>
                  </p>
                ))}
                {yours.pins.slice(0, 2).map((p) => (
                  <p key={p.id} className="text-[13px] leading-snug text-ivory-2">
                    <span className="readout mr-1.5">{p.answered ? "ANSWERED" : "PINNED"}</span>
                    {p.question}
                  </p>
                ))}
              </div>
            )}
            {person && <InTheBrain key={`b:${entity.id}`} name={entity.name} bookId={bookId} position={position} />}
            {person && language && <VoiceSwap bookId={bookId} name={entity.name} language={language} position={position} />}
            {person && <FirstImpression key={entity.id} bookId={bookId} position={position} name={entity.name} ask={!!entity.impression_prompt} impression={impression} onDone={onImpression} />}
            <div className="mt-4 flex flex-wrap gap-2">
              {person && entity.can_talk && (
                <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.95 }} transition={bouncy} onClick={() => onTalk(entity.name)} className="inline-flex items-center gap-1.5 rounded-full bg-maroon px-4 py-2 text-sm font-medium text-ivory shadow-[0_8px_26px_-8px_rgba(var(--glow-deep),0.9)] hover:bg-maroon-2">
                  <MessagesSquare size={14} /> Talk to {shortName(entity.name)}
                </motion.button>
              )}
              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                transition={bouncy}
                onClick={() => onAsk(person ? `What do I know about ${entity.name} so far?` : `What has happened at ${entity.name} so far?`)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line-2 px-3.5 py-2 text-sm text-ivory-2 hover:text-ivory"
              >
                <MessageCircleQuestion size={14} /> Ask
              </motion.button>
            </div>
            <form
              className="mt-3 flex items-center gap-2 border-t border-line pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (pin.trim()) {
                  onPin(pin.trim());
                  onClose();
                }
              }}
            >
              <span className="font-serif text-sm text-maroon-3 italic">hm,</span>
              <input value={pin} onChange={(e) => setPin(e.target.value)} placeholder={person ? `what is ${shortName(entity.name)} hiding?` : "what happens here?"} aria-label="Pin a question" className="min-w-0 flex-1 bg-transparent text-sm text-ivory placeholder:text-ivory-3 focus:outline-none" />
            </form>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const WEATHER = { sun: "clear skies", cloud: "clouded", storm: "stormy" } as Record<string, string>;

/** R16: how things stand with the others, and the way to everyone you've met. */
function InTheBrain({ name, bookId, position }: { name: string; bookId: string; position: number }) {
  const [rel, setRel] = useState<Relations | null>(null);
  useEffect(() => {
    let off = false;
    fictionApi.relations(bookId, position).then((r) => !off && setRel(r)).catch(() => {});
    return () => {
      off = true;
    };
  }, [bookId, position]);
  const met = useBrainCount(bookId, position)?.people; // the same count the bar shows
  const mine = rel?.links.filter((l) => l.a === name || l.b === name).slice(0, 3) ?? [];
  return (
    <div className="mt-3 space-y-1">
      {mine.map((l) => (
        <p key={l.id} className="text-[13px] leading-snug text-ivory-2">
          <span className="readout mr-1.5">{(WEATHER[l.weather] ?? l.weather).toUpperCase()}</span>
          with {shortName(l.a === name ? l.b : l.a)} · {l.label}
        </p>
      ))}
      <Link to={`/read/${bookId}/brain#web`} className="readout inline-block text-maroon-3 hover:text-ivory">
        SEE ALL IN THE STORY MAP{met ? ` · ${met} ${met === 1 ? "PERSON" : "PEOPLE"} YOU'VE MET` : ""} →
      </Link>
    </div>
  );
}

/** RD3: one word early; at a turning point, "you said proud. Still?" */
function FirstImpression({ bookId, position, name, ask, impression, onDone }: { bookId: string; position: number; name: string; ask: boolean; impression: Impression | null; onDone: () => void }) {
  const [word, setWord] = useState("");
  const [changing, setChanging] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const who = impression?.character ?? name;
  if (said)
    return (
      <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-3 font-serif text-[15px] text-maroon-3 italic">
        {said}
      </motion.p>
    );
  if (impression?.revisit && !impression.revisited)
    return (
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-4 rounded-xl border border-maroon-2/40 bg-maroon/20 p-3.5">
        <p className="font-serif text-[17px] text-ivory">
          You said <em className="text-maroon-3">{impression.word}</em>. Still?
        </p>
        {impression.turning_point?.what && <p className="mt-1 text-xs text-ivory-3">since then: {impression.turning_point.what}</p>}
        {changing ? (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!word.trim()) return;
              void revisitImpression(bookId, { character: who, still: false, new_word: word.trim(), position }).then(onDone).catch(() => {});
              setSaid(`From “${impression.word}” to “${word.trim()}”.`);
            }}
          >
            <input autoFocus value={word} onChange={(e) => setWord(e.target.value)} placeholder="now…" className="min-w-0 flex-1 border-b border-line-2 bg-transparent font-serif text-ivory focus:outline-none" />
            <button className="text-xs text-maroon-3">keep</button>
          </form>
        ) : (
          <div className="mt-2.5 flex gap-2">
            <button onClick={() => { void revisitImpression(bookId, { character: who, still: true, position }).then(onDone).catch(() => {}); setSaid(`Still “${impression.word}”. You read them early.`); }} className="rounded-full border border-line-2 px-3 py-1 text-xs text-ivory-2 hover:text-ivory">
              still
            </button>
            <button onClick={() => setChanging(true)} className="rounded-full border border-line-2 px-3 py-1 text-xs text-ivory-2 hover:text-ivory">
              not any more
            </button>
          </div>
        )}
      </motion.div>
    );
  if (impression)
    return (
      <p className="mt-3 text-xs text-ivory-3">
        your first word: <em className="font-serif text-sm text-ivory-2">{impression.word}</em>
      </p>
    );
  if (!ask) return null;
  return (
    <form
      className="mt-4 flex items-center gap-2 rounded-xl border border-line-2 px-3.5 py-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        const w = word.trim().split(/\s+/)[0];
        if (!w) return;
        void saveImpression(bookId, name, w, position).then(onDone).catch(() => {});
        setSaid(`“${w}”. The book will check back with you.`);
      }}
    >
      <span className="text-xs text-ivory-3">first impression?</span>
      <input value={word} onChange={(e) => setWord(e.target.value)} placeholder="one word" aria-label={`One word for ${name}`} className="min-w-0 flex-1 bg-transparent font-serif text-ivory italic placeholder:text-ivory-3 focus:outline-none" />
    </form>
  );
}
