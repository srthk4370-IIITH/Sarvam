"use client";

/**
 * Sutra primitives. The thread appears ONLY in four places: the reader's fore-edge, library spines,
 * Today's sitting line, and knots (sealed predictions). Everything here is luminous vermilion
 * filament on near-black; gold marks a closed loop.
 */

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/** SVG filter for the luminous filament glow. Render once per SVG that uses `filter="url(#glow-…)"`. */
export function GlowDefs({ id = "glow" }: { id?: string }) {
  return (
    <defs>
      <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="2.2" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  );
}

/**
 * A knot: a sealed prediction. Cinches when it appears; `cracked` opens it (gold) on reveal.
 */
export function Knot({ size = 22, cracked = false, title }: { size?: number; cracked?: boolean; title?: string }) {
  const reduce = useReducedMotion();
  const c = cracked ? "var(--gold)" : "var(--glow)";
  return (
    <svg width={size} height={size} viewBox="-12 -12 24 24" role="img" aria-label={title ?? (cracked ? "Opened knot" : "Sealed knot")}>
      <GlowDefs id="knot-glow" />
      <g filter="url(#knot-glow)" stroke={c} strokeWidth={1.5} fill="none" strokeLinecap="round">
        {/* the two loops of an overhand knot */}
        <motion.path
          d={cracked ? "M-9 -2 C -6 -9, 1 -9, 0 -3" : "M-9 -2 C -6 -9, 2 -8, 3 0 C 4 6, -3 8, -5 3"}
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.path
          d={cracked ? "M9 2 C 6 9, -1 9, 0 3" : "M9 2 C 6 -6, -3 -6, -2 1 C -1 7, 6 7, 7 3"}
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        />
        {!cracked && (
          <motion.circle
            r={2.2}
            fill={c}
            stroke="none"
            initial={reduce ? false : { scale: 1.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.6, type: "spring", stiffness: 420, damping: 18 }}
          />
        )}
      </g>
    </svg>
  );
}

/**
 * Slow dust motes drifting through a beam of library light. Ambient motion for the outside of the
 * app only (Today, Library, ingest), never beside the text. Static when reduced motion is on.
 */
export function Dust({ count = 70, className }: { count?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const c = canvas.getContext("2d");
    if (!c) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    type Mote = { x: number; y: number; r: number; vx: number; vy: number; a: number; ph: number };
    let motes: Mote[] = [];
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      motes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.3 + 0.3,
        vx: (Math.random() - 0.3) * 0.05,
        vy: (Math.random() - 0.6) * 0.04,
        a: Math.random() * 0.5 + 0.15,
        ph: Math.random() * Math.PI * 2,
      }));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    let raf = 0;
    const draw = (t: number) => {
      c.clearRect(0, 0, w, h);
      // the beam: a soft diagonal shaft of warm light from the top left
      const g = c.createLinearGradient(w * 0.05, 0, w * 0.55, h);
      g.addColorStop(0, "rgba(255,220,180,0.05)");
      g.addColorStop(0.5, "rgba(255,220,180,0.018)");
      g.addColorStop(1, "rgba(255,220,180,0)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(w * 0.08, 0);
      c.lineTo(w * 0.34, 0);
      c.lineTo(w * 0.78, h);
      c.lineTo(w * 0.36, h);
      c.closePath();
      c.fill();
      for (const m of motes) {
        if (!reduce) {
          m.x += m.vx + Math.sin(t * 0.0003 + m.ph) * 0.03;
          m.y += m.vy;
          if (m.y < -4) m.y = h + 4;
          if (m.x > w + 4) m.x = -4;
          if (m.x < -4) m.x = w + 4;
        }
        // brighter inside the beam
        const inBeam = Math.abs(m.x - (w * 0.21 + (m.y / h) * w * 0.43)) < w * 0.2 ? 1.6 : 0.6;
        const a = m.a * inBeam * (0.7 + 0.3 * Math.sin(t * 0.001 + m.ph));
        c.fillStyle = `rgba(255,232,205,${Math.min(a, 0.8)})`;
        c.beginPath();
        c.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        c.fill();
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [count]);
  return <canvas ref={ref} aria-hidden className={className ?? "pointer-events-none fixed inset-0 h-full w-full"} />;
}

/** Count up to a number (live readouts). */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = String(value);
      shown.current = value;
      return;
    }
    let raf = 0;
    const from = shown.current;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      const v = Math.round(from + (value - from) * (1 - Math.pow(1 - k, 3)));
      el.textContent = String(v);
      shown.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span ref={ref} className={className}>
      0
    </span>
  );
}
