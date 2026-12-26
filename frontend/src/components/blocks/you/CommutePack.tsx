"use client";

/**
 * G8 offline commute pack: the next bite session (to the chapter end, max 8 pages) with its
 * page text and narrator audio, cached by the service worker for the metro.
 * Needs /sw.js registered; falls back to the Cache API directly if the SW isn't controlling yet.
 *
 * Mount on Today / the book menu: <CommutePack bookId={id} position={pos} language={profile.reading_language} />
 */
import { CloudDownload, WifiOff } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { abs, youApi, type CommutePack as Pack } from "@/lib/api-you";
import { swReady } from "./hooks";
import { Alert, Btn, Kicker, Panel, errorText } from "./kit";

export function CommutePack({ bookId, position, language, className }: { bookId: string; position?: number; language?: string; className?: string }) {
  const { t } = useT();
  const [pack, setPack] = useState<Pack | null>(null);
  const [done, setDone] = useState(0);
  const [state, setState] = useState<"idle" | "saving" | "ready">("idle");
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setError(null);
    setState("saving");
    setDone(0);
    try {
      const p = await youApi.commute(bookId, position, language);
      setPack(p);
      const urls = p.urls.map(abs);
      const reg = await swReady();
      if (reg?.active && navigator.serviceWorker.controller) {
        // Let the service worker cache them, reporting progress back.
        await new Promise<void>((resolve, reject) => {
          const ch = new MessageChannel();
          ch.port1.onmessage = (e: MessageEvent<{ done?: number; finished?: boolean; error?: string }>) => {
            if (e.data.error) reject(new Error(e.data.error));
            if (typeof e.data.done === "number") setDone(e.data.done);
            if (e.data.finished) resolve();
          };
          navigator.serviceWorker.controller!.postMessage({ type: "cache-pack", cache: p.cache_name, urls }, [ch.port2]);
        });
      } else {
        const cache = await caches.open(p.cache_name);
        let n = 0;
        for (const u of urls) {
          await cache.add(u);
          setDone(++n);
        }
      }
      setState("ready");
    } catch (e) {
      setError(errorText(e));
      setState("idle");
    }
  }

  return (
    <Panel kicker={t("commute.title")} className={className}>
      <p className="text-sm text-text-2">{t("commute.hint")}</p>
      <div className="mt-4 flex items-center gap-3">
        {state === "ready" && pack ? (
          <p className="flex items-center gap-2 text-sm text-glow-2">
            <WifiOff size={14} /> {t("commute.ready", { pages: pack.pages.length, minutes: Math.round(pack.minutes_listening) })}
          </p>
        ) : (
          <Btn variant="ghost" disabled={state === "saving"} onClick={() => void download()}>
            <CloudDownload size={14} />
            {state === "saving" && pack ? t("commute.downloading", { done, total: pack.urls.length }) : t("commute.download")}
          </Btn>
        )}
      </div>
      {state === "saving" && pack && (
        <div className="mt-3 h-[2px] overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full bg-glow transition-all" style={{ width: `${(done / Math.max(1, pack.urls.length)) * 100}%` }} />
        </div>
      )}
      {pack && state === "ready" && (
        <Kicker className="mt-3">
          {pack.pages[0]?.chapter_title} · {pack.pages.length} p · {Math.round(pack.minutes_reading)} min
        </Kicker>
      )}
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </Panel>
  );
}
