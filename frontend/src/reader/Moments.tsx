import { useCallback, useEffect, useRef, useState } from "react";
import { moment as play, type MomentSound } from "@/lib/sound";
import { pushMoment } from "@/moments/store";

/**
 * Moments that sell themselves (PRD 6.3): when a feature fires, the reader is told what just
 * happened and why, once, cinematically: a caption drops in at the top (an instrument kicker
 * decoding into place, then a line in the book's voice), a small musical gesture plays, the
 * horizon brightens. One moment at a time; the rest wait their turn.
 */
export type Moment = {
  id: string;
  kicker: string; // "NEW PERSON · P-07"
  line: string; // "Mr. Collins enters your story"
  why?: string; // "you'll find him in the room on the left"
  sound?: MomentSound;
  ms?: number;
  /** element to lock a crosshair onto (a name, a passage) */
  target?: () => HTMLElement | null;
  action?: { label: string; run: () => void };
};

export function useMoments() {
  const [queue, setQueue] = useState<Moment[]>([]);
  const [current, setCurrent] = useState<Moment | null>(null);
  const [pulse, setPulse] = useState(0);
  const seen = useRef(new Set<string>());

  const push = useCallback((m: Moment) => {
    if (seen.current.has(m.id)) return;
    seen.current.add(m.id);
    setQueue((q) => [...q, m]);
  }, []);

  // IM1: a moment waits for a break: the reader paused (no scrolling, typing or turning for a moment)
  const busy = useRef(0);
  useEffect(() => {
    const mark = () => (busy.current = performance.now());
    addEventListener("wheel", mark, { passive: true });
    addEventListener("scroll", mark, { passive: true });
    addEventListener("keydown", mark);
    addEventListener("touchmove", mark, { passive: true });
    return () => {
      removeEventListener("wheel", mark);
      removeEventListener("scroll", mark);
      removeEventListener("keydown", mark);
      removeEventListener("touchmove", mark);
    };
  }, []);
  useEffect(() => {
    if (current || !queue.length) return;
    const t = setInterval(() => {
      if (performance.now() - busy.current < 1600 || (window as unknown as { __bbTour?: boolean }).__bbTour) return; // not during the tour
      clearInterval(t);
      const [next, ...rest] = queue;
      setQueue(rest);
      setCurrent(next);
    }, 400);
    return () => clearInterval(t);
  }, [current, queue]);

  // each moment plays once, lights the horizon, then leaves
  useEffect(() => {
    if (!current) return;
    if (current.sound) play(current.sound);
    setPulse(1);
    const p = setTimeout(() => setPulse(0), 1400);
    const t = setTimeout(() => setCurrent(null), current.ms ?? 5200);
    return () => {
      clearTimeout(p);
      clearTimeout(t);
    };
  }, [current]);

  return { current, push, pulse, dismiss: () => setCurrent(null) };
}

/** Captions join the one moment queue (@/moments) as glimpses; nothing is drawn here. */
export function MomentCaption({ moment, onDismiss }: { moment: Moment | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!moment) return;
    // the guess offer is an envelope from the server now, not a caption
    if (!moment.id.startsWith("offer:"))
      pushMoment(
        { id: `caption:${moment.id}`, type: "glimpse", kind: "tip", who: "The book", why: moment.why ?? "", title: moment.line, action: moment.action && { label: moment.action.label, payoff: "" } },
        moment.action?.run,
      );
    onDismiss();
  }, [moment, onDismiss]);
  return null;
}

/**
 * Living Book pass: moment kickers are written in capitals ("YOUR PIN · ANSWERED"); show them as a
 * quiet sentence ("Your pin · answered"). Each "·" part starts with a capital.
 */
export function sentence(k: string) {
  if (k !== k.toUpperCase()) return k;
  return k
    .toLowerCase()
    .split(" · ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" · ");
}
