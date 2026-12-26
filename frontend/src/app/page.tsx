"use client";

import { useEffect, useRef, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// Public-domain opening of Pride and Prejudice (Jane Austen, 1813).
const SAMPLE = `It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.`;

type Language = { code: string; name: string };


export default function Home() {
  const [text, setText] = useState(SAMPLE);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [language, setLanguage] = useState("ta-IN");
  const [pace, setPace] = useState(1);
  const [status, setStatus] = useState<"idle" | "working" | "playing" | "error">("idle");
  const [error, setError] = useState("");
  const [translated, setTranslated] = useState("");
  const [voice, setVoice] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<string[]>([]);

  useEffect(() => {
    fetch(`${API}/languages`)
      .then((r) => r.json())
      .then(setLanguages)
      .catch(() => setError("Can't reach the server. Is the backend running?"));
  }, []);

  function playNext() {
    const next = queueRef.current.shift();
    if (!next) {
      setStatus("idle");
      return;
    }
    const audio = new Audio(`data:audio/wav;base64,${next}`);
    audioRef.current = audio;
    audio.onended = playNext;
    audio.play().catch(() => setError("Tap Read aloud again to play the audio."));
  }

  async function readAloud() {
    audioRef.current?.pause();
    setStatus("working");
    setError("");
    setTranslated("");
    try {
      const res = await fetch(`${API}/read-aloud`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language, pace }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ?? "Something went wrong.");
      setTranslated(data.text);
      setVoice(data.voice);
      queueRef.current = [...data.audios];
      setStatus("playing");
      playNext();
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  function stop() {
    audioRef.current?.pause();
    queueRef.current = [];
    setStatus("idle");
  }

  return (
    <main className="min-h-screen bg-[#f7f1e3] text-[#2b2118] px-6 py-10">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-serif text-4xl">Read any book, in your language</h1>
        <p className="mt-2 text-[#6b5a48]">
          Paste a passage. Sarvam Translate turns it into your language and Bulbul reads it aloud.
        </p>

        <label className="mt-8 block text-sm font-medium" htmlFor="passage">
          Passage
        </label>
        <textarea
          id="passage"
          className="mt-2 h-48 w-full rounded-lg border border-[#d8cbb3] bg-[#fffaf0] p-4 font-serif text-lg leading-relaxed shadow-sm focus:outline-none focus:ring-2 focus:ring-[#a5733b]"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={4000}
        />

        <div className="mt-4 flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-sm font-medium" htmlFor="language">
              Read it in
            </label>
            <select
              id="language"
              className="mt-1 rounded-lg border border-[#d8cbb3] bg-[#fffaf0] px-3 py-2"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor="pace">
              Speed {pace.toFixed(1)}×
            </label>
            <input
              id="pace"
              type="range"
              min={0.5}
              max={2}
              step={0.1}
              value={pace}
              onChange={(e) => setPace(Number(e.target.value))}
            />
          </div>
          {status === "playing" ? (
            <button onClick={stop} className="rounded-lg bg-[#6b5a48] px-5 py-2 font-medium text-white">
              Stop
            </button>
          ) : (
            <button
              onClick={readAloud}
              disabled={status === "working" || !text.trim()}
              className="rounded-lg bg-[#a5733b] px-5 py-2 font-medium text-white disabled:opacity-60"
            >
              {status === "working" ? "Translating and preparing voice…" : "Read aloud"}
            </button>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-100 p-3 text-red-800">
            {error}
          </p>
        )}

        {translated && (
          <section className="mt-8">
            <h2 className="text-sm font-medium text-[#6b5a48]">
              {status === "playing" ? "Now reading" : "Read"} · voice: {voice}
            </h2>
            <p className="mt-2 rounded-lg bg-[#fffaf0] p-4 font-serif text-lg leading-relaxed">{translated}</p>
          </section>
        )}

        <p className="mt-12 text-xs text-[#8a7862]">
          Powered by Sarvam AI: sarvam-translate:v1 and bulbul:v4-flash. Sample text: Pride and Prejudice (public
          domain).
        </p>
      </div>
    </main>
  );
}
