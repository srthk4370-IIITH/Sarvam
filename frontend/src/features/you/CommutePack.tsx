import { motion } from "motion/react";
import { CloudDownload, WifiOff } from "lucide-react";
import { useState } from "react";
import { ApiError, errorText } from "@/lib/api";
import { abs, identityHeaders, youApi, type CommutePack as Pack } from "@/lib/api-you";
import type { FeatureProps } from "../types";
import { Button, Empty, ErrorLine, Kicker, cx } from "../kit";
import { readingLanguage, target } from "./common";
import { swReady } from "./sw";

/** G8: the next sitting's pages and narration, saved for the metro. */
export default function CommutePack(props: FeatureProps) {
  const { bookId, position } = target(props.bookId, props.position);
  const [pack, setPack] = useState<Pack | null>(null);
  const [done, setDone] = useState(0);
  const [state, setState] = useState<"idle" | "saving" | "ready">("idle");
  const [error, setError] = useState("");

  async function download() {
    setError("");
    setState("saving");
    setDone(0);
    try {
      const p = await youApi.commute(bookId, position, props.language || readingLanguage());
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

  if (!bookId) return <Empty>Start a book and its next stretch can travel with you.</Empty>;
  const total = pack?.urls.length ?? 0;
  return (
    <div className="space-y-4">
      <p className="font-serif text-lg text-ivory-2">The next stretch, up to the end of the chapter, with the narrator's voice. For where the signal drops.</p>
      {state !== "ready" && (
        <Button tone="wax" disabled={state === "saving"} onClick={() => void download()}>
          <CloudDownload size={14} />
          {state !== "saving" ? "Pack it" : pack ? `Saving ${done} of ${total}` : "Recording the voice…"}
        </Button>
      )}
      {state === "saving" && (
        <div className="flex gap-1">
          {Array.from({ length: total }, (_, i) => <span key={i} className={cx("h-1 flex-1 rounded-full", i < done ? "bg-maroon-3" : "bg-white/10")} />)}
        </div>
      )}
      {state === "ready" && pack && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-maroon-3/40 bg-maroon/10 p-4">
          <p className="flex items-center gap-2 text-sm text-ivory"><WifiOff size={14} /> Ready offline: {pack.pages.length} pages, {Math.round(pack.minutes_listening)} minutes of listening.</p>
          <Kicker>{`${pack.pages[0]?.chapter_title ?? pack.title} · ${Math.round(pack.minutes_reading)} min reading`}</Kicker>
        </motion.div>
      )}
      {error && <ErrorLine onRetry={() => void download()}>{error}</ErrorLine>}
    </div>
  );
}
