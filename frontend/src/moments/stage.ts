/**
 * One floating popup at a time, across every source. Each asks for the stage while it has something to
 * say; the rest wait their turn, with a short gap between. A new page (or screen) rebuilds the queue.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";

/** Lower goes first. A friend or the book may cut in on a nudge, never the other way round. */
export const RANK = { held: 0, voice: 1, friend: 2, moment: 3, news: 8, nudge: 9 } as const;
const GAP_MS = 2500;

const waiting = new Map<string, number>();
const listeners = new Set<() => void>();
let holder: string | null = null;
let freeAt = 0;
let wake: ReturnType<typeof setTimeout> | undefined;
let screen = 0;

const tell = () => listeners.forEach((l) => l());

function grant() {
  const best = [...waiting].sort((a, b) => a[1] - b[1])[0];
  if (holder && waiting.has(holder)) {
    if (!(best && waiting.get(holder) === RANK.nudge && best[1] < RANK.nudge) && best?.[1] !== RANK.held) return;
  } else {
    if (holder) freeAt = Date.now() + GAP_MS;
    holder = null;
  }
  clearTimeout(wake);
  const left = holder ? 0 : freeAt - Date.now();
  if (left > 0) wake = setTimeout(grant, left);
  else holder = best?.[0] ?? null;
  tell();
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

/** True while it is this popup's turn. */
export function useTurn(key: string, rank: number, want: boolean): boolean {
  useEffect(() => {
    if (!want) return;
    waiting.set(key, rank);
    // after this commit, so everything wanting the stage at once is ranked together
    const t = setTimeout(grant);
    return () => {
      clearTimeout(t);
      waiting.delete(key);
      setTimeout(grant);
    };
  }, [key, rank, want]);
  return useSyncExternalStore(subscribe, () => want && holder === key);
}

/** Runs `end` once the popup has had `ms` on stage; time spent waiting doesn't count. */
export function useTimeUp(on: boolean, ms: number, end: () => void, id?: unknown) {
  const fn = useRef(end);
  fn.current = end;
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => fn.current(), ms);
    return () => clearTimeout(t);
  }, [on, ms, id]);
}

export function newScreen() {
  screen++;
  tell();
}

export const useScreen = () => useSyncExternalStore(subscribe, () => screen);
