import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceQueue } from "@/lib/sound";
import { spring } from "../kit";

/** A private voice queue that also reports which clip is playing (for lighting up the speaker). */
export function useVoice() {
  const q = useRef<VoiceQueue | null>(null);
  if (!q.current) q.current = new VoiceQueue();
  const [playing, setPlaying] = useState(false);
  const [clip, setClip] = useState(-1);
  useEffect(() => {
    const v = q.current!;
    v.subscribe(setPlaying, setClip);
    return () => v.stop();
  }, []);
  const play = useCallback((audios: string[]) => q.current!.play(audios), []);
  const stop = useCallback(() => q.current!.stop(), []);
  return { playing, clip: playing ? clip : -1, play, stop };
}

/** Little equaliser shown beside whoever is speaking. */
export function Speaking() {
  return (
    <span className="inline-flex h-3 items-end gap-0.5" aria-label="speaking">
      {[0, 1, 2].map((i) => (
        <motion.span key={i} className="w-0.5 rounded-full bg-ivory" animate={{ height: [3, 12, 5, 9, 3] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
      ))}
    </span>
  );
}

/** A selectable name pill. */
export function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.95 }}
      transition={spring}
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 font-serif text-[15px] ${on ? "border-maroon-3/60 bg-maroon/20 text-ivory" : "border-line-2 text-ivory-2 hover:text-ivory"}`}
    >
      {children}
    </motion.button>
  );
}

export const lastName = (n: string) => n.split(" ").slice(-1)[0];
