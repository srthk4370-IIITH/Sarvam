import { AnimatePresence, motion, useDragControls, useMotionValue, useReducedMotion, useTransform, type Variants } from "motion/react";
import { Fragment, cloneElement, forwardRef, isValidElement, useRef, type ReactNode } from "react";
import type { Page } from "@/lib/api";
import type { Entity, Ponder } from "@/lib/api-living";
import { cx } from "@/ui/kit";
import { whoColor } from "@/ui/who";

/**
 * The page (PRD 6.3 "The book is a book"). Turning forward lifts the old page from its right
 * edge and swings it over to the left, its underside darkening as it goes; turning back lays a
 * page down again. Drag the page sideways to turn it. Names you have met are woven into the text.
 */
export function Leaf({
  page,
  dir,
  onTurn,
  children,
}: {
  page: Page;
  dir: 1 | -1;
  onTurn: (d: 1 | -1) => void;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const controls = useDragControls();
  const tilt = useTransform(x, [-260, 0, 260], [10, 0, -10]);
  const lift = useTransform(x, [-260, 0, 260], [0.35, 0, 0.35]);
  // tap zones and swipe: a tap that only clears a selection, or lands on a control, never turns
  const hadSelection = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const busy = (t: EventTarget) => !!(t as Element).closest("button,a,input,textarea,select,label,form,aside,audio,[role=dialog],[data-notap]");

  return (
    <div className="relative grid" style={{ perspective: 2400 }}>
      <AnimatePresence initial={false} custom={dir}>
        <motion.article
          key={`${page.chapter}:${page.page}`}
          custom={dir}
          variants={reduce ? fade : turn}
          initial="enter"
          animate="rest"
          exit="leave"
          drag="x"
          dragControls={controls}
          dragListener={false}
          dragSnapToOrigin
          dragElastic={0.12}
          dragConstraints={{ left: 0, right: 0 }}
          onDragEnd={(_, i) => {
            if (i.offset.x < -90 || i.velocity.x < -500) onTurn(1);
            else if (i.offset.x > 90 || i.velocity.x > 500) onTurn(-1);
          }}
          style={{ x, rotateY: tilt, gridArea: "1 / 1", transformOrigin: "left center", transformStyle: "preserve-3d", backfaceVisibility: "hidden" }}
          onPointerDown={() => (hadSelection.current = !!getSelection()?.toString())}
          onClick={(e) => {
            if (hadSelection.current || getSelection()?.toString() || busy(e.target)) return;
            const r = e.currentTarget.getBoundingClientRect();
            const at = (e.clientX - r.left) / r.width;
            if (at > 2 / 3) onTurn(1);
            else if (at < 0.14) onTurn(-1);
          }}
          onTouchStart={(e) => (touch.current = busy(e.target) || (e.target as Element).closest("[data-edge]") ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY })}
          onTouchEnd={(e) => {
            const from = touch.current;
            touch.current = null;
            if (!from || getSelection()?.toString()) return;
            const dx = e.changedTouches[0].clientX - from.x;
            const dy = e.changedTouches[0].clientY - from.y;
            if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) onTurn(dx < 0 ? 1 : -1);
          }}
          className={cx(
            "group/leaf relative touch-pan-y rounded-[22px]",
            "bg-leaf px-7 pt-12 pb-16 sm:px-14 sm:pt-16 sm:pb-20",
            "shadow-[0_1px_0_rgba(255,255,255,0.05)_inset,0_0_0_1px_rgba(var(--wash),0.05),0_60px_120px_-60px_rgba(0,0,0,0.95),0_20px_60px_-40px_rgba(var(--glow-deep),0.5)]",
            "[[data-mode=light]_&]:text-ink",
          )}
        >
          {/* the underside darkens as the page turns */}
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[22px]"
            custom={dir}
            variants={reduce ? undefined : shade}
            style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.55), rgba(0,0,0,0.1) 60%, rgba(255,255,255,0.04))" }}
          />
          <motion.div aria-hidden className="pointer-events-none absolute inset-0 rounded-[22px] bg-black" style={{ opacity: lift }} />
          {/* the light catching the top edge */}
          <div aria-hidden className="pointer-events-none absolute inset-x-[10%] -top-px h-px bg-gradient-to-r from-transparent via-[rgba(255,247,240,0.55)] to-transparent [[data-mode=light]_&]:hidden" />
          {/* the page edges: grab here to turn (a corner lifts on hover) */}
          {([-1, 1] as const).map((d) => (
            <div
              key={d}
              onPointerDown={(e) => controls.start(e)}
              onClick={(e) => {
                e.stopPropagation();
                onTurn(d);
              }}
              data-edge
              className={cx("group/edge absolute top-0 bottom-0 z-10 w-10 cursor-grab active:cursor-grabbing", d < 0 ? "left-0" : "right-0")}
              aria-hidden
            >
              <span
                className={cx(
                  "absolute bottom-0 h-12 w-12 opacity-0 transition-all duration-300 group-hover/edge:h-16 group-hover/edge:w-16 group-hover/edge:opacity-100",
                  d < 0 ? "left-0 rounded-bl-[22px]" : "right-0 rounded-br-[22px]",
                )}
                style={{
                  background:
                    d < 0
                      ? "linear-gradient(45deg, transparent 50%, rgba(255,247,240,0.14) 50%, rgba(0,0,0,0.4) 100%)"
                      : "linear-gradient(-45deg, transparent 50%, rgba(255,247,240,0.14) 50%, rgba(0,0,0,0.4) 100%)",
                  transform: "scale(1,-1)",
                }}
              />
            </div>
          ))}
          {children}
        </motion.article>
      </AnimatePresence>
    </div>
  );
}

const turn: Variants = {
  enter: (d: 1 | -1) => (d > 0 ? { rotateY: 0, opacity: 1, zIndex: 0 } : { rotateY: -110, opacity: 1, zIndex: 2 }),
  rest: { rotateY: 0, opacity: 1, zIndex: 1, transition: { type: "spring", stiffness: 70, damping: 16 } },
  leave: (d: 1 | -1) =>
    d > 0
      ? { rotateY: -110, opacity: [1, 1, 0], zIndex: 2, transition: { duration: 0.85, ease: [0.45, 0.05, 0.25, 1] as [number, number, number, number], opacity: { duration: 0.85, times: [0, 0.7, 1] } } }
      : { opacity: 0, zIndex: 0, transition: { duration: 0.25 } },
};

const shade: Variants = {
  enter: (d: 1 | -1) => ({ opacity: d > 0 ? 0 : 0.8 }),
  rest: { opacity: 0, transition: { duration: 0.7 } },
  leave: (d: 1 | -1) => ({ opacity: d > 0 ? 0.9 : 0, transition: { duration: 0.8 } }),
};

const fade: Variants = {
  enter: { opacity: 0 },
  rest: { opacity: 1 },
  leave: { opacity: 0 },
};

type Seg = { s: number; e: number; ent: Entity };

/** The words, with met names woven in and the pondering passage marked. */
export const LivingText = forwardRef<
  HTMLDivElement,
  {
    page: Page;
    entities: Entity[];
    ponder: Ponder | null;
    dimAfter: boolean;
    speaking: string | null;
    calling: string[];
    onName: (e: Entity, el: HTMLElement) => void;
    lang: string;
    /** something in the margin beside a passage (wisp ember, ?? mark) */
    margin?: (start: number) => ReactNode;
    /** passages voiced by someone other than the author (I5): side-lit, with a label */
    side?: Record<number, string>;
    /** wrap a passage (fold stub, 2.18) */
    wrap?: (start: number, node: ReactNode) => ReactNode;
    /** read-along (Living Book pass): the passages being voiced now, and who is speaking */
    voicing?: { starts: number[]; who: string | null } | null;
    /** the passage being read aloud right now (IM3) */
    reading?: number | null;
    /** A3: which sentences of that passage are being voiced, [first, last] inclusive */
    readingSentences?: [number, number] | null;
    /** plays and verse: keep line breaks, set speaker names apart */
    verse?: boolean;
    /** words with a dotted line under them: tap for the meaning */
    hard?: Set<string>;
    onWord?: (word: string, position: number) => void;
    /** Aa menu: size, spacing, font */
    style?: React.CSSProperties;
  }
>(function LivingText({ page, entities, ponder, dimAfter, speaking, calling, onName, lang, margin, side, wrap, voicing, reading, readingSentences, verse, style, hard, onWord }, ref) {
  const byPassage = new Map<number, Seg[]>();
  for (const ent of entities)
    for (const sp of ent.spans) {
      const l = byPassage.get(sp.passage_start) ?? [];
      l.push({ s: sp.char_start, e: sp.char_end, ent });
      byPassage.set(sp.passage_start, l);
    }
  const ponderAt = ponder ? page.passages.findIndex((p) => p.start === ponder.passage_start) : -1;
  // scanned-edition leftovers ("[Illustration: …]", "[Copyright 1894 …]") are not the story: hide them
  // (the cast already keeps them silent). Positions are untouched: only rendering skips them.
  let inPlate = false;
  const plate = page.passages.map((p) => {
    const t = p.sentences.join(" ").trim();
    const starts = /^\[(Illustration|Copyright)/i.test(t);
    const hide = starts || inPlate;
    if (starts || inPlate) inPlate = !/\]\s*\]?$/.test(t);
    return hide;
  });
  const done = new Set<string>();
  return (
    <div ref={ref} className={cx("book", verse && "whitespace-pre-line")} style={style} lang={lang.slice(0, 2)}>
      {page.passages.map((p, i) => {
        if (plate[i]) return null;
        const text = p.sentences.join(" ");
        // the page's first paragraph carries the drop cap (CSS ::first-letter), which can't reach inside a
        // name button: when the page opens on a name, its first letter stays plain text and the rest is the link
        const dropCap = i === plate.indexOf(false);
        const segs = (byPassage.get(p.start) ?? [])
          .sort((a, b) => a.s - b.s)
          .map((seg) => (dropCap && seg.s === 0 && seg.e > 1 ? { ...seg, s: 1, full: 0 } : { ...seg, full: seg.s }));
        const parts: ReactNode[] = [];
        let at = 0;
        // A3: the sentence being read glows, the rest of the passage dims a little
        let hl: [number, number] | null = null;
        if (reading === p.start && readingSentences) {
          let off = 0;
          const [i0, i1] = readingSentences;
          let a = 0, b = text.length;
          p.sentences.forEach((snt, k) => {
            if (k === i0) a = off;
            if (k === i1) b = off + snt.length;
            off += snt.length + 1;
          });
          hl = [a, b];
        }
        const textPart = (from: number, to: number) => {
          if (!hl) return words(text.slice(from, to), `${p.start}:${from}`, verse);
          const cuts = [from, ...hl.filter((x) => x > from && x < to), to];
          return cuts.slice(0, -1).map((c, k) => {
            const on = c >= hl![0] && c < hl![1];
            return (
              <span key={`${p.start}:h${c}`} className={cx("transition-[opacity,color,text-shadow] duration-500", on ? "text-ivory [text-shadow:0_0_18px_rgba(var(--glow),0.35)]" : "opacity-60")}>
                {words(text.slice(c, cuts[k + 1]), `${p.start}:${c}`, verse)}
              </span>
            );
          });
        };
        for (const seg of segs) {
          if (seg.s < at) continue;
          if (seg.s > at) parts.push(...textPart(at, seg.s));
          const ent = seg.ent;
          const isCalling = calling.some((c) => c.toLowerCase() === ent.name.toLowerCase());
          const hue = ent.kind === "place" ? null : whoColor(ent.name);
          parts.push(
            <button
              key={`${p.start}:n${seg.s}`}
              type="button"
              data-name={ent.name}
              onClick={(e) => {
                e.stopPropagation();
                onName(ent, e.currentTarget);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              style={hue ? ({ "--who": hue } as React.CSSProperties) : undefined}
              className={cx(
                "relative inline cursor-pointer rounded-sm border-0 bg-transparent p-0 font-[inherit] text-inherit underline decoration-1 underline-offset-[0.26em] transition-[text-decoration-color,text-shadow,color] duration-300",
                hue && speaking !== ent.name && !isCalling && "who-name",
                ent.kind === "place" ? "decoration-dashed" : "decoration-dotted",
                hl && !(seg.s >= hl[0] && seg.s < hl[1]) && "opacity-60",
                speaking === ent.name
                  ? "decoration-maroon-3 decoration-solid [text-shadow:0_0_16px_rgba(var(--glow),0.5)]"
                  : isCalling
                    ? "animate-pulse decoration-maroon-3 decoration-solid"
                    : "decoration-[rgba(var(--wash),0.28)] hover:decoration-maroon-3 hover:[text-shadow:0_0_14px_rgba(var(--glow),0.35)] [[data-mode=light]_&]:decoration-[rgba(43,29,28,0.3)]",
              )}
              aria-label={`${text.slice(seg.full, seg.e)}: who is this so far`}
            >
              {text.slice(seg.s, seg.e)}
            </button>,
          );
          at = seg.e;
        }
        if (at < text.length) parts.push(...textPart(at, text.length));
        const isPonder = i === ponderAt;
        const voice = side?.[p.start];
        const voiced = !!voicing?.starts.includes(p.start);
        const voicedHue = voiced ? whoColor(voicing?.who) : null;
        const firstVoiced = voiced && voicing!.starts[0] === p.start;
        // once each on the page, on plain stretches of text
        const node = (
          <p
            key={p.start}
            data-start={p.start}
            style={voicedHue ? ({ "--who": voicedHue } as React.CSSProperties) : undefined}
            className={cx(
              "group/p relative transition-[opacity,background,box-shadow] duration-[600ms]",
              voiced && "voicing -ml-4 pl-4",
              dimAfter && ponderAt >= 0 && i > ponderAt && "opacity-30",
              isPonder && "before:absolute before:top-[0.4em] before:bottom-[0.4em] before:-left-5 before:w-[2px] before:rounded before:bg-maroon-3 before:shadow-[0_0_14px_rgba(var(--glow),0.8)]",
              reading != null && (reading === p.start ? (hl ? "" : "text-ivory [text-shadow:0_0_22px_rgba(var(--glow),0.35)] ") + "before:absolute before:top-[0.35em] before:bottom-[0.35em] before:-left-4 before:w-[2px] before:rounded before:bg-ivory/80 before:shadow-[0_0_12px_rgba(255,236,236,0.9)]" : "opacity-55"),
              // a page opening on a footnote marker "[3]" gets no giant drop cap
              dropCap && /^\s*\[/.test(text) && "first-letter:float-none! first-letter:p-0! first-letter:text-[1em]! first-letter:leading-[inherit]! first-letter:text-inherit!",
              voice && "rounded-r-md bg-gradient-to-r from-white/[0.05] to-transparent pl-3 shadow-[inset_2px_0_0_rgba(255,250,248,0.55)]",
            )}
          >
            {voice && <span className="readout absolute -top-3.5 left-3 text-[9px] text-ivory-2">{voice}</span>}
            {firstVoiced && voicing?.who && voicedHue && (
              <motion.span
                key={voicing.who}
                initial={{ opacity: 0, x: 6 }}
                animate={{ opacity: 1, x: 0 }}
                className="absolute top-[0.35em] right-[calc(100%+1.25rem)] hidden w-28 text-right font-sans text-[12px] leading-tight font-semibold md:block"
                style={{ color: voicedHue }}
                aria-hidden
              >
                {voicing.who}
              </motion.span>
            )}
            {hard && onWord ? parts.map((x) => marked(x, hard, done, (w) => onWord(w, p.start))) : parts}
            {margin?.(p.start)}
          </p>
        );
        return wrap ? <Fragment key={p.start}>{wrap(p.start, node)}</Fragment> : node;
      })}
    </div>
  );
});

/** Turns the first occurrence of each hard word inside the text spans into a button. Name links are left alone. */
function marked(node: ReactNode, hard: Set<string>, done: Set<string>, tap: (word: string) => void): ReactNode {
  if (!isValidElement<{ children?: ReactNode }>(node) || node.type === "button") return node;
  const kids = node.props.children;
  if (Array.isArray(kids)) return cloneElement(node, undefined, ...kids.map((k: ReactNode) => marked(k, hard, done, tap)));
  if (typeof kids !== "string") return kids ? cloneElement(node, undefined, marked(kids, hard, done, tap)) : node;
  const bits = kids.split(/(\p{L}+)/u);
  if (!bits.some((b) => hard.has(b) && !done.has(b))) return node;
  return cloneElement(
    node,
    undefined,
    ...bits.map((b, i) => {
      if (!hard.has(b) || done.has(b)) return b;
      done.add(b);
      return (
        <button
          key={i}
          type="button"
          data-word
          aria-label={`${b}: what it means`}
          onClick={(e) => {
            e.stopPropagation();
            tap(b);
          }}
          className="inline cursor-help border-0 border-b border-dotted border-maroon-3/70 bg-transparent p-0 font-[inherit] text-inherit hover:text-maroon-3"
        >
          {b}
        </button>
      );
    }),
  );
}

/** In plays, "DUNCAN." gets its own line and small capitals. */
function words(text: string, key: string, verse?: boolean): ReactNode[] {
  if (!verse) return italics(text, key);
  return text.split(/(?<![A-Za-z])([A-Z]{3,}(?: [A-Z]{2,})*\.)/g).map((t, i) =>
    i % 2 ? (
      <span key={`${key}:s${i}`} className="mt-2 block text-[0.78em] tracking-[0.14em] text-maroon-3">
        {t}
      </span>
    ) : (
      <Fragment key={`${key}:v${i}`}>{italics(t, `${key}:${i}`)}</Fragment>
    ),
  );
}

function italics(text: string, key: string): ReactNode[] {
  return text.split(/_([^_\n]+)_/g).map((t, i) => (i % 2 ? <em key={`${key}:${i}`}>{t}</em> : <span key={`${key}:${i}`}>{t}</span>));
}

