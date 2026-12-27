import { useEffect, useState } from "react";
import { ApiError, errorText } from "@/lib/api";
import { abs, identityHeaders, youApi, type CommutePack as Pack } from "@/lib/api-you";
import { swReady } from "./sw";

/** Download the next stretch; the state flips to "saving" on the very first press. */
export function useOfflinePack(bookId: string, position: number, language: string) {
  const [pack, setPack] = useState<Pack | null>(null);
  const [done, setDone] = useState(0);
  const [state, setState] = useState<"idle" | "saving" | "ready">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    // another book was picked: its pack is not saved yet
    setPack(null);
    setDone(0);
    setState("idle");
    setError("");
  }, [bookId]);

  async function download() {
    setError("");
    setState("saving");
    setDone(0);
    setPack(null);
    try {
      const p = await youApi.commute(bookId, position, language);
      setPack(p);
      const urls = p.urls.map(abs);
      await swReady();
      const headers = Object.fromEntries(await identityHeaders()); // the worker fetches, so it needs the sign-in
      const worker = navigator.serviceWorker?.controller;
      if (worker) {
        await new Promise<void>((resolve, reject) => {
          const ch = new MessageChannel();
          ch.port1.onmessage = (e: MessageEvent<{ done?: number; finished?: boolean; error?: string }>) => {
            if (e.data.error) reject(new Error(e.data.error));
            if (typeof e.data.done === "number") setDone(e.data.done);
            if (e.data.finished) resolve();
          };
          worker.postMessage({ type: "cache-pack", cache: p.cache_name, urls, headers }, [ch.port2]);
        });
      } else {
        const cache = await caches.open(p.cache_name);
        for (let i = 0; i < urls.length; i++) {
          const res = await fetch(urls[i]); // signed by lib/api; cache.add would not be
          if (!res.ok) throw new ApiError("Couldn't download the pack.", res.status);
          await cache.put(urls[i], res);
          setDone(i + 1);
        }
      }
      setState("ready");
    } catch (e) {
      setError(errorText(e, "Couldn't download the pack."));
      setState("idle");
    }
  }
  return { pack, done, state, error, download };
}
