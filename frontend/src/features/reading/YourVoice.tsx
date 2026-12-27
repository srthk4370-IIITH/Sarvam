import { Mic, Play, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import { API, ApiError, errorText } from "@/lib/api";
import { guestId } from "@/lib/api-you";
import { Button, Empty, ErrorLine, Ink, Kicker, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { usePlayer } from "./lib";
import { toWavPieces, useRecorder } from "./wav";

type Status = { exists: boolean; use_as_narrator: boolean; consented_at: number | null; consent_text: string; allowed: boolean };

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-User", guestId());
  const res = await fetch(`${API}${path}`, { ...init, headers }).catch(() => {
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data.detail === "string" ? data.detail : `Request failed (${res.status}).`, res.status);
  return data as T;
}
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Read aloud to make the sample. Our own words, so nothing from any book is implied. */
const SCRIPT =
  "I like to read when the house is quiet. Some pages go quickly, and some I stay with for a long while. When a story is good, I hear the people in it speaking, and I want to know what they will do next. Tonight I will read a little more, slowly, in my own voice.";

/** VC1: record a short sample, with consent, and have pages read to you in your own voice. */
export default function YourVoice({ bookId, book, chapter, page, language }: FeatureProps) {
  const lang = language || book?.language || "en-IN";
  const status = useLoad(() => call<Status>("/voice"), []);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const player = usePlayer();

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const mic = useRecorder(
    (blob) =>
      void act("making your voice…", async () => {
        const [wav] = await toWavPieces(blob, 55);
        const form = new FormData();
        form.append("audio", wav, "sample.wav");
        form.append("consent", String(consent));
        form.append("language", "en-IN");
        status.setData(await call<Status>("/voice", { method: "POST", body: form }));
      }),
    45,
  );

  return (
    <Loaded state={status} label="checking…">
      {(s) =>
        !s.allowed ? (
          <Empty>Voice copies are only for readers aged 18 and over.</Empty>
        ) : (
          <div className="space-y-4">
            {!s.exists && (
              <>
                <p className="font-serif text-[15px] leading-relaxed text-ivory-2">
                  Read the lines below for about thirty seconds, and pages can be read back to you in your own voice.
                </p>
                <label className="flex items-start gap-3 text-sm text-ivory-2">
                  <input type="checkbox" checked={consent} disabled={mic.recording || !!busy} onChange={(e) => setConsent(e.target.checked)} className="mt-1 accent-[var(--maroon-3)]" />
                  <span>{s.consent_text}</span>
                </label>
                <p className="text-xs text-ivory-3">
                  Your recording goes to Sarvam (voice cloning, beta), which saves the voice in this app's Sarvam account until you delete it here.
                </p>
                <p className="border-l border-ivory-3/30 pl-3 font-serif text-[17px] leading-relaxed text-ivory">{SCRIPT}</p>
                <Button tone="ghost" disabled={!consent || !!busy} onClick={() => (mic.recording ? mic.stop() : void mic.start())}>
                  {mic.recording ? <Square size={12} fill="currentColor" /> : <Mic size={13} />}
                  {mic.recording ? `Done (${Math.floor(mic.seconds)}s)` : "Record my voice"}
                </Button>
              </>
            )}
            {s.exists && (
              <>
                <Kicker tone="accent">YOUR VOICE IS READY</Kicker>
                <label className="flex items-center gap-3 text-sm text-ivory-2">
                  <input type="checkbox" checked={s.use_as_narrator} disabled={!!busy} onChange={(e) => void act("saving…", async () => status.setData(await call<Status>("/voice/use", json({ on: e.target.checked }))))} className="accent-[var(--maroon-3)]" />
                  <span>Use my voice as narrator</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {bookId && (
                    <Button
                      tone="ghost"
                      disabled={!!busy}
                      onClick={() =>
                        player.playing
                          ? player.stop()
                          : void act("reading this page as you…", async () => {
                              const r = await call<{ audios: string[] }>(`/books/${bookId}/voice/page`, json({ chapter, page, language: lang }));
                              player.play(r.audios);
                            })
                      }
                    >
                      {player.playing ? <Square size={12} fill="currentColor" /> : <Play size={13} />}
                      {player.playing ? "Stop" : "Hear this page in my voice"}
                    </Button>
                  )}
                  <Button tone="quiet" disabled={!!busy} onClick={() => void act("deleting your voice…", async () => (player.stop(), setConsent(false), status.setData(await call<Status>("/voice", { method: "DELETE" }))))}>
                    <Trash2 size={13} /> Delete my voice
                  </Button>
                </div>
              </>
            )}
            {mic.error && <ErrorLine>{mic.error}</ErrorLine>}
            {busy && <Ink label={busy} />}
            {error && <ErrorLine>{error}</ErrorLine>}
          </div>
        )
      }
    </Loaded>
  );
}
