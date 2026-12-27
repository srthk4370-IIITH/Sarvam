import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cx } from "./kit";

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·/—";

/** Text that decodes into place, letter by letter, like an instrument resolving a signal. */
export function Scramble({ text, className, duration = 700, delay = 0 }: { text: string; className?: string; duration?: number; delay?: number }) {
  const reduce = useReducedMotion();
  // text is there on load; it only decodes when it changes afterwards
  const [out, setOut] = useState(text);
  const seen = useRef(text);
  useEffect(() => {
    if (reduce || seen.current === text) return setOut(text);
    seen.current = text;
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.max(0, Math.min(1, (now - t0) / duration));
      const fixed = Math.floor(k * text.length);
      let s = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        s += i < fixed || ch === " " ? ch : now < t0 ? "" : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      setOut(s);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // always land on the real text, even if a frame is skipped or the tab sleeps
    const done = setTimeout(() => setOut(text), delay + duration + 60);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(done);
    };
  }, [text, duration, delay, reduce]);
  return <span className={className} aria-label={text}>{out}</span>;
}

/** A number that counts to its value. */
export function Count({ value, className }: { value: number; className?: string }) {
  const mv = useMotionValue(value);
  const shown = useTransform(mv, (v) => Math.round(v).toString());
  useEffect(() => {
    const c = animate(mv, value, { duration: 1.1, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, mv]);
  return <motion.span className={className}>{shown}</motion.span>;
}

/** Tick-mark progress, as on Farsight's loader. */
export function Ticks({ value, count = 32, className }: { value: number; count?: number; className?: string }) {
  const on = Math.round(value * count);
  return (
    <span className={cx("inline-flex items-end gap-[3px]", className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <motion.span
          key={i}
          className="w-[2px] rounded-full"
          initial={false}
          animate={{ height: i < on ? 10 : 6, backgroundColor: i === on - 1 ? "rgba(var(--glow),1)" : i < on ? "rgba(255,248,246,0.85)" : "rgba(255,248,246,0.18)" }}
          transition={{ delay: i * 0.012, duration: 0.3 }}
        />
      ))}
    </span>
  );
}

/** Corner brackets that lock onto an element on screen, with a label: "something noticed here". */
export function Reticle({ target, label, onDone, hold = 2600 }: { target: HTMLElement | null; label: string; onDone?: () => void; hold?: number }) {
  const [r, setR] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!target) return;
    setR(target.getBoundingClientRect());
    const t = setTimeout(() => onDone?.(), hold);
    return () => clearTimeout(t);
  }, [target, hold, onDone]);
  if (!r) return null;
  const pad = 6;
  const box = { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
  return (
    <div className="pointer-events-none fixed z-[60]" style={box}>
      {(["tl", "tr", "bl", "br"] as const).map((c) => (
        <motion.span
          key={c}
          className="absolute h-2.5 w-2.5 border-maroon-3"
          style={{
            [c.includes("t") ? "top" : "bottom"]: 0,
            [c.includes("l") ? "left" : "right"]: 0,
            borderTopWidth: c.includes("t") ? 1.5 : 0,
            borderBottomWidth: c.includes("b") ? 1.5 : 0,
            borderLeftWidth: c.includes("l") ? 1.5 : 0,
            borderRightWidth: c.includes("r") ? 1.5 : 0,
          }}
          initial={{ x: c.includes("l") ? -26 : 26, y: c.includes("t") ? -18 : 18, opacity: 0 }}
          animate={{ x: 0, y: 0, opacity: [0, 1, 1, 0] }}
          transition={{ duration: hold / 1000, times: [0, 0.15, 0.8, 1], ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
      <motion.span
        className="absolute top-full left-0 mt-1.5 rounded-sm bg-maroon px-1.5 py-0.5 font-mono text-[9.5px] tracking-[0.12em] whitespace-nowrap text-ivory uppercase"
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: [0, 1, 1, 0], y: 0 }}
        transition={{ duration: hold / 1000, times: [0, 0.2, 0.8, 1], delay: 0.15 }}
      >
        <Scramble text={label} duration={500} delay={200} />
      </motion.span>
    </div>
  );
}

/** A small sparkline that draws itself. */
export function Spark({ values, width = 150, height = 18, live = false }: { values: number[]; width?: number; height?: number; live?: boolean }) {
  const max = Math.max(1, ...values);
  const n = Math.max(values.length - 1, 1);
  const pts = values.map((v, i) => `${(i / n) * width},${height - (v / max) * (height - 2) - 1}`);
  const d = values.length > 1 ? `M${pts.join(" L")}` : `M0,${height - 1} L${width},${height - 1}`;
  return (
    <svg width={width} height={height} className="overflow-visible">
      <motion.path d={d} fill="none" stroke={live ? "rgba(var(--glow),1)" : "rgba(255,248,246,0.55)"} strokeWidth={1.2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} />
      {values.length > 1 && (
        <motion.circle
          cx={width}
          cy={height - (values[values.length - 1] / max) * (height - 2) - 1}
          r={2}
          fill={live ? "rgb(226,100,120)" : "rgba(255,248,246,0.9)"}
          animate={live ? { r: [2, 3.4, 2] } : undefined}
          transition={{ duration: 1, repeat: Infinity }}
        />
      )}
    </svg>
  );
}
