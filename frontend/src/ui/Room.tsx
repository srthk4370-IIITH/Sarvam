import { useEffect, useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";

/**
 * The room, lit the way tryfarsight.space is lit, in our colours: near-black, light only where an
 * edge catches it. A vast horizon curves below the page; its rim catches a crisp white light with
 * a faint maroon atmosphere above it. Sparse stars, fine grain, vignette. `pulse` briefly
 * brightens the rim when something happens (a moment arriving).
 */
/** How the scene lights the room, inside the maroon + white palette (PRD F4, 28 Dec). */
export type RoomLight = { intensity?: number; label?: string; time?: string; weather?: string };

function lightOf(l?: RoomLight) {
  const label = `${l?.label ?? ""} ${l?.time ?? ""} ${l?.weather ?? ""}`.toLowerCase();
  const night = /night|midnight|evening|dusk|dark/.test(label);
  const day = /morning|noon|day|afternoon|sun|dawn|bright/.test(label) && !night;
  const candle = /candle|lamp|fire|hearth|ball/.test(label);
  const storm = /storm|rain|thunder|cold|grey|gray|fog|mist/.test(label);
  const base = Math.max(0.55, Math.min(1.25, 0.6 + (l?.intensity ?? 0.5)));
  return {
    white: base * (day ? 1.25 : night ? 0.55 : storm ? 0.7 : 1),
    maroon: night ? 1.6 : candle ? 1.3 : storm ? 0.55 : day ? 0.8 : 1,
    flicker: candle && !day,
    storm,
  };
}

export function Room({ focus = false, pulse = 0, light }: { focus?: boolean; pulse?: number; light?: RoomLight }) {
  const reduce = useReducedMotion() || document.documentElement.dataset.motion === "reduce";
  // the horizon belongs to the top of the page: it fades as the reader scrolls into the content
  const { scrollY } = useScroll();
  const horizon = useTransform(scrollY, [0, 220], [1, 0]);
  const L = lightOf(light);
  const glow = (1 + pulse * 0.6) * L.white;
  const wine = (1 + pulse * 0.4) * L.maroon;
  // Living Book pass (Sid): while reading (focus) the room is only a lamp: a warm pool of light from
  // above whose strength still follows the scene (Saarthak's scene light), no horizon, no stars.
  // On the home screens the horizon stays, at night only, in the brass accent. Paper/sepia: no sky.
  if (focus)
    return (
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-room">
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(70% 55% at 50% -8%, rgba(var(--light), ${0.07 * glow}), transparent 70%), radial-gradient(50% 40% at 50% 110%, rgba(var(--glow-deep), ${0.06 * wine}), transparent 70%)`,
            transition: "background 3s cubic-bezier(.22,1,.36,1)",
            animation: L.flicker && !reduce ? "candle 3.2s ease-in-out infinite" : undefined,
          }}
        />
        <div className="night-only absolute inset-0" style={{ background: "radial-gradient(130% 100% at 50% 40%, transparent 60%, rgba(5,8,18,0.55) 100%)" }} />
      </div>
    );
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-room">
      {/* the horizon (night only); fades as the reader scrolls */}
      <motion.div
        className="night-only horizon absolute left-1/2"
        style={{
          opacity: horizon,
          bottom: "calc(var(--curve) - 142vh)",
          width: "230vw",
          height: "142vh",
          x: "-50%",
          borderRadius: "50%",
          background: "radial-gradient(closest-side, #0c1222 96%, transparent 100%)",
          boxShadow: `0 -1px 0 0 rgba(var(--light),${Math.min(1, 0.55 * glow)}), 0 -4px 18px 0 rgba(var(--light),${0.22 * glow}), 0 -30px 90px 6px rgba(var(--glow),${0.12 * wine}), 0 -90px 200px 40px rgba(var(--glow-deep),${0.1 * wine})`,
          transition: "box-shadow 3s cubic-bezier(.22,1,.36,1)",
          animation: L.flicker && !reduce ? "candle 3.2s ease-in-out infinite" : undefined,
        }}
      />
      {L.storm && !reduce && <div className="night-only storm-flash absolute inset-x-0 bottom-0 h-1/2" />}
      {/* a whisper of light from above */}
      <div className="absolute inset-0" style={{ background: "radial-gradient(60% 50% at 50% -10%, rgba(var(--light),0.06), transparent 70%)" }} />
      {!reduce && (
        <div className="night-only absolute inset-0">
          <Stars />
        </div>
      )}
      <div className="night-only grain" />
      <div className="night-only absolute inset-0" style={{ background: "radial-gradient(130% 100% at 50% 38%, transparent 55%, rgba(5,8,18,0.7) 100%)" }} />
    </div>
  );
}

/** Sparse, slowly twinkling stars; fainter behind the page. */
function Stars() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    let w = 0, h = 0, raf = 0;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const size = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    addEventListener("resize", size);
    const stars = Array.from({ length: 90 }, () => ({
      x: Math.random(), y: Math.random() * 0.85, r: Math.random() < 0.92 ? 0.35 + Math.random() * 0.55 : 1.1,
      p: Math.random() * 6.28, s: 0.0004 + Math.random() * 0.0011, vy: -0.0000025 - Math.random() * 0.000004,
    }));
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(now - last, 60);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        s.p += s.s * dt;
        s.y += s.vy * dt;
        if (s.y < -0.02) s.y = 0.86;
        const px = s.x * w, py = s.y * h;
        const behind = Math.abs(px - w / 2) < Math.min(w * 0.27, 380) ? 0.2 : 1;
        const a = 0.6 * behind * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(s.p)));
        if (a < 0.03) continue;
        ctx.beginPath();
        ctx.fillStyle = `rgba(255, 246, 228, ${a})`;
        ctx.arc(px, py, s.r, 0, 6.283);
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
      removeEventListener("resize", size);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" />;
}
