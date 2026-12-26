"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  Brain,
  Camera,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Headphones,
  MessageCircleQuestion,
  Music2,
  Square,
  Sparkle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  companionApi,
  errorText,
  isComingSoon,
  type BookContents,
  type CastClip,
  type Envelope,
  type Language,
  type Mood,
  type Page,
  type Pin,
} from "@/lib/api";
import { local } from "@/lib/local";
import { VoiceQueue, chime, crack, music } from "@/lib/sound";
import { BarButton, Dots, ErrorNote, cx, ease } from "@/components/ui";
import { AskSheet } from "@/components/reader/AskSheet";
import { BookMenu } from "@/components/reader/BookMenu";
import { BrainSheet } from "@/components/reader/BrainSheet";
import { EnvelopeReveal, EnvelopeSheet } from "@/components/reader/Envelopes";
import { HmmSheet } from "@/components/reader/HmmSheet";
import { Interlude } from "@/components/reader/Interlude";
import { Previously } from "@/components/reader/Previously";
import { TalkSheet } from "@/components/reader/TalkSheet";
import { useBrain } from "@/components/reader/useBrain";

type Panel = null | "brain" | "ask" | "talk" | "envelopes" | "hmm" | "menu";
const AWAY_MS = 20 * 60 * 1000; // "Previously in…" after 20 minutes away

const MOOD_LABEL: Record<Mood, string> = {
  calm: "calm",
  tense: "tense",
  sad: "wistful",
  joyful: "bright",
  mysterious: "mysterious",
};

export function Reader() {
  const { id } = useParams<{ id: string }>();
  const reduce = useReducedMotion();

  const [book, setBook] = useState<BookContents | null>(null);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [chapter, setChapter] = useState(0);
  const [pageNo, setPageNo] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [pageError, setPageError] = useState("");
  const [fatal, setFatal] = useState("");
  const [interlude, setInterlude] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [previously, setPreviously] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone?: "glow" | "plain" } | null>(null);
  const [idle, setIdle] = useState(false);

  // Listening
  const [listenLang, setListenLang] = useState("en-IN");
  const [pace, setPace] = useState(1);
  const [listenOpen, setListenOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [translated, setTranslated] = useState("");
  const [speaker, setSpeaker] = useState<string | null>(null);
  const castClips = useRef<CastClip[] | null>(null);
  const castAvailable = useRef(true);
  const voice = useMemo(() => new VoiceQueue(), []);

  // Music
  const [musicOn, setMusicOn] = useState(false);
  const [mood, setMood] = useState<Mood | null>(null);

  // Moments
  const [pins, setPins] = useState<Pin[]>([]);
  const [pinsSoon, setPinsSoon] = useState(false);
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [envStatus, setEnvStatus] = useState<"idle" | "loading" | "soon" | "error">("idle");
  const [envError, setEnvError] = useState("");
  const [composing, setComposing] = useState(false);
  const [draftQuestion, setDraftQuestion] = useState("");
  const [reveal, setReveal] = useState<Envelope | null>(null);
  const [snapping, setSnapping] = useState(false);
  const snapInput = useRef<HTMLInputElement>(null);

  const brain = useBrain(id);

  // ---------- Load book and restore the reader's spot ----------
  useEffect(() => {
    api
      .book(id)
      .then((b) => {
        setBook(b);
        const spot = local.spot(id);
        const savedLang = local.get<string>(`lang:${id}`, b.language);
        setListenLang(savedLang);
        setPace(local.get<number>("pace", 1));
        if (spot && spot.chapter < b.toc.length) {
          setChapter(spot.chapter);
          setPageNo(Math.min(spot.page, Math.max(b.toc[spot.chapter].pages - 1, 0)));
          if (Date.now() - spot.at > AWAY_MS && spot.position > b.toc[Math.min(1, b.toc.length - 1)].start)
            setPreviously(true);
        } else {
          setChapter(b.toc.length > 1 ? 1 : 0); // skip front matter when there is a chapter 1
        }
      })
      .catch((e) => setFatal(errorText(e, "Couldn't open this book.")));
    api.languages().then(setLanguages).catch(() => {});
  }, [id]);

  // ---------- Load the page ----------
  useEffect(() => {
    if (!book) return;
    let off = false;
    voice.stop();
    castClips.current = null;
    queueMicrotask(() => {
      if (off) return;
      setTranslated("");
      setSpeaker(null);
      setPageError("");
    });
    api
      .page(id, chapter, pageNo)
      .then((p) => {
        if (off) return;
        setPage(p);
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      })
      .catch((e) => !off && setPageError(errorText(e)));
    return () => {
      off = true;
    };
  }, [id, book, chapter, pageNo, voice, reduce]);

  const position = page
    ? page.passages[page.passages.length - 1].start + page.passages[page.passages.length - 1].sentences.length - 1
    : 0;
  const pageText = useMemo(() => (page ? page.passages.map((p) => p.sentences.join(" ")).join("\n\n") : ""), [page]);

  // Save the spot.
  useEffect(() => {
    if (page && page.chapter === chapter && page.page === pageNo)
      local.setSpot(id, { chapter, page: pageNo, position, at: Date.now() });
  }, [id, page, chapter, pageNo, position]);

  // ---------- Voice ----------
  useEffect(() => {
    voice.subscribe(setSpeaking, (i) => setSpeaker(castClips.current?.[i]?.speaker ?? null));
    return () => voice.stop();
  }, [voice]);

  const showToast = useCallback((text: string, tone: "glow" | "plain" = "plain") => {
    setToast({ text, tone });
    setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 4200);
  }, []);

  async function listen() {
    if (!page || !book) return;
    if (speaking) {
      voice.stop();
      return;
    }
    setPreparing(true);
    setListenOpen(false);
    try {
      // Full cast first (fiction), plain narrator as a fallback.
      if (castAvailable.current) {
        try {
          const { clips } = await companionApi.castAudio(id, chapter, pageNo, listenLang);
          if (clips?.length) {
            castClips.current = clips;
            if (listenLang !== book.language) setTranslated(clips.map((c) => c.text).join(" "));
            voice.play(clips.map((c) => c.audio));
            return;
          }
        } catch (e) {
          if (isComingSoon(e)) castAvailable.current = false;
          else throw e;
        }
      }
      castClips.current = null;
      const res = await api.readAloud(pageText, listenLang, book.language, pace);
      if (listenLang !== book.language) setTranslated(res.text);
      voice.play(res.audios);
    } catch (e) {
      showToast(errorText(e, "Couldn't read this page aloud."));
    } finally {
      setPreparing(false);
    }
  }

  // ---------- Music ----------
  useEffect(() => {
    if (!musicOn || !page) return;
    let off = false;
    companionApi
      .mood(id, page.chapter, page.page)
      .then((r) => {
        if (off) return;
        setMood(r.mood);
        music.play(r.mood);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [musicOn, id, page]);

  function toggleMusic() {
    if (musicOn) {
      music.stop();
      setMusicOn(false);
      setMood(null);
      local.set("music", false);
    } else {
      music.play(mood ?? "calm");
      setMusicOn(true);
    }
  }

  useEffect(() => () => music.stop(), []);

  // ---------- Pins: chime when the book answers one ----------
  const refreshPins = useCallback(
    async (pos: number, announce: boolean) => {
      try {
        const list = await companionApi.pins(id, pos);
        setPins((prev) => {
          if (announce) {
            const newly = list.filter((p) => p.answered && !prev.find((q) => q.id === p.id)?.answered);
            if (newly.length) {
              chime();
              showToast(`The book just answered your question: “${newly[0].question}”`, "glow");
            }
          }
          return list;
        });
      } catch (e) {
        if (isComingSoon(e)) setPinsSoon(true);
      }
    },
    [id, showToast],
  );

  useEffect(() => {
    if (!page) return;
    if (pins.some((p) => !p.answered)) queueMicrotask(() => void refreshPins(position, true));
    // only re-check when the page changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.chapter, page?.page]);

  async function addPin(question: string) {
    const pin = await companionApi.pin(id, question, position);
    setPins((p) => [...p, pin]);
  }

  // ---------- Envelopes: crack open when the book resolves one ----------
  const refreshEnvelopes = useCallback(
    async (pos: number, announce: boolean) => {
      setEnvStatus((s) => (s === "soon" ? s : "loading"));
      try {
        const list = await companionApi.envelopes(id, pos);
        setEnvelopes((prev) => {
          if (announce) {
            const opened = list.find(
              (e) => e.status === "opened" && prev.find((p) => p.id === e.id)?.status === "sealed",
            );
            if (opened) {
              crack();
              setReveal(opened);
            }
          }
          return list;
        });
        setEnvStatus("idle");
      } catch (e) {
        if (isComingSoon(e)) setEnvStatus("soon");
        else {
          setEnvError(errorText(e));
          setEnvStatus("error");
        }
      }
    },
    [id],
  );

  useEffect(() => {
    if (!page) return;
    if (envelopes.some((e) => e.status === "sealed")) queueMicrotask(() => void refreshEnvelopes(position, true));
    // check at chapter changes only (breath marks)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.chapter]);

  async function seal(question: string, guess: string, confidence: number) {
    const env = await companionApi.seal(id, question, guess, confidence / 100, position);
    crack();
    setEnvelopes((list) => [env, ...list]);
    setComposing(false);
    showToast("Sealed. The book will open it when it knows.", "glow");
  }

  // ---------- Navigation ----------
  const goTo = useCallback(
    (c: number, p: number) => {
      if (!book) return;
      const ch = Math.max(0, Math.min(c, book.toc.length - 1));
      setInterlude(null);
      setChapter(ch);
      setPageNo(Math.max(0, Math.min(p, book.toc[ch].pages - 1)));
      setPanel(null);
    },
    [book],
  );

  const go = useCallback(
    (delta: number) => {
      if (!page || !book) return;
      if (interlude !== null) {
        if (delta > 0 && interlude + 1 < book.toc.length) goTo(interlude + 1, 0);
        else if (delta < 0) setInterlude(null);
        return;
      }
      const next = pageNo + delta;
      if (next >= 0 && next < page.pages_in_chapter) setPageNo(next);
      else if (delta > 0) setInterlude(chapter); // breath mark between chapters
      else if (chapter > 0) {
        setChapter(chapter - 1);
        setPageNo(Math.max(book.toc[chapter - 1].pages - 1, 0));
      }
    },
    [page, book, interlude, pageNo, chapter, goTo],
  );

  // ---------- Panels ----------
  const openPanel = useCallback(
    (p: Panel) => {
      setListenOpen(false);
      setPanel((cur) => (cur === p ? null : p));
      if ((p === "brain" || p === "talk") && page) void brain.load(page.chapter, position);
      if (p === "envelopes") void refreshEnvelopes(position, true);
      if (p === "hmm" && !pins.length) void refreshPins(position, false);
    },
    [page, position, brain, refreshEnvelopes, refreshPins, pins.length],
  );

  async function snap(file: File) {
    setSnapping(true);
    setPanel(null);
    try {
      const m = await companionApi.positionFromPhoto(id, file);
      goTo(m.chapter, m.page);
      showToast(`Found your page: ${m.chapter_title}, page ${m.page + 1}.`, "glow");
    } catch (e) {
      showToast(isComingSoon(e) ? "Snap-to-page is coming soon." : errorText(e, "Couldn't find that page."));
    } finally {
      setSnapping(false);
    }
  }

  // ---------- Keyboard ----------
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target;
      if ((t instanceof Element && t.closest("input, textarea, select, [contenteditable=true]")) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (panel || previously || reveal) return;
      const k = e.key.toLowerCase();
      if (k === "arrowright" || k === "pagedown") go(1);
      else if (k === "arrowleft" || k === "pageup") go(-1);
      else if (k === "a") openPanel("ask");
      else if (k === "b") openPanel("brain");
      else if (k === "h") openPanel("hmm");
      else if (k === "t") openPanel("talk");
      else if (k === "e") openPanel("envelopes");
      else if (k === "r") setPreviously(true);
      else if (k === "p") snapInput.current?.click();
      else if (k === "l") void listen();
      else if (k === "m") toggleMusic();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Dim the control bar while reading; bring it back on movement.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), 3500);
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", wake);
    window.addEventListener("touchstart", wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", wake);
      window.removeEventListener("touchstart", wake);
    };
  }, []);

  // ---------- Render ----------
  if (fatal)
    return (
      <main className="grid flex-1 place-items-center p-10">
        <div className="max-w-md space-y-4 text-center">
          <ErrorNote>{fatal}</ErrorNote>
          <Link href="/" className="text-sm text-glow">
            Back to the library
          </Link>
        </div>
      </main>
    );
  if (!book)
    return (
      <main className="grid flex-1 place-items-center">
        <span className="label breathe">Opening your book</span>
      </main>
    );

  const toc = book.toc;
  const langName = (code: string) => languages.find((l) => l.code === code)?.name ?? code;
  const otherLanguage = listenLang !== book.language;
  const progress = position / Math.max(book.total_positions, 1);
  const pinCount = pins.filter((p) => !p.answered).length;

  return (
    <main className="relative flex-1">
      {/* Top: whisper-quiet header */}
      <header
        className={cx(
          "fixed inset-x-0 top-0 z-30 flex items-center justify-between px-5 py-4 transition-opacity duration-700 sm:px-8",
          idle && !panel ? "opacity-0" : "opacity-100",
        )}
      >
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-text-3 transition hover:text-text"
          aria-label="Back to library"
        >
          <ArrowLeft size={15} />
          <span className="label hidden text-inherit sm:inline">Library</span>
        </Link>
        <div className="label max-w-[50vw] truncate text-center text-text-2">{book.title}</div>
        <div className="label w-20 text-right">
          {musicOn && mood ? <span className="text-glow/70">♪ {MOOD_LABEL[mood]}</span> : `${Math.round(progress * 100)}%`}
        </div>
      </header>
      <div className="fixed inset-x-0 top-0 z-30 h-px bg-line">
        <div className="h-full bg-glow/50 transition-all duration-700" style={{ width: `${progress * 100}%` }} />
      </div>

      {/* Page turn zones */}
      {interlude === null && (
        <>
          <button
            onClick={() => go(-1)}
            aria-label="Previous page"
            className="group fixed top-1/2 left-0 z-20 hidden h-40 w-16 -translate-y-1/2 place-items-center text-text-3 opacity-0 transition hover:opacity-100 focus-visible:opacity-100 md:grid"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={() => go(1)}
            aria-label="Next page"
            className="group fixed top-1/2 right-0 z-20 hidden h-40 w-16 -translate-y-1/2 place-items-center text-text-3 opacity-0 transition hover:opacity-100 focus-visible:opacity-100 md:grid"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}

      {/* The page */}
      <div className={cx("mx-auto px-6 pt-28 pb-40 sm:px-10", translated ? "max-w-6xl" : "max-w-[40rem]")}>
        <AnimatePresence mode="wait">
          {interlude !== null ? (
            <motion.div key={`interlude-${interlude}`} exit={{ opacity: 0 }}>
              <Interlude
                bookId={id}
                chapter={interlude}
                chapterTitle={toc[interlude].title}
                nextTitle={interlude + 1 < toc.length ? toc[interlude + 1].title : null}
                position={position}
                onContinue={() => goTo(interlude + 1, 0)}
                onPredict={(q) => {
                  setDraftQuestion(q);
                  setComposing(true);
                  setPanel("envelopes");
                  void refreshEnvelopes(position, false);
                }}
              />
            </motion.div>
          ) : pageError ? (
            <ErrorNote key="err" onRetry={() => goTo(chapter, pageNo)}>
              {pageError}
            </ErrorNote>
          ) : !page ? (
            <div key="loading" className="space-y-4 pt-10">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="shimmer h-4 rounded" style={{ width: `${92 - i * 7}%` }} />
              ))}
            </div>
          ) : (
            <motion.article
              key={`${page.chapter}-${page.page}`}
              initial={{ opacity: 0, y: reduce ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5, ease }}
            >
              <div className="mb-10 flex items-baseline justify-between gap-4">
                <h1 className="font-serif text-lg text-text-2 italic">{page.chapter_title}</h1>
                <span className="label shrink-0">
                  {page.page + 1} / {page.pages_in_chapter}
                </span>
              </div>
              <div className={cx("grid gap-12", translated && "lg:grid-cols-2")}>
                <div className="prose-book" lang={book.language.slice(0, 2)}>
                  {page.passages.map((p) => (
                    <p key={p.start}>{emphasis(p.sentences.join(" "))}</p>
                  ))}
                </div>
                {translated && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="prose-book border-t border-line pt-8 text-text-2 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-12"
                    lang={listenLang.slice(0, 2)}
                    aria-label={`Translation in ${langName(listenLang)}`}
                  >
                    <div className="label mb-4">{langName(listenLang)}</div>
                    {translated.split(/\n\n+/).map((t, i) => (
                      <p key={i}>{t}</p>
                    ))}
                  </motion.div>
                )}
              </div>
              {page.page + 1 === page.pages_in_chapter && (
                <div className="mt-16 flex justify-center">
                  <button onClick={() => go(1)} className="label inline-flex items-center gap-2 hover:text-glow">
                    <Sparkle size={11} /> end of chapter <ChevronRight size={12} />
                  </button>
                </div>
              )}
            </motion.article>
          )}
        </AnimatePresence>
      </div>

      {/* Speaker caption while the cast reads */}
      <AnimatePresence>
        {speaking && speaker && (
          <motion.div
            key={speaker}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="fixed bottom-[5.5rem] left-1/2 z-30 -translate-x-1/2 rounded-full border border-line bg-ink-2/85 px-3 py-1 font-serif text-sm text-glow-2 italic backdrop-blur"
          >
            {speaker}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={cx(
              "fixed top-16 left-1/2 z-[70] max-w-[90vw] -translate-x-1/2 rounded-full border px-5 py-2.5 text-sm backdrop-blur-xl",
              toast.tone === "glow" ? "border-glow/40 bg-glow/10 text-glow-2" : "border-line-2 bg-ink-2/90 text-text-2",
            )}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Listen settings popover */}
      <AnimatePresence>
        {listenOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.25, ease }}
            className="fixed bottom-24 left-1/2 z-40 w-72 -translate-x-1/2 space-y-4 rounded-2xl border border-line-2 bg-ink-2/95 p-5 backdrop-blur-xl"
          >
            <label className="block">
              <span className="label">Listen in</span>
              <select
                value={listenLang}
                onChange={(e) => {
                  setListenLang(e.target.value);
                  local.set(`lang:${id}`, e.target.value);
                  setTranslated("");
                }}
                className="mt-2 block w-full rounded-lg border border-line-2 bg-ink px-3 py-2 text-sm text-text"
              >
                {(languages.length ? languages : [{ code: book.language, name: langName(book.language) }]).map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                    {l.code === book.language ? " (original)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label flex justify-between">
                <span>Speed</span>
                <span className="text-glow">{pace.toFixed(1)}×</span>
              </span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.1}
                value={pace}
                onChange={(e) => {
                  setPace(Number(e.target.value));
                  local.set("pace", Number(e.target.value));
                }}
                className="mt-2 w-full"
                aria-label="Speed"
              />
            </label>
            {otherLanguage && <p className="text-xs text-text-3">The translation appears beside the original while you listen.</p>}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Control bar */}
      <nav
        aria-label="Reader controls"
        className={cx(
          "fixed bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-line bg-ink-2/80 p-1.5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-opacity duration-700 hover:opacity-100 focus-within:opacity-100",
          idle && !speaking && !preparing ? "opacity-25" : "opacity-100",
        )}
      >
        <select
          aria-label="Chapter"
          value={interlude ?? chapter}
          onChange={(e) => goTo(Number(e.target.value), 0)}
          className="hidden max-w-36 cursor-pointer appearance-none truncate rounded-full bg-transparent px-3 py-2 text-xs text-text-2 hover:bg-surface-2 hover:text-text sm:block"
        >
          {toc.map((c) => (
            <option key={c.index} value={c.index} className="bg-ink-2">
              {c.title.slice(0, 48)}
            </option>
          ))}
        </select>
        <span className="mx-1 hidden h-5 w-px bg-line sm:block" />

        <button
          onClick={() => void listen()}
          disabled={preparing || !page || interlude !== null}
          aria-label={speaking ? "Stop reading aloud (L)" : `Listen in ${langName(listenLang)} (L)`}
          className={cx(
            "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm transition disabled:opacity-50",
            speaking ? "bg-glow text-ink" : "text-text hover:bg-surface-2",
          )}
        >
          {preparing ? (
            <Dots label="" />
          ) : speaking ? (
            <Square size={13} fill="currentColor" />
          ) : (
            <Headphones size={16} />
          )}
          <span className="hidden sm:inline">{preparing ? "Preparing" : speaking ? "Stop" : "Listen"}</span>
        </button>
        <button
          onClick={() => setListenOpen((o) => !o)}
          aria-label="Listening language and speed"
          aria-expanded={listenOpen}
          className="h-10 rounded-full px-2.5 font-mono text-[10px] tracking-wider text-text-3 uppercase transition hover:bg-surface-2 hover:text-text"
        >
          {listenLang.slice(0, 2)} · {pace.toFixed(1)}×
        </button>
        <BarButton label={musicOn ? "Music off" : "Mood music"} shortcut="M" active={musicOn} onClick={toggleMusic}>
          <Music2 size={16} />
        </BarButton>

        <span className="mx-1 h-5 w-px bg-line" />

        <BarButton label="Ask" shortcut="A" active={panel === "ask"} onClick={() => openPanel("ask")}>
          <MessageCircleQuestion size={17} />
        </BarButton>
        <BarButton label="Hmm, pin a question" shortcut="H" active={panel === "hmm"} onClick={() => openPanel("hmm")}>
          <span className="font-serif text-[15px] italic">hm</span>
          {pinCount > 0 && (
            <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-glow" aria-label={`${pinCount} open pins`} />
          )}
        </BarButton>
        <BarButton label="Book Brain" shortcut="B" active={panel === "brain"} onClick={() => openPanel("brain")}>
          <Brain size={17} />
        </BarButton>
        <BarButton label="Snap the paper page you're on" shortcut="P" onClick={() => snapInput.current?.click()} disabled={snapping}>
          <Camera size={16} className={snapping ? "breathe" : ""} />
        </BarButton>
        <BarButton label="More" active={panel === "menu"} onClick={() => openPanel("menu")}>
          <Ellipsis size={17} />
        </BarButton>
      </nav>
      <input
        ref={snapInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void snap(f);
        }}
      />

      {/* Summoned surfaces */}
      <BrainSheet
        open={panel === "brain"}
        onClose={() => setPanel(null)}
        chapter={page?.chapter ?? chapter}
        position={position}
        pageText={pageText}
        handle={brain}
      />
      <AskSheet
        open={panel === "ask"}
        onClose={() => setPanel(null)}
        bookId={id}
        position={position}
        language={listenLang}
        onGoTo={goTo}
        onPinned={() => void refreshPins(position, false)}
      />
      <TalkSheet
        open={panel === "talk"}
        onClose={() => setPanel(null)}
        bookId={id}
        chapter={page?.chapter ?? chapter}
        position={position}
        language={listenLang}
        handle={brain}
        voice={voice}
      />
      <EnvelopeSheet
        open={panel === "envelopes"}
        onClose={() => {
          setPanel(null);
          setComposing(false);
        }}
        envelopes={envelopes}
        status={envStatus}
        error={envError}
        draftQuestion={draftQuestion}
        composing={composing}
        setComposing={(v) => {
          if (v) setDraftQuestion("");
          setComposing(v);
        }}
        onSeal={seal}
      />
      <HmmSheet open={panel === "hmm"} onClose={() => setPanel(null)} pins={pins} soon={pinsSoon} onPin={addPin} />
      <BookMenu
        open={panel === "menu"}
        onClose={() => setPanel(null)}
        bookId={id}
        chapter={page?.chapter ?? chapter}
        languages={languages}
        defaultLanguage={book.language}
        onTalk={() => openPanel("talk")}
        onEnvelopes={() => openPanel("envelopes")}
        onPreviously={() => {
          setPanel(null);
          setPreviously(true);
        }}
        onSnap={() => snapInput.current?.click()}
      />
      <Previously
        open={previously}
        onClose={() => setPreviously(false)}
        bookId={id}
        title={book.title}
        position={position}
        language={listenLang}
        voice={voice}
        speaking={speaking}
      />
      <EnvelopeReveal envelope={reveal} onClose={() => setReveal(null)} />
    </main>
  );
}

/** Plain-text e-books mark italics as _word_; show them as real emphasis. */
function emphasis(text: string) {
  const parts = text.split(/_([^_\n]+)_/g);
  return parts.length === 1 ? text : parts.map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}
