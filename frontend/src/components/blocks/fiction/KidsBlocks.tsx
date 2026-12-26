"use client";

import { motion } from "motion/react";
import { Mic, Play, Sparkles, Square, Star } from "lucide-react";
import { useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type KidsPage, type ReadAlong as ReadAlongResult, type SfxSound } from "@/lib/api-fiction";
import { MicButton } from "@/components/reader/MicButton";
import { Dots, ErrorNote, cx, ease } from "@/components/ui";
import { Empty, LoadState, Panel, PlayButton, useLoad, useVoice } from "./instrument";
import { playSfx } from "./kids-sfx";

/*
 * Children's blocks. No scores, no streak pressure, nothing graded (PRD 4.2 rule 9, 4.3 minors).
 * Bigger targets (Fitts), warm language, the story always first.
 */

// ---------- K1: expressive narration, picture words, fun questions ----------

/**
 * K1 Story corner for one page: "Read it to me" (storyteller voice + character voices), picture words
 * (emoji + simple meaning) and three fun questions (wonder / feel / spot). Never "what happens next":
 * that's the storyteller moment (K2). Mount: beside/below the page in a children's book.
 */
export function KidsCorner({
  bookId,
  chapter,
  page,
  language,
}: {
  bookId: string;
  chapter: number;
  page: number;
  language: string;
}) {
  const extras = useLoad<KidsPage>(() => fictionApi.kidsPage(bookId, chapter, page, language), [bookId, chapter, page, language]);
  const [narrating, setNarrating] = useState<"idle" | "loading" | "error">("idle");
  const [err, setErr] = useState("");
  const v = useVoice();

  async function readToMe() {
    if (v.playing) return v.stop();
    setNarrating("loading");
    try {
      const r = await fictionApi.kidsNarrate(bookId, chapter, page, language);
      setNarrating("idle");
      v.play(r.clips.map((c) => c.audio));
    } catch (e) {
      setErr(errorText(e));
      setNarrating("error");
    }
  }

  return (
    <Panel kicker="story corner" title="Let's read together">
      <button
        onClick={readToMe}
        disabled={narrating === "loading"}
        className="mb-5 inline-flex w-full items-center justify-center gap-3 rounded-2xl border border-white/15 py-4 text-lg text-text transition hover:border-white/35 disabled:opacity-60"
      >
        {v.playing ? <Square size={18} /> : <Play size={18} />}
        {narrating === "loading" ? "Warming up the storyteller…" : v.playing ? "Stop" : "Read it to me"}
      </button>
      {narrating === "error" && <ErrorNote onRetry={readToMe}>{err}</ErrorNote>}
      <LoadState state={extras.state} error={extras.error} label="Looking for tricky words…" what="Story corner" onRetry={extras.reload} />
      {extras.data && (
        <>
          {extras.data.words.length > 0 && (
            <>
              <div className="label mb-2">picture words</div>
              <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {extras.data.words.map((w, i) => (
                  <motion.div
                    key={w.word}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.06, duration: 0.35, ease }}
                    className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3 text-center"
                  >
                    <div className="text-3xl" aria-hidden>
                      {w.emoji}
                    </div>
                    <div className="mt-1 font-serif text-lg text-text">{w.word}</div>
                    <div className="text-xs text-text-2">{w.meaning}</div>
                  </motion.div>
                ))}
              </div>
            </>
          )}
          <div className="label mb-2">let&apos;s wonder</div>
          <ul className="space-y-2">
            {extras.data.questions.map((q, i) => (
              <li key={i} className="flex items-start gap-3 rounded-2xl border border-white/[0.06] px-4 py-3 text-base text-text">
                <span className="text-xl" aria-hidden>
                  {q.kind === "wonder" ? "🤔" : q.kind === "feel" ? "💛" : "🔍"}
                </span>
                {q.q}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

// ---------- K2: your turn, storyteller ----------

/**
 * K2 Your turn, storyteller: at a chapter break the child says (or types) what happens next; a kind
 * voice cheers the idea without judging it. The "sound shelf" keeps their guesses; once the next
 * chapter is read, each guess can be opened to see how it compares (never graded).
 * Mount: chapter-end moment in a children's book; shelf also on the book page.
 */
export function Storyteller({ bookId, position, language }: { bookId: string; position: number; language: string }) {
  const shelf = useLoad(() => fictionApi.storyteller(bookId, position), [bookId, position]);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<{ text: string; audios: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const v = useVoice();

  async function tell(prediction: string) {
    if (!prediction.trim()) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fictionApi.storytellerAdd(bookId, prediction.trim(), position, language);
      setReply({ text: r.reply, audios: r.audios });
      v.play(r.audios);
      setText("");
      shelf.reload();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function reveal(id: string) {
    try {
      const r = await fictionApi.storytellerReveal(bookId, id, position, language);
      setReply({ text: r.reply, audios: r.audios });
      v.play(r.audios);
      shelf.reload();
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <Panel kicker="your turn" title="What happens next, storyteller?">
      <div className="mb-4 flex items-center gap-3">
        <MicButton language={language} onText={(t) => void tell(t)} onError={setErr} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void tell(text);
          }}
          className="flex flex-1 items-center gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={600}
            placeholder="Hold the mic, or type your idea"
            aria-label="Your idea"
            className="flex-1 rounded-full border border-white/12 bg-transparent px-4 py-2.5 text-base text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
          />
        </form>
      </div>
      {busy && <Dots label="The storyteller is listening…" />}
      {err && <ErrorNote>{err}</ErrorNote>}
      {reply && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mb-5 flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <Sparkles size={18} className="mt-0.5 shrink-0 text-[var(--gold)]" />
          <p className="flex-1 text-base text-text">{reply.text}</p>
          <PlayButton audios={reply.audios} label="Again" />
        </motion.div>
      )}
      {shelf.data && shelf.data.shelf.length > 0 && (
        <>
          <div className="label mb-2">your sound shelf</div>
          <ul className="space-y-2">
            {shelf.data.shelf.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] px-3 py-2">
                <span className={cx("h-2 w-2 shrink-0 rounded-full", s.revealed ? "bg-[var(--gold)]" : "bg-glow")} />
                <span className="flex-1 text-sm text-text">“{s.prediction}”</span>
                {s.reveal_ready ? (
                  <button onClick={() => reveal(s.id)} className="rounded-full border border-white/20 px-3 py-1 text-xs text-text hover:border-white/40">
                    See what happened
                  </button>
                ) : s.revealed ? (
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">{s.revealed.close ? "close!" : "a fun idea"}</span>
                ) : (
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">keep reading</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

// ---------- K3: read-along stars ----------

/**
 * K3 Read-along stars: the child reads one sentence aloud; Saaras listens and each word lights up as
 * it was read. Stars, never a score, and at least one star for trying.
 * Mount: tap a sentence in a children's book → "I'll read it!".
 */
export function ReadAlong({ bookId, sentence, language }: { bookId: string; sentence: string; language: string }) {
  const [state, setState] = useState<"idle" | "recording" | "listening" | "error">("idle");
  const [result, setResult] = useState<ReadAlongResult | null>(null);
  const [err, setErr] = useState("");
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setState("listening");
        try {
          const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
          setResult(await fictionApi.readAlong(bookId, blob, sentence, language));
          setState("idle");
        } catch (e) {
          setErr(errorText(e));
          setState("error");
        }
      };
      rec.current = r;
      r.start();
      setState("recording");
      setResult(null);
    } catch {
      setErr("The microphone isn't available. Ask a grown-up to allow it.");
      setState("error");
    }
  }

  const words = result?.words ?? sentence.split(/\s+/).map((w) => ({ word: w, lit: false }));
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0c0c10]/85 p-5">
      <p className="mb-5 flex flex-wrap gap-x-2 gap-y-1 font-serif text-2xl leading-relaxed">
        {words.map((w, i) => (
          <motion.span
            key={i}
            animate={{ color: w.lit ? "var(--gold)" : "var(--text)", textShadow: w.lit ? "0 0 18px rgba(217,181,111,0.45)" : "0 0 0 transparent" }}
            transition={{ delay: result ? i * 0.12 : 0, duration: 0.3 }}
          >
            {w.word}
          </motion.span>
        ))}
      </p>
      <div className="flex items-center gap-4">
        <button
          onClick={() => (state === "recording" ? rec.current?.stop() : start())}
          disabled={state === "listening"}
          aria-label={state === "recording" ? "I'm done" : "I'll read it"}
          className={cx(
            "inline-flex h-14 items-center gap-2 rounded-full px-6 text-lg transition",
            state === "recording" ? "bg-glow text-ink" : "border border-white/20 text-text hover:border-white/40",
          )}
        >
          {state === "recording" ? <Square size={18} /> : <Mic size={18} />}
          {state === "recording" ? "I'm done" : state === "listening" ? "Listening…" : "I'll read it!"}
        </button>
        {result && (
          <div className="flex items-center gap-1" aria-label={`${result.stars} stars`}>
            {[1, 2, 3].map((n) => (
              <motion.span key={n} initial={{ scale: 0 }} animate={{ scale: n <= result.stars ? 1 : 0.6 }} transition={{ delay: 0.3 + n * 0.15, type: "spring" }}>
                <Star size={26} className={n <= result.stars ? "fill-[var(--gold)] text-[var(--gold)]" : "text-text-3"} />
              </motion.span>
            ))}
          </div>
        )}
      </div>
      {result && <p className="mt-3 text-base text-text-2">{result.cheer}</p>}
      {state === "error" && <p className="mt-3 text-sm text-text-2">{err}</p>}
    </div>
  );
}

// ---------- K4: sound-effect taps ----------

/**
 * K4 Sound-effect taps: words on this page that make a sound (the cow, the bell, the door). Tap to hear.
 * Mount: under the page in a children's book; or wrap those words inline using the returned list.
 */
export function SoundTaps({ bookId, chapter, page }: { bookId: string; chapter: number; page: number }) {
  const { data, state, error, reload } = useLoad(() => fictionApi.sfx(bookId, chapter, page), [bookId, chapter, page]);
  const [hit, setHit] = useState<string | null>(null);
  return (
    <div>
      <LoadState state={state} error={error} label="Listening for sounds on this page…" what="Sound taps" onRetry={reload} />
      {data && !data.taps.length && <Empty>No sounds on this page. Turn the page and listen!</Empty>}
      <div className="flex flex-wrap gap-2">
        {data?.taps.map((t) => (
          <motion.button
            key={t.word}
            whileTap={{ scale: 0.92 }}
            onClick={() => {
              playSfx(t.sound as SfxSound);
              setHit(t.word);
              setTimeout(() => setHit(null), 600);
            }}
            className={cx(
              "min-h-12 rounded-2xl border px-5 font-serif text-xl transition",
              hit === t.word ? "border-[var(--gold)] text-[var(--gold)]" : "border-white/15 text-text hover:border-white/35",
            )}
          >
            {t.word}
          </motion.button>
        ))}
      </div>
    </div>
  );
}
