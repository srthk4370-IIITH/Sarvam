/** Recording helpers: microphone to a Blob, then 16-bit mono WAV pieces the speech APIs accept. */
import { useEffect, useRef, useState } from "react";

const RATE = 24000;

export function useRecorder(onDone: (blob: Blob) => void, maxSeconds: number) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const rec = useRef<MediaRecorder | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const stop = () => {
    if (rec.current?.state === "recording") rec.current.stop();
  };
  const start = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const m = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      m.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      m.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        done.current(new Blob(chunks, { type: m.mimeType || "audio/webm" }));
      };
      rec.current = m;
      m.start();
      setSeconds(0);
      setRecording(true);
    } catch {
      setError("The microphone isn't available. Allow it in the browser and try again.");
    }
  };
  useEffect(() => {
    if (!recording) return;
    const t0 = Date.now();
    const id = window.setInterval(() => {
      const s = (Date.now() - t0) / 1000;
      setSeconds(s);
      if (s >= maxSeconds) stop();
    }, 200);
    return () => window.clearInterval(id);
  }, [recording, maxSeconds]);
  useEffect(
    () => () => {
      done.current = () => {};
      stop();
    },
    [],
  );
  return { recording, seconds, error, start, stop };
}

function encode(samples: Float32Array): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view], { type: "audio/wav" });
}

/** Convert a recording to WAV pieces no longer than `limit` seconds, cut at the quietest nearby moment. */
export async function toWavPieces(blob: Blob, limit: number): Promise<Blob[]> {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer()).finally(() => ctx.close());
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * RATE), RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const all = (await off.startRendering()).getChannelData(0);
  const out: Blob[] = [];
  const max = Math.floor(limit * RATE);
  const step = RATE / 10;
  let from = 0;
  while (all.length - from > max) {
    let cut = from + max;
    let quiet = Infinity;
    for (let at = from + max - 6 * RATE; at + step <= from + max; at += step) {
      let energy = 0;
      for (let i = at; i < at + step; i++) energy += all[i] * all[i];
      if (energy < quiet) [quiet, cut] = [energy, at + step / 2];
    }
    out.push(encode(all.subarray(from, cut)));
    from = cut;
  }
  out.push(encode(all.subarray(from)));
  return out;
}
