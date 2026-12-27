import { animate, motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Cover } from "./Cover";
import { classicArt } from "./ClassicCovers";

/**
 * The book as an object: a real 3D volume (covers, spine, page edges) you can turn in your hands.
 * Drag to spin it (a flick keeps it turning), arrow keys too. A tap opens it: it swings to face
 * you, the front board opens on its spine, and onOpen() takes the reader to their page.
 */
export function Book3D({
  title,
  author,
  bookId,
  width,
  depth = 30,
  onOpen,
  label,
}: {
  title: string;
  author?: string | null;
  bookId?: string;
  width: number;
  depth?: number;
  onOpen: () => void;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const W = width;
  const H = Math.round(width * 1.5);
  const D = depth;
  const art = classicArt(title);
  const ry = useMotionValue(-28);
  const rx = useMotionValue(-6);
  const sry = useSpring(ry, { stiffness: 140, damping: 22 });
  const srx = useSpring(rx, { stiffness: 140, damping: 22 });
  const transform = useMotionTemplate`rotateX(${srx}deg) rotateY(${sry}deg)`;
  const board = useMotionValue(0); // front board, degrees open
  const [opening, setOpening] = useState(false);
  const drag = useRef<{ x: number; y: number; ry: number; rx: number; moved: number; t: number; lx: number; vx: number } | null>(null);
  const spin = useRef<ReturnType<typeof animate> | null>(null);

  // a slow turn on its own until the reader picks it up
  useEffect(() => {
    if (reduce) return;
    const a = animate(ry, [-28, -12, -28], { duration: 9, repeat: Infinity, ease: "easeInOut" });
    spin.current = a;
    return () => a.stop();
  }, [ry, reduce]);

  function open() {
    if (opening) return;
    setOpening(true);
    spin.current?.stop();
    // face the reader, then lift the front board on its hinge
    const turns = Math.round(ry.get() / 360) * 360;
    ry.set(turns);
    rx.set(0);
    animate(board, -158, { delay: 0.35, duration: 0.75, ease: [0.22, 1, 0.36, 1] });
    setTimeout(onOpen, reduce ? 0 : 1050);
  }

  function down(e: React.PointerEvent) {
    if (opening) return;
    spin.current?.stop();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ry: ry.get(), rx: rx.get(), moved: 0, t: performance.now(), lx: e.clientX, vx: 0 };
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    const now = performance.now();
    d.vx = ((e.clientX - d.lx) / Math.max(now - d.t, 1)) * 1000; // px per second, latest move
    d.lx = e.clientX;
    d.t = now;
    d.moved = Math.max(d.moved, Math.hypot(dx, dy));
    ry.set(d.ry + dx * 0.55);
    rx.set(Math.max(-28, Math.min(28, d.rx - dy * 0.35)));
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved < 6) return open();
    // a flick keeps it turning a little, then it settles
    const v = Math.max(-1800, Math.min(1800, d.vx)) * 0.55;
    spin.current = animate(ry, ry.get() + v * 0.35, { duration: 1.1, ease: [0.16, 1, 0.3, 1] });
    animate(rx, rx.get() * 0.4, { duration: 0.8 });
  }

  const face = "absolute left-0 top-0 [backface-visibility:hidden]";
  const pages = "repeating-linear-gradient(90deg,#efe6d4 0 1px,#d9ccb3 1px 2px,#f4ecdc 2px 3px)";
  const pagesH = "repeating-linear-gradient(0deg,#efe6d4 0 1px,#d9ccb3 1px 2px,#f4ecdc 2px 3px)";

  return (
    <div className="relative select-none" style={{ width: W, height: H, perspective: 1300 }}>
      <motion.button
        type="button"
        aria-label={label ?? `Open ${title} where you left off`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            spin.current?.stop();
            ry.set(ry.get() + (e.key === "ArrowLeft" ? -30 : 30));
          }
        }}
        onClick={(e) => {
          // keyboard Enter/Space; pointer taps are handled in up()
          if (e.detail === 0) open();
        }}
        className="absolute inset-0 cursor-grab touch-none rounded-[4px] outline-offset-8 active:cursor-grabbing"
        style={{ transformStyle: "preserve-3d", transform }}
        animate={opening ? { scale: 1.12, y: -10 } : { scale: 1, y: 0 }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* inside: the first page, seen when the board lifts */}
        <div className={face} style={{ width: W - 4, height: H - 6, top: 3, left: 2, transform: `translateZ(${D / 2 - 2}px)`, background: "#f3ebdc", borderRadius: 2 }}>
          <div className="flex h-full flex-col items-center justify-center px-6 text-center" style={{ color: "#3a2a24" }}>
            <div className="font-serif text-[15px] italic">{title}</div>
            <div className="mt-3 h-px w-10 bg-[#3a2a24]/30" />
            <div className="mt-3 font-sans text-[11px] text-[#3a2a24]/70">Back to your page</div>
          </div>
        </div>
        {/* front board on its hinge (the spine edge) */}
        <motion.div
          className="absolute left-0 top-0"
          style={{ width: W, height: H, transformStyle: "preserve-3d", transformOrigin: "left center", z: D / 2, rotateY: board }}
        >
          <div className={face} style={{ width: W, height: H }}>
            <Cover bookId={bookId} title={title} author={author} className="h-full w-full" />
          </div>
          {/* the board's inside: endpaper */}
          <div className={face} style={{ width: W, height: H, transform: "rotateY(180deg)", background: art ? "#e9dcc0" : "#1a1416", borderRadius: 4 }} />
        </motion.div>
        {/* back board */}
        <div className={face} style={{ width: W, height: H, transform: `rotateY(180deg) translateZ(${D / 2}px)`, background: art?.back ?? "linear-gradient(160deg,#1f2a44,#090d1a)", borderRadius: 4, boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.05)" }}>
          <div className="flex h-full items-end justify-center pb-6">
            <span className="font-serif text-[10px] italic" style={{ color: art?.spine.ink ?? "rgba(255,240,236,0.5)" }}>
              {author ?? ""}
            </span>
          </div>
        </div>
        {/* spine */}
        <div
          className={face}
          style={{ width: D, height: H, left: W / 2 - D / 2, transform: `rotateY(-90deg) translateZ(${W / 2}px)`, background: art?.spine.ground ?? "linear-gradient(90deg,#0b1222,#22325a 45%,#0b1222)", borderRadius: 3 }}
        >
          <div className="flex h-full flex-col items-center justify-between py-5" style={{ color: art?.spine.ink ?? "rgba(255,240,236,0.8)" }}>
            <span className="h-px w-[70%] bg-current opacity-70" />
            <span className="font-serif text-[11px] whitespace-nowrap [writing-mode:vertical-rl]">{title}</span>
            <span className="h-px w-[70%] bg-current opacity-70" />
          </div>
        </div>
        {/* fore-edge, head and tail: the pages */}
        <div className={face} style={{ width: D - 4, height: H - 6, top: 3, left: W / 2 - (D - 4) / 2, transform: `rotateY(90deg) translateZ(${W / 2 - 2}px)`, background: pages }} />
        <div className={face} style={{ width: W - 4, height: D - 4, left: 0, top: H / 2 - (D - 4) / 2, transform: `rotateX(90deg) translateZ(${H / 2 - 3}px)`, background: pagesH }} />
        <div className={face} style={{ width: W - 4, height: D - 4, left: 0, top: H / 2 - (D - 4) / 2, transform: `rotateX(-90deg) translateZ(${H / 2 - 3}px)`, background: pagesH }} />
      </motion.button>
    </div>
  );
}
