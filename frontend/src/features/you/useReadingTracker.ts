import { useEffect, useRef } from "react";
import { youApi, type ProgressResult } from "@/lib/api-you";

/** G7/G3: the reader reports pages and seconds; stats and streak depend on it. Mount in the reader. */
export function useReadingTracker(bookId: string | null, position: number, onResult?: (r: ProgressResult) => void) {
  const pos = useRef(position);
  const cb = useRef(onResult);
  pos.current = position;
  cb.current = onResult;

  useEffect(() => {
    if (!bookId) return;
    let since = Date.now();
    let input = since;
    const bump = () => (input = Date.now());
    const flush = () => {
      const now = Date.now();
      // no input for five minutes means nobody is reading
      const secs = now - input > 5 * 60_000 ? 0 : (now - since) / 1000;
      since = now;
      youApi.progress(bookId, pos.current, Math.min(secs, 1800)).then((r) => cb.current?.(r)).catch(() => {});
    };
    const vis = () => {
      if (document.visibilityState === "hidden") flush();
      else since = input = Date.now();
    };
    const events = ["pointerdown", "keydown", "wheel"];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    document.addEventListener("visibilitychange", vis);
    const id = window.setInterval(() => document.visibilityState === "visible" && flush(), 60_000);
    return () => {
      window.clearInterval(id);
      events.forEach((e) => window.removeEventListener(e, bump));
      document.removeEventListener("visibilitychange", vis);
      if (document.visibilityState === "visible") flush();
    };
  }, [bookId]);

  useEffect(() => {
    if (!bookId) return;
    const t = window.setTimeout(() => youApi.progress(bookId, position, 0).then((r) => cb.current?.(r)).catch(() => {}), 1200);
    return () => window.clearTimeout(t);
  }, [bookId, position]);
}
