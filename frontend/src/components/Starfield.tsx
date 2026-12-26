"use client";

import { useEffect, useRef } from "react";

/** A quiet, slowly drifting star field behind the page. Static when reduced motion is on. */
export function Starfield({ density = 1, opacity = 1 }: { density?: number; opacity?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const c = canvas.getContext("2d");
    if (!c) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let stars: { x: number; y: number; r: number; a: number; tw: number; ph: number; warm: boolean }[] = [];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(((w * h) / 9000) * density);
      stars = Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() < 0.92 ? Math.random() * 0.8 + 0.2 : Math.random() * 1.2 + 0.8,
        a: Math.random() * 0.6 + 0.15,
        tw: Math.random() * 0.8 + 0.2,
        ph: Math.random() * Math.PI * 2,
        warm: Math.random() < 0.15,
      }));
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    const draw = (t: number) => {
      c.clearRect(0, 0, w, h);
      for (const s of stars) {
        const y = reduce ? s.y : (s.y - t * 0.004 * s.r + h) % h;
        const a = reduce ? s.a : s.a * (0.65 + 0.35 * Math.sin(t * 0.001 * s.tw + s.ph));
        c.beginPath();
        c.fillStyle = s.warm ? `rgba(243,220,174,${a})` : `rgba(220,228,255,${a})`;
        c.arc(s.x, y, s.r, 0, Math.PI * 2);
        c.fill();
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [density]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 h-full w-full"
      style={{ opacity }}
    />
  );
}
