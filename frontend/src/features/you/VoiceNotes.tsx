import { Lock, Pause, Play, Languages } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { fileUrl, playClips, youApi, type Circle, type VoiceNote } from "@/lib/api-you";
import type { FeatureProps } from "../types";
import { Card, Empty, ErrorLine, Ink, Kicker, useLoad } from "../kit";
import { Recorder } from "./common";
import { FromFriends } from "./friends";
import { toWavPieces } from "../reading/wav";

const key = (bookId: string) => `bb:circle:${bookId}`;
function saved(bookId: string) {
  try {
    return localStorage.getItem(key(bookId)) ?? "";
  } catch {
    return "";
  }
}

// one note sounds at a time
let stopCurrent: () => void = () => {};

function Note({ n, circle, position, language, i }: { n: VoiceNote; circle: string; position: number; language: string; i: number }) {
  const [playing, setPlaying] = useState<"own" | "tr" | null>(null);
  const [error, setError] = useState("");
  const mine = useRef<() => void>(() => {});
  useEffect(() => () => mine.current(), []);
  async function play(which: "own" | "tr") {
    stopCurrent();
    if (playing === which) return;
    setPlaying(which);
    setError("");
    let dead = false;
    let halt = () => {};
    stopCurrent = mine.current = () => {
      dead = true;
      halt();
      setPlaying(null);
    };
    try {
      if (which === "own") {
        const url = await fileUrl(n.audio);
        if (dead) return URL.revokeObjectURL(url);
        const a = new Audio(url);
        a.onended = () => setPlaying(null);
        halt = () => a.pause();
        await a.play();
      } else {
        const r = await youApi.noteVoice(circle, n.id, position, language);
        if (!dead) halt = playClips(r.audios, () => setPlaying(null));
      }
    } catch (e) {
      setPlaying(null);
      setError(errorText(e));
    }
  }
  return (
    <Card i={i}>
      <Kicker>{`${n.name} · p.${n.page + 1}`}</Kicker>
      {/* their own words first; a translation is marked as one */}
      <p className="mt-1 font-serif text-[16px] text-ivory">{n.text}</p>
      {n.translated && <p className="mt-1 font-serif text-sm text-ivory-3">Translated: {n.translated}</p>}
      <div className="mt-2 flex gap-4">
        <button onClick={() => void play("own")} className="readout inline-flex items-center gap-1 hover:text-ivory">{playing === "own" ? <Pause size={11} /> : <Play size={11} />} THEIR VOICE</button>
        {n.translated && <button onClick={() => void play("tr")} className="readout inline-flex items-center gap-1 hover:text-ivory">{playing === "tr" ? <Pause size={11} /> : <Languages size={11} />} IN YOURS</button>}
      </div>
      {error && <ErrorLine>{error}</ErrorLine>}
    </Card>
  );
}

/** SH3: a spoken note left at this page; friends hear it only when they get here. */
export default function VoiceNotes({ bookId, position, language }: FeatureProps) {
  const [circle, setCircle] = useState(() => saved(bookId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string[] | null>(null);
  const state = useLoad<Circle | null>(() => (circle ? youApi.notes(circle, position, language) : Promise.resolve(null)), [circle, position, language]);
  useEffect(() => () => stopCurrent(), []);
  function remember(c: string) {
    setCircle(c);
    try {
      localStorage.setItem(key(bookId), c);
    } catch {}
  }
  async function record(b: Blob) {
    setBusy(true);
    setError("");
    try {
      // WAV whatever the phone recorded (webm, mp4): it can be cut into pieces and heard everywhere
      const [wav] = await toWavPieces(b, 90);
      const r = await youApi.createNote(bookId, position, wav, circle || undefined);
      setSent(r.sent);
      if (r.circle === circle) state.reload();
      else remember(r.circle);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const data = circle ? state.data : null;
  return (
    <div className="space-y-4">
      <p className="font-serif text-lg text-ivory-2">Say something on this page. Your friends hear it when they get here.</p>
      <div className="flex items-center gap-4">
        <Recorder label="Record a note" busy={busy} onError={setError} onBlob={(b) => void record(b)} />
        {busy ? <Ink label="leaving it in the margin…" /> : <span className="text-sm text-ivory-3">Tap, speak, tap again.</span>}
      </div>
      {sent && <p className="text-sm text-ivory-2">{sent.length ? `Sent to ${sent.map((h) => `@${h}`).join(", ")}. They're told at once.` : "Saved. Add a friend in Community and your next note reaches them."}</p>}
      {circle && state.loading && !data && <Ink />}
      {circle && state.error && <ErrorLine onRetry={state.reload}>{state.error}</ErrorLine>}
      {data?.unlocked.map((n, i) => <Note key={n.id} n={n} i={i} circle={data.circle} position={position} language={language} />)}
      {data && data.unlocked.length === 0 && <Empty>No notes up to your page yet.</Empty>}
      {!!data?.waiting_ahead && <p className="flex items-center gap-2 text-sm text-ivory-3"><Lock size={12} /> {data.waiting_ahead} waiting further on.</p>}
      <FromFriends kind="circle" bookId={bookId} verb="Voice notes" onOpen={(x) => remember(x.code)} />
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}
