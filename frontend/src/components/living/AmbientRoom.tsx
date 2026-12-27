"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import type { Scene } from "@/lib/api-living";

/**
 * The room around the page (PRD 6.4), lit the way tryfarsight.space is lit: a neutral black
 * room, and light only where an edge catches it. A low horizon glows behind the controls like
 * an atmosphere; its temperature follows the scene (warm candle, cool night, pale dawn), never
 * as a coloured wash. Sparse white motes, fine grain, vignette. Light changes over 5 s.
 */
export function AmbientRoom({ scene, quiet, paper }: { scene: Scene; quiet: boolean; paper: "night" | "day" }) {
  const reduce = useReducedMotion();
  if (paper === "day") return <DayRoom />;
  const rim = rimColour(scene);
  const lamp = scene.mood === "eerie" || scene.mood === "mysterious" ? "200, 190, 230" : "255, 196, 140";
  const k = quiet ? 0.55 : 1;
  const glow = (0.35 + scene.light.intensity * 0.45) * k;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 overflow-hidden" style={{ background: "#0a0807" }}>
      {/* the reading lamp: one soft warm pool above the page, breathing like a flame */}
      <div
        className={reduce ? "absolute inset-0" : "absolute inset-0 lamp-flicker"}
        style={{
          background: `radial-gradient(46% 52% at 50% 6%, rgba(${lamp}, ${0.085 * k}), rgba(${lamp}, ${0.03 * k}) 45%, transparent 75%)`,
          transition: "background 5s ease",
        }}
      />
      {/* the horizon: a vast curve below the page, its rim catching the light */}
      <div
        className="absolute left-1/2"
        style={{
          bottom: "-128vh",
          width: "220vw",
          height: "140vh",
          transform: "translateX(-50%)",
          borderRadius: "50%",
          background: "radial-gradient(closest-side, #0c0907 96%, transparent 100%)",
          boxShadow: `0 -1px 0 0 rgba(${rim}, ${0.55 * glow}), 0 -6px 24px 0 rgba(${rim}, ${0.28 * glow}), 0 -40px 120px 10px rgba(${rim}, ${0.14 * glow})`,
          transition: "box-shadow 5s ease",
        }}
      />
      {/* atmosphere above the horizon */}
      <div
        className="absolute inset-x-0 bottom-0 h-[38vh]"
        style={{
          background: `radial-gradient(60% 100% at 50% 100%, rgba(${rim}, ${0.07 * glow}), transparent 70%)`,
          transition: "background 5s ease",
        }}
      />
      {!quiet && <Motes still={!!reduce} />}
      <div className={reduce ? "absolute inset-0 room-grain" : "absolute inset-0 room-grain room-grain-live"} style={{ opacity: 0.06 }} />
      <div className="absolute inset-0" style={{ background: "radial-gradient(130% 100% at 50% 40%, transparent 55%, rgba(6,3,1,0.7) 100%)" }} />
    </div>
  );
}

/** Day paper: plain warm paper, no horizon. */
function DayRoom() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-0" style={{ background: "#efe7d6" }}>
      <div className="absolute inset-0 room-grain" style={{ opacity: 0.05 }} />
    </div>
  );
}

/** Light temperature from the scene, close to white: candle and day warm, night and eerie cool. */
export function rimColour(scene: Scene): string {
  const t = scene.time;
  const m = scene.mood;
  if (m === "eerie" || m === "mysterious") return "200, 206, 245";
  if (m === "tense") return "255, 186, 160";
  if (m === "sad") return "232, 222, 214";
  if (t === "night") return "255, 214, 176";
  if (t === "dawn") return "255, 224, 200";
  if (t === "dusk") return "255, 196, 150";
  return "255, 226, 194";
}

/** A few sparse white motes, mostly in the margins, slowly drifting and twinkling. */
function Motes({ still }: { still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let w = 0, h = 0, raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    const motes = Array.from({ length: 70 }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() < 0.9 ? 0.5 + Math.random() * 0.6 : 1.2,
      vy: -0.000006 - Math.random() * 0.00001, p: Math.random() * Math.PI * 2, s: 0.0004 + Math.random() * 0.0012,
    }));
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(now - last, 64);
      last = now;
      ctx.clearRect(0, 0, w, h);
      const col = Math.min(w * 0.3, 360);
      for (const m of motes) {
        if (!still) {
          m.y += m.vy * dt;
          m.p += m.s * dt;
          if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); }
        }
        const px = m.x * w, py = m.y * h;
        const inCol = Math.abs(px - w / 2) < col;
        const a = (inCol ? 0.12 : 0.55) * (0.45 + 0.55 * Math.sin(m.p));
        if (a <= 0.02) continue;
        ctx.beginPath();
        ctx.fillStyle = `rgba(255, 232, 205, ${a})`;
        ctx.arc(px, py, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still) { last = performance.now(); raf = requestAnimationFrame(draw); }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [still]);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" />;
}
