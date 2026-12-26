"use client";

import { motion, useReducedMotion } from "motion/react";
// No ambient drift: motion beside reading text captures attention (ui-psychology.md). Only a slow colour change.
import { useEffect, useState } from "react";
import { fictionApi, type SceneLight as Light } from "@/lib/api-fiction";

/**
 * F4 Scene light: the page background slowly shifts towards the scene's mood colour (Prism mood).
 * Mount once behind the reader text (it is fixed, full-screen, pointer-events none). Off by default:
 * render it only when the reader has switched scene light on.
 */
export function SceneLight({
  bookId,
  chapter,
  page,
  enabled = true,
  onMood,
}: {
  bookId: string;
  chapter: number;
  page: number;
  enabled?: boolean;
  onMood?: (light: Light) => void;
}) {
  const [light, setLight] = useState<Light | null>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fictionApi
      .sceneLight(bookId, chapter, page)
      .then((l) => {
        if (!live) return;
        setLight(l);
        onMood?.(l);
      })
      .catch(() => {}); // the tint is decoration; a failure just keeps the last colour
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, chapter, page, enabled]);

  if (!enabled || !light) return null;
  const alpha = Math.round(Math.min(0.22, light.strength) * 255)
    .toString(16)
    .padStart(2, "0");
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
      <motion.div
        className="absolute inset-[-20%]"
        initial={false}
        animate={{
          background: `radial-gradient(60% 50% at 50% 0%, ${light.color}${alpha}, transparent 70%), radial-gradient(40% 40% at 85% 100%, ${light.accent}14, transparent 70%)`,
        }}
        transition={{
          background: { duration: reduce ? 0 : 8, ease: "easeInOut" },
        }}
      />
    </div>
  );
}
