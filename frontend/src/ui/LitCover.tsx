import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { Cover } from "./Cover";
import { cx } from "./kit";

/** A cover carries the title, not the subtitle: "Alice's Adventures Under Ground: Being a facsimile…" → "Alice's Adventures Under Ground". */
export function coverTitle(t: string) {
  const short = t.split(/\s*[:;(]\s*|,\s+(?:or|being)\s+/i)[0].trim();
  return short.length > 48 ? short.slice(0, 46).replace(/\s+\S*$/, "") + "…" : short;
}

/**
 * The app's designed cover as an object in the room (PRD 7.15 FY4): it tilts toward the cursor in 3D and a
 * soft light glides over its face, only on the cover. Photographed covers live on the book page instead.
 */
export function LitCover({ title, author, bookId, category, className, depth = 18 }: { title: string; author?: string | null; bookId?: string; category?: string | null; className?: string; depth?: number }) {
  const still = useReducedMotion();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const sx = useSpring(px, { stiffness: 180, damping: 18 });
  const sy = useSpring(py, { stiffness: 180, damping: 18 });
  const rotY = useTransform(sx, [0, 1], [-depth, depth]);
  const rotX = useTransform(sy, [0, 1], [depth * 0.7, -depth * 0.7]);
  const lx = useTransform(sx, (v) => `${v * 100}%`);
  const ly = useTransform(sy, (v) => `${v * 100}%`);
  const light = useMotionTemplate`radial-gradient(circle at ${lx} ${ly}, rgba(255,240,230,0.38), rgba(255,240,230,0.08) 28%, transparent 55%)`;
  const glare = useTransform(sx, [0, 1], ["-30%", "130%"]);
  const hover = useMotionValue(0);
  const shadowX = useTransform(sx, [0, 1], [18, -18]);
  return (
    <div
      className={cx("[perspective:900px]", className)}
      onMouseMove={(e) => {
        if (still) return;
        const r = e.currentTarget.getBoundingClientRect();
        px.set((e.clientX - r.left) / r.width);
        py.set((e.clientY - r.top) / r.height);
        hover.set(1);
      }}
      onMouseLeave={() => {
        px.set(0.5);
        py.set(0.5);
        hover.set(0);
      }}
    >
      <motion.div style={{ rotateY: rotY, rotateX: rotX, transformStyle: "preserve-3d" }} className="relative h-full w-full">
        {/* the shadow on the "table" moves opposite the tilt */}
        <motion.div aria-hidden style={{ x: shadowX }} className="absolute inset-x-3 -bottom-4 h-8 rounded-[50%] bg-black/70 blur-xl" />
        <Cover title={coverTitle(title)} author={author} bookId={bookId} category={category} className="relative h-full w-full shadow-[0_30px_50px_-22px_rgba(0,0,0,1)]" />
        {/* spine shading and page edge for depth */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-3 rounded-l-[6px] bg-gradient-to-r from-black/50 to-transparent" />
        <div aria-hidden className="pointer-events-none absolute inset-y-1 -right-[3px] w-[3px] rounded-r-sm bg-[repeating-linear-gradient(to_bottom,rgba(240,225,210,0.55)_0_1px,rgba(200,180,165,0.4)_1px_2px)]" style={{ transform: "translateZ(-2px)" }} />
        {/* the light, only on the cover */}
        <motion.div aria-hidden style={{ background: light, opacity: hover }} className="pointer-events-none absolute inset-0 rounded-[6px] mix-blend-soft-light transition-opacity duration-300" />
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[6px]">
          <motion.div style={{ left: glare, opacity: hover }} className="absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
        </div>
      </motion.div>
    </div>
  );
}
