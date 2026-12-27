import { motion } from "motion/react";
import { Mic, Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { API, ApiError, errorText } from "@/lib/api";
import { Count } from "@/ui/fx";
import { Button, Empty, ErrorLine, Ink, Kicker, cx, spring, useLoad, Loaded } from "../kit";
import type { FeatureProps } from "../types";
import { toWavPieces, useRecorder } from "./wav";

type Text = { language: string; passages: { start: number; text: string }[] };
type Word = { text: string; start: number | null; end: number | null; matched: boolean; read: boolean; passage_start: number };
type Result = { words: Word[]; accuracy: number; wpm: number; missed: string[]; tricky: string[] };

async function get<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, init).catch(() => {
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data.detail === "string" ? data.detail : `Request failed (${res.status}).`, res.status);
  return data as T;
}

/** RA1: read the page aloud; see which words landed, how fast, and hear yourself back in step. */
export default function ReadAloudYourself({ bookId, chapter, page, language, book }: FeatureProps) {
  const lang = language || book?.language || "en-IN";
  const text = useLoad(
    () => (bookId ? get<Text>(`/books/${bookId}/read-myself/text?chapter=${chapter}&page=${page}&language=${lang}`) : Promise.resolve(null)),
    [bookId, chapter, page, lang],
  );
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [t, setT] = useState(Infinity);
  const [mode, setMode] = useState<"idle" | "replay" | "play">("idle");
  const audio = useRef<HTMLAudioElement | null>(null);
  const last = useRef<Blob | null>(null);

  const send = async (blob: Blob) => {
    if (!bookId) return;
    last.current = blob;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      (await toWavPieces(blob, 28)).forEach((p, i) => form.append("audio", p, `read-${i}.wav`));
      form.append("chapter", String(chapter));
      form.append("page", String(page));
      form.append("language", lang);
      const r = await get<Result>(`/books/${bookId}/read-myself`, { method: "POST", body: form });
      setResult(r);
      setUrl(URL.createObjectURL(blob));
      setT(0);
      setMode("replay");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const mic = useRecorder((b) => void send(b), 210);

  const hush = () => {
    audio.current?.pause();
    audio.current = null;
    setMode("idle");
    setT(Infinity);
  };
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  useEffect(() => {
    hush();
    setResult(null);
    setError("");
  }, [bookId, chapter, page, lang]);
  useEffect(() => () => void audio.current?.pause(), []);

  // The clock that lights words: the recording when it plays, otherwise a quicker silent replay.
  useEffect(() => {
    if (mode === "idle" || !result) return;
    const end = Math.max(0, ...result.words.map((w) => w.end ?? 0));
    const t0 = performance.now();
    let id = 0;
    const tick = () => {
      const now = mode === "play" ? (audio.current?.currentTime ?? 0) : ((performance.now() - t0) / 1000) * 3;
      setT(now);
      if (now > end && (mode === "replay" || audio.current?.ended)) return void (setMode("idle"), setT(Infinity));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [mode, result]);

  const playBack = () => {
    hush();
    const a = new Audio(url);
    audio.current = a;
    a.play().then(
      () => (setT(0), setMode("play")),
      () => setError("The recording couldn't be played."),
    );
  };

  if (!bookId) return <Empty>Open a book, then read a page of it in your own voice.</Empty>;
  // While recording, a soft cursor moves at an easy reading pace (a guide, not a measurement).
  const cursor = mic.recording ? Math.floor(mic.seconds * 2.3) : -1;
  let n = 0;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Button
          tone={mic.recording ? "quiet" : "ghost"}
          disabled={busy || !text.data}
          onClick={() => (mic.recording ? mic.stop() : (hush(), setResult(null), void mic.start()))}
        >
          {mic.recording ? <Square size={12} fill="currentColor" /> : <Mic size={13} />}
          {mic.recording ? "I'm done" : result ? "Read it again" : "Start reading"}
        </Button>
        {mic.recording && <span className="readout">{Math.floor(mic.seconds)}S · LISTENING</span>}
      </div>
      {mic.error && <ErrorLine>{mic.error}</ErrorLine>}
      {busy && <Ink label="listening back, word by word…" />}
      {error && <ErrorLine onRetry={last.current ? () => void send(last.current!) : undefined}>{error}</ErrorLine>}

      {result && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="space-y-3">
          <div className="flex gap-6">
            <div>
              <div className="font-mono text-2xl text-ivory"><Count value={result.wpm} /></div>
              <Kicker>words a minute</Kicker>
            </div>
            <div>
              <div className="font-mono text-2xl text-ivory"><Count value={Math.round(result.accuracy * 100)} />%</div>
              <Kicker>of what you read, heard</Kicker>
            </div>
            <Button tone="quiet" className="ml-auto self-center" onClick={mode === "play" ? hush : playBack}>
              {mode === "play" ? <Square size={11} fill="currentColor" /> : <Play size={12} />}
              {mode === "play" ? "Stop" : "Hear yourself"}
            </Button>
          </div>
          {result.tricky.length > 0 && (
            <div className="space-y-1.5">
              <Kicker tone="accent">tricky words</Kicker>
              <div className="flex flex-wrap gap-1.5">
                {result.tricky.map((w) => (
                  <span key={w} className="rounded-full border border-maroon-3/40 bg-maroon/10 px-2.5 py-0.5 font-serif text-[15px] text-ivory">{w}</span>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}

      {result ? (
        <div className="space-y-4 font-serif text-[18px] leading-relaxed">
          {[...new Set(result.words.map((w) => w.passage_start))].map((p) => (
            <p key={p}>
              {result.words.filter((w) => w.passage_start === p).map((w, i) => (
                <span key={i}>
                  <span
                    className={cx(
                      "transition-colors duration-200",
                      !w.read ? "text-ivory-3/60" : !w.matched ? "text-ivory-2 underline decoration-maroon-3 decoration-2 underline-offset-4" : (w.start ?? 0) <= t ? "text-ivory" : "text-ivory-3",
                    )}
                  >
                    {w.text}
                  </span>{" "}
                </span>
              ))}
            </p>
          ))}
        </div>
      ) : (
        <Loaded state={text} label="setting the page…">
          {(d) => (
            <div className="space-y-4 font-serif text-[18px] leading-relaxed text-ivory-2">
              {d?.passages.map((p) => (
                <p key={p.start}>
                  {p.text.split(/\s+/).map((w, i) => {
                    const here = n++ === cursor;
                    return (
                      <span key={i}>
                        <span className={cx("rounded transition-colors duration-300", here && "bg-maroon/40 text-ivory")}>{w}</span>{" "}
                      </span>
                    );
                  })}
                </p>
              ))}
            </div>
          )}
        </Loaded>
      )}
    </div>
  );
}
