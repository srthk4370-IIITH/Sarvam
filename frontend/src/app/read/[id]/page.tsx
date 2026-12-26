"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, brainApi, type BookContents, type BrainView, type Language, type Page } from "@/lib/api";

export default function Reader() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<BookContents | null>(null);
  const [chapter, setChapter] = useState(1);
  const [pageNo, setPageNo] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [language, setLanguage] = useState("en-IN");
  const [pace, setPace] = useState(1);
  const [translated, setTranslated] = useState("");
  const [audioState, setAudioState] = useState<"idle" | "working" | "playing">("idle");
  const [brain, setBrain] = useState<BrainView | null>(null);
  const [brainState, setBrainState] = useState<"idle" | "building" | "error">("idle");
  const [error, setError] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<string[]>([]);

  useEffect(() => {
    api
      .book(id)
      .then((b) => {
        setBook(b);
        setLanguage(b.language);
        setChapter(b.toc.length > 1 ? 1 : 0); // skip front matter when there is a chapter 1
      })
      .catch((e) => setError(e.message));
    api.languages().then(setLanguages).catch(() => {});
  }, [id]);

  useEffect(() => {
    if (!book) return;
    stopAudio();
    setTranslated("");
    api.page(id, chapter, pageNo).then(setPage).catch((e) => setError(e.message));
  }, [id, book, chapter, pageNo]);

  // Position at the end of this page = the spoiler limit.
  const position = page
    ? page.passages[page.passages.length - 1].start + page.passages[page.passages.length - 1].sentences.length - 1
    : 0;

  const refreshBrain = useCallback(async () => {
    if (!page) return;
    setBrainState("building");
    try {
      await brainApi.build(id, page.chapter); // Brain builds up to the reader's chapter, never past it
      setBrain(await brainApi.view(id, position));
      setBrainState("idle");
    } catch {
      setBrainState("error");
    }
  }, [id, page, position]);

  useEffect(() => {
    refreshBrain();
  }, [refreshBrain]);

  function stopAudio() {
    audioRef.current?.pause();
    queueRef.current = [];
    setAudioState("idle");
  }

  function playNext() {
    const next = queueRef.current.shift();
    if (!next) {
      setAudioState("idle");
      return;
    }
    const audio = new Audio(`data:audio/wav;base64,${next}`);
    audioRef.current = audio;
    audio.onended = playNext;
    audio.play().catch(() => setError("Tap Listen again to play the audio."));
  }

  async function listen() {
    if (!page || !book) return;
    stopAudio();
    setAudioState("working");
    setError("");
    try {
      const text = page.passages.map((p) => p.sentences.join(" ")).join("\n\n");
      const res = await api.readAloud(text, language, book.language, pace);
      if (language !== book.language) setTranslated(res.text);
      queueRef.current = [...res.audios];
      setAudioState("playing");
      playNext();
    } catch (e) {
      setAudioState("idle");
      setError(e instanceof Error ? e.message : "Couldn't read this page aloud.");
    }
  }

  function go(delta: number) {
    if (!page || !book) return;
    const next = pageNo + delta;
    if (next >= 0 && next < page.pages_in_chapter) setPageNo(next);
    else if (delta > 0 && chapter + 1 < book.toc.length) {
      setChapter(chapter + 1);
      setPageNo(0);
    } else if (delta < 0 && chapter > 0) {
      setChapter(chapter - 1);
      setPageNo(Math.max(book.toc[chapter - 1].pages - 1, 0));
    }
  }

  if (error && !book) return <p className="p-10 text-red-800">{error}</p>;
  if (!book) return <p className="p-10 text-[#6b5a48]">Opening your book…</p>;

  return (
    <main className="min-h-screen bg-[#f7f1e3] text-[#2b2118]">
      <header className="sticky top-0 z-10 border-b border-[#e2d6bf] bg-[#f7f1e3]/95 px-6 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          <Link href="/" className="text-sm text-[#a5733b]">
            ← Library
          </Link>
          <h1 className="font-serif text-xl">{book.title}</h1>
          <select
            aria-label="Chapter"
            className="rounded-lg border border-[#d8cbb3] bg-[#fffaf0] px-2 py-1 text-sm"
            value={chapter}
            onChange={(e) => {
              setChapter(Number(e.target.value));
              setPageNo(0);
            }}
          >
            {book.toc.map((c) => (
              <option key={c.index} value={c.index}>
                {c.title.slice(0, 50)}
              </option>
            ))}
          </select>
          <div className="ml-auto flex items-center gap-3">
            <select
              aria-label="Listen in"
              className="rounded-lg border border-[#d8cbb3] bg-[#fffaf0] px-2 py-1 text-sm"
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                setTranslated("");
              }}
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs text-[#6b5a48]">
              {pace.toFixed(1)}×
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.1}
                value={pace}
                onChange={(e) => setPace(Number(e.target.value))}
                aria-label="Speed"
              />
            </label>
            {audioState === "playing" ? (
              <button onClick={stopAudio} className="rounded-lg bg-[#6b5a48] px-4 py-1.5 text-sm font-medium text-white">
                Stop
              </button>
            ) : (
              <button
                onClick={listen}
                disabled={audioState === "working"}
                className="rounded-lg bg-[#a5733b] px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {audioState === "working" ? "Preparing voice…" : "Listen"}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-8 lg:grid-cols-[1fr_320px]">
        <article>
          {error && (
            <p role="alert" className="mb-4 rounded-lg bg-red-100 p-3 text-red-800">
              {error}
            </p>
          )}
          {page && (
            <>
              <div className="mb-2 text-xs uppercase tracking-wide text-[#8a7862]">
                {page.chapter_title} · page {page.page + 1} of {page.pages_in_chapter}
              </div>
              <div
                className={`grid gap-6 ${translated ? "md:grid-cols-2" : ""} rounded-xl bg-[#fffaf0] p-8 font-serif text-lg leading-relaxed shadow-sm`}
              >
                <div className="space-y-4">
                  {page.passages.map((p) => (
                    <p key={p.start}>{p.sentences.join(" ")}</p>
                  ))}
                </div>
                {translated && (
                  <div className="space-y-4 border-t border-[#e2d6bf] pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
                    {translated.split(/\n\n+/).map((t, i) => (
                      <p key={i}>{t}</p>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-4 flex justify-between">
                <button onClick={() => go(-1)} className="rounded-lg px-4 py-2 text-[#a5733b] hover:bg-[#efe4cf]">
                  ← Previous
                </button>
                <button onClick={() => go(1)} className="rounded-lg px-4 py-2 text-[#a5733b] hover:bg-[#efe4cf]">
                  Next →
                </button>
              </div>
            </>
          )}
        </article>

        <aside className="space-y-5">
          <div className="rounded-xl border border-[#d8cbb3] bg-[#fffaf0] p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg">Book Brain</h2>
              <span className="text-xs text-[#8a7862]">
                {brainState === "building" ? "building…" : brainState === "error" ? "unavailable" : "up to your page"}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#8a7862]">Only what you have read so far. No spoilers.</p>
          </div>

          {brain && (
            <>
              <Panel title={`People you've met (${brain.people.length})`}>
                {brain.people.map((p) => (
                  <details key={p.name} className="py-1">
                    <summary className="cursor-pointer font-medium">{p.name}</summary>
                    <p className="mt-1 text-sm text-[#6b5a48]">{p.about}</p>
                  </details>
                ))}
              </Panel>
              <Panel title="Open questions">
                {brain.threads.filter((t) => !t.resolved).map((t, i) => (
                  <p key={i} className="py-1 text-sm">
                    ? {t.question}
                  </p>
                ))}
              </Panel>
              <Panel title="Places">
                {brain.places.map((p) => (
                  <p key={p.name} className="py-1 text-sm">
                    <span className="font-medium">{p.name}</span>
                    {p.description && <span className="text-[#6b5a48]"> · {p.description}</span>}
                  </p>
                ))}
              </Panel>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[#d8cbb3] bg-[#fffaf0] p-4">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-[#8a7862]">{title}</h3>
      <div className="mt-2 divide-y divide-[#efe4cf]">{children}</div>
    </section>
  );
}
