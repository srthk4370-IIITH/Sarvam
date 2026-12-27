import { AnimatePresence, motion } from "motion/react";
import { Brain, Mic as MicIcon, PhoneOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { feedApi, type Memory, type Teachback, type TeachbackAnswer } from "@/lib/api-feed";
import type { VoiceQueue } from "@/lib/sound";
import { toWavPieces, useRecorder } from "@/features/reading/wav";
import { ErrorLine, cx, softSpring, spring } from "@/ui/kit";
import { Portrait } from "./Conversations";
import { shortName } from "./People";

type Turn = { role: "user" | "assistant"; content: string };

/**
 * V2 Call a character: a voice call, turn by turn. Hold the button (or Space) and speak; let go and
 * they answer in their own voice. Speaking again cuts them off. They know only what you've read and
 * remember what you've talked about before.
 */
export function CallScreen({ who, bookId, position, language, voice, speaking, onEnd }: { who: string | null; bookId: string; position: number; language: string; voice: VoiceQueue; speaking: boolean; onEnd: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [secs, setSecs] = useState(0);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  const rec = useRecorder(async (blob) => {
    if (!who) return;
    setBusy(true);
    setErr("");
    try {
      const [wav] = await toWavPieces(blob, 28);
      const r = await feedApi.call(bookId, who, wav ?? blob, position, language, turnsRef.current.slice(-8));
      setTurns((t) => [...t, { role: "user", content: r.heard }, { role: "assistant", content: r.reply }]);
      if (r.audios?.length) voice.play(r.audios);
    } catch (e) {
      setErr(errorText(e, "The line dropped. Try again."));
    } finally {
      setBusy(false);
    }
  }, 28);
  const recRef = useRef(rec);
  recRef.current = rec;

  useEffect(() => {
    if (!who) return;
    setTurns([]);
    setSecs(0);
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [who]);
  // hold Space to talk; speaking cuts them off
  useEffect(() => {
    if (!who) return;
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      voice.stop();
      void recRef.current.start();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      recRef.current.stop();
    };
    addEventListener("keydown", down, true);
    addEventListener("keyup", up, true);
    return () => {
      removeEventListener("keydown", down, true);
      removeEventListener("keyup", up, true);
    };
  }, [who, voice]);

  const state = rec.recording ? "LISTENING" : busy ? "THINKING" : speaking ? "SPEAKING" : "ON THE LINE";
  const last = [...turns].reverse().find((t) => t.role === "assistant");
  return (
    <AnimatePresence>
      {who && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] flex flex-col items-center overflow-hidden bg-[radial-gradient(80%_60%_at_50%_30%,rgba(var(--glow-deep),0.55),var(--room))] backdrop-blur-xl">
          <div className="readout mt-10 text-maroon-3">
            CALLING FROM YOUR PAGE · {String(Math.floor(secs / 60)).padStart(2, "0")}:{String(secs % 60).padStart(2, "0")}
          </div>
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={softSpring} className="mt-10">
            <Portrait name={who} speaking={speaking} thinking={busy} />
          </motion.div>
          <h2 className="chrome mt-12 font-serif text-5xl">{who}</h2>
          <div className={cx("readout mt-2", state !== "ON THE LINE" && "text-maroon-3")}>◉ {state}</div>
          <div className="mt-8 min-h-[90px] max-w-2xl px-6 text-center">
            <AnimatePresence mode="wait">
              {last && (
                <motion.p key={last.content} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="font-serif text-[22px] leading-relaxed text-ivory italic">
                  {last.content}
                </motion.p>
              )}
              {!last && !busy && <p className="font-serif text-xl text-ivory-3 italic">Hold to speak. They know only what you've read.</p>}
            </AnimatePresence>
            {err && <ErrorLine>{err}</ErrorLine>}
          </div>
          <div className="mt-auto mb-14 flex items-center gap-10">
            <motion.button
              onPointerDown={() => {
                voice.stop();
                void rec.start();
              }}
              onPointerUp={() => rec.stop()}
              onPointerLeave={() => rec.recording && rec.stop()}
              disabled={busy}
              whileTap={{ scale: 0.92 }}
              className={cx("relative grid h-20 w-20 place-items-center rounded-full text-ivory disabled:opacity-40", rec.recording ? "bg-maroon-3" : "bg-maroon")}
              aria-label="Hold to speak"
            >
              {rec.recording && <motion.span className="absolute inset-0 rounded-full border-2 border-maroon-3" animate={{ scale: [1, 1.6], opacity: [0.8, 0] }} transition={{ duration: 1.1, repeat: Infinity }} />}
              <MicIcon size={28} />
            </motion.button>
            <button
              onClick={() => {
                voice.stop();
                rec.stop();
                onEnd();
              }}
              className="grid h-14 w-14 place-items-center rounded-full border border-line-2 bg-black/50 text-ivory hover:bg-[var(--maroon)]"
              aria-label="Hang up"
            >
              <PhoneOff size={20} />
            </button>
          </div>
          <div className="readout mb-6 text-[9px]">HOLD SPACE OR THE BUTTON TO TALK · SPEAK TO INTERRUPT</div>
          {rec.error && <div className="mb-4"><ErrorLine>{rec.error}</ErrorLine></div>}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * CR1 Characters remember you: what you talked about last time, and a way to let them test you
 * (teach-back) on something you've already read.
 */
export function Remembers({ bookId, who, position, language, voice }: { bookId: string; who: string; position: number; language: string; voice: VoiceQueue }) {
  const [mem, setMem] = useState<Memory[]>([]);
  const [q, setQ] = useState<Teachback | null>(null);
  const [a, setA] = useState("");
  const [res, setRes] = useState<TeachbackAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    setMem([]);
    setQ(null);
    setRes(null);
    feedApi.memory(bookId, who, position).then((r) => setMem(r.memories)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, who]);
  const short = shortName(who).split(" ").pop();
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setErr("");
    try {
      await f();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-4 space-y-3">
      {mem.length > 0 && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-maroon-3/25 bg-maroon/10 p-3">
          <div className="readout mb-1.5 inline-flex items-center gap-1.5 text-maroon-3">
            <Brain size={11} /> {short?.toUpperCase()} REMEMBERS YOU
          </div>
          <ul className="space-y-1 text-[13.5px] text-ivory-2">
            {mem.slice(0, 3).map((m) => (
              <li key={m.id}>· You {m.summary.replace(/^you /i, "")}</li>
            ))}
          </ul>
        </motion.div>
      )}
      {!q ? (
        <button disabled={busy} onClick={() => run(async () => { const t = await feedApi.teachback(bookId, who, position, language); setQ(t); if (t.audios?.length) voice.play(t.audios); })} className="readout rounded-full border border-line-2 px-3 py-1.5 text-[9.5px] hover:border-maroon-3 hover:text-ivory disabled:opacity-40">
          {busy ? "THINKING…" : `LET ${short?.toUpperCase()} QUIZ YOU`}
        </button>
      ) : (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-line-2 p-3">
          <div className="readout mb-1 text-[9px]">{short?.toUpperCase()} ASKS YOU</div>
          <p className="font-serif text-[16px] text-ivory italic">{q.question}</p>
          {res ? (
            <div className="mt-2">
              <p className={cx("font-serif text-[15px]", res.correct ? "text-maroon-3" : "text-ivory-2")}>{res.correct ? "✓ " : ""}{res.reply}</p>
              {res.source?.text && <p className="readout mt-2 text-[9px] normal-case">FROM CH {res.source.chapter}: “{res.source.text.slice(0, 140)}{res.source.text.length > 140 ? "…" : ""}”</p>}
            </div>
          ) : (
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (a.trim()) void run(async () => { const r = await feedApi.teachbackAnswer(bookId, who, q.question, a, position, language); setRes(r); if (r.audios?.length) voice.play(r.audios); }); }}>
              <input value={a} onChange={(e) => setA(e.target.value)} placeholder="Answer them…" className="min-w-0 flex-1 rounded-full border border-line-2 bg-transparent px-3 py-1.5 text-sm text-ivory placeholder:text-ivory-3 focus:outline-none" />
              <button disabled={busy || !a.trim()} className="rounded-full bg-maroon px-3 text-sm text-ivory disabled:opacity-30">{busy ? "…" : "Answer"}</button>
            </form>
          )}
        </motion.div>
      )}
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}
