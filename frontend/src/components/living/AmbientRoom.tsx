"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import type { Scene } from "@/lib/api-living";

/**
 * The room around the page (PRD 6.4 "Ambient light"): a lamp behind the page whose colour and
 * warmth follow the scene, diffuse light pools drifting very slowly, weather in the far edges,
 * dust motes in the lamp's beam (margins only, never behind the text), film grain and a vignette.
 * Light changes crossfade over 5 s; under reduced motion everything is still.
 */
export function AmbientRoom({ scene, quiet, paper }: { scene: Scene; quiet: boolean; paper: "night" | "day" }) {
  const reduce = useReducedMotion();
  const { hue, warmth, intensity } = scene.light;
  const k = quiet ? 0.35 : 1;
  const sat = 40 + warmth * 45;
  const night = paper === "night";
  // time of day shifts where the light comes from and how much of it there is
  const t = scene.time;
  const sunX = t === "dawn" ? 12 : t === "dusk" ? 88 : t === "day" ? 50 : 30;
  const lampA = (night ? 0.22 : 0.16) * (0.4 + intensity) * k;
  const poolA = (night ? 0.12 : 0.08) * (0.5 + intensity) * k;
  const cool = (hue + 180) % 360;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
      {/* the lamp */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(70% 55% at ${sunX}% -8%, hsla(${hue} ${sat}% 60% / ${lampA}), transparent 70%)`,
          transition: "background 5s ease",
        }}
      />
      {/* diffuse light pools: blurred blobs drifting over minutes */}
      <div
        className={reduce ? "absolute" : "absolute room-drift-a"}
        style={{
          left: "-12%", top: "18%", width: "46vw", height: "46vw", borderRadius: "50%",
          background: `hsla(${hue} ${sat}% 55% / ${poolA})`, filter: "blur(110px)",
          transition: "background 5s ease",
        }}
      />
      <div
        className={reduce ? "absolute" : "absolute room-drift-b"}
        style={{
          right: "-14%", bottom: "-8%", width: "52vw", height: "52vw", borderRadius: "50%",
          background: `hsla(${scene.mood === "tense" || scene.mood === "eerie" ? cool : hue + 18} ${sat - 10}% 45% / ${poolA * 0.8})`,
          filter: "blur(130px)", transition: "background 5s ease",
        }}
      />
      {/* weather lives only at the far edges */}
      {(scene.weather === "rain" || scene.weather === "storm") && !quiet && <Rain heavy={scene.weather === "storm"} still={!!reduce} />}
      {scene.weather === "fog" && !quiet && <div className="absolute inset-0 room-fog" />}
      {!reduce && !quiet && <Motes hue={hue} strength={intensity} night={night} />}
      {/* grain and vignette */}
      <div className={reduce ? "absolute inset-0 room-grain" : "absolute inset-0 room-grain room-grain-live"} style={{ opacity: night ? 0.075 : 0.05 }} />
      <div
        className="absolute inset-0"
        style={{
          background: night
            ? "radial-gradient(120% 90% at 50% 45%, transparent 50%, rgba(0,0,0,0.72) 100%)"
            : "radial-gradient(120% 90% at 50% 45%, transparent 60%, rgba(60,40,20,0.18) 100%)",
        }}
      />
    </div>
  );
}

/** Rain streaks in the outer margins (masked away from the text column). */
function Rain({ heavy, still }: { heavy: boolean; still: boolean }) {
  return (
    <div
      className={still ? "absolute inset-0 room-rain" : "absolute inset-0 room-rain room-rain-live"}
      style={{ opacity: heavy ? 0.22 : 0.13 }}
    />
  );
}

/** Dust motes floating in the lamp's beam, drawn only in the margins. */
function Motes({ hue, strength, night }: { hue: number; strength: number; night: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const style = useRef({ hue, strength, night });
  useEffect(() => {
    style.current = { hue, strength, night };
  }, [hue, strength, night]);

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
    const motes = Array.from({ length: 46 }, () => ({
      x: Math.random(), y: Math.random(), r: 0.4 + Math.random() * 1.5,
      vx: (Math.random() - 0.5) * 0.00012, vy: -0.00004 - Math.random() * 0.0001,
      p: Math.random() * Math.PI * 2,
    }));
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(now - last, 64);
      last = now;
      ctx.clearRect(0, 0, w, h);
      const col = Math.min(w * 0.36, 380); // half-width of the text column to keep clear
      const { hue: hh, strength: s, night: dark } = style.current;
      for (const m of motes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.p += 0.0009 * dt;
        if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); }
        if (m.x < 0) m.x = 1; else if (m.x > 1) m.x = 0;
        const px = m.x * w, py = m.y * h;
        if (Math.abs(px - w / 2) < col) continue;
        const a = (0.18 + 0.5 * s) * (0.5 + 0.5 * Math.sin(m.p)) * (dark ? 0.7 : 0.4) * (1 - py / h * 0.6);
        ctx.beginPath();
        ctx.fillStyle = `hsla(${hh} 70% 78% / ${a})`;
        ctx.arc(px, py, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(draw); }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" />;
}
