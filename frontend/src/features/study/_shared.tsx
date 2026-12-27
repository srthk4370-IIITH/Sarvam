import { motion } from "motion/react";
import { Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { errorText } from "@/lib/api";
import type { Source } from "@/lib/api-study";
import { VoiceQueue } from "@/lib/sound";
import { BookQuote, ErrorLine, Ink, cx, spring } from "../kit";
import { StillThinking } from "@/ui/Slow";

/** One on-demand call with visible busy / error state and retry. */
export function useRun<T>() {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const last = useRef<(() => Promise<T>) | null>(null);
  const run = useCallback(async (fn: () => Promise<T>) => {
    last.current = fn;
    setBusy(true);
    setError("");
    try {
      const v = await fn();
      setData(v);
      return v;
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  const retry = useCallback(() => {
    if (last.current) void run(last.current);
  }, [run]);
  return { data, setData, busy, error, run, retry };
}

/** Loading line that walks through what is happening, then the error if it failed. */
export function Wait({ state, steps }: { state: { busy: boolean; error: string; retry: () => void }; steps: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    setI(0);
    if (!state.busy) return;
    const t = setInterval(() => setI((n) => Math.min(n + 1, steps.length - 1)), 3000);
    return () => clearInterval(t);
  }, [state.busy, steps.length]);
  if (state.busy) return (
    <>
      <Ink label={steps[i]} />
      <StillThinking pending />
    </>
  );
  if (state.error) return <ErrorLine onRetry={state.retry}>{state.error}</ErrorLine>;
  return null;
}

export function Src({ source, onJump }: { source: Source | undefined; onJump?: (p: number) => void }) {
  if (!source) return null;
  return <BookQuote text={source.text} position={source.position} onJump={onJump} />;
}

/** Own voice queue per component, so several play buttons never fight over one state. */
export function useVoice() {
  const [queue] = useState(() => new VoiceQueue());
  const [playing, setPlaying] = useState(false);
  const [clip, setClip] = useState(-1);
  useEffect(() => {
    queue.subscribe(
      (on) => {
        setPlaying(on);
        if (!on) setClip(-1);
      },
      (i) => setClip(i),
    );
    return () => queue.stop();
  }, [queue]);
  const play = useCallback((a: string[]) => queue.play(a), [queue]);
  const stop = useCallback(() => queue.stop(), [queue]);
  return { play, stop, playing, clip };
}

export function Listen({ audios, label = "Hear it" }: { audios: string[] | undefined | null; label?: string }) {
  const v = useVoice();
  if (!audios?.length) return null;
  return (
    <button onClick={() => (v.playing ? v.stop() : v.play(audios))} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
      {v.playing ? <Square size={10} /> : <Volume2 size={11} />} {v.playing ? "STOP" : label.toUpperCase()}
    </button>
  );
}

/** Five segments lit up to a 0-4 level. Feedback on closeness or argument, not a grade. */
export function Meter({ level, label }: { level: number; label: string }) {
  return (
    <div role="img" aria-label={label}>
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <motion.span key={i} className={cx("h-1.5 flex-1 rounded-full", i <= level ? "bg-maroon-3" : "bg-white/10")} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...spring, delay: i * 0.08 }} style={{ originX: 0 }} />
        ))}
      </div>
      <div className="readout mt-1.5 text-maroon-3">{label}</div>
    </div>
  );
}

/** Staggered arrival for list rows. */
export function Arrive({ i = 0, children, className }: { i?: number; children: ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: Math.min(i, 12) * 0.04 }} className={className}>
      {children}
    </motion.div>
  );
}
