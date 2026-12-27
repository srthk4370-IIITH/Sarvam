import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, Mic, Square } from "lucide-react";
import { useRef, useState } from "react";
import { api, errorText } from "@/lib/api";
import { fictionApi, type ReadAlong as Result } from "@/lib/api-fiction";
import { Block, Button, Empty, ErrorLine, Ink, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** K3: the child reads a line aloud and the words they read light up. No stars, no scores. */
export default function ReadAlong({ bookId, chapter, page, position, language, selection }: FeatureProps) {
  const state = useLoad(() => api.page(bookId, chapter, page), [bookId, chapter, page]);
  const [at, setAt] = useState(0);
  return (
    <Block kicker="READ ALONG" title="You read, the words glow">
      <Loaded state={state} label="fetching your lines…">
        {(d) => {
          const lines = d.passages.flatMap((p) => p.sentences.map((s, i) => ({ s, pos: p.start + i }))).filter((l) => l.pos <= position);
          const all = selection ? [{ s: selection.text, pos: selection.position }, ...lines] : lines;
          if (!all.length) return <Empty>Read a little of this page first, then read it aloud here.</Empty>;
          const i = Math.min(at, all.length - 1);
          return (
            <div className="space-y-3">
              <Line key={`${chapter}-${page}-${i}`} bookId={bookId} sentence={all[i].s} language={language} />
              <div className="flex items-center justify-between">
                <Button aria-label="Previous line" disabled={i === 0} onClick={() => setAt(i - 1)}>
                  <ChevronLeft size={16} />
                </Button>
                <span className="readout">
                  LINE {i + 1} / {all.length}
                </span>
                <Button aria-label="Next line" disabled={i === all.length - 1} onClick={() => setAt(i + 1)}>
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          );
        }}
      </Loaded>
    </Block>
  );
}

function Line({ bookId, sentence, language }: { bookId: string; sentence: string; language: string }) {
  const [state, setState] = useState<"idle" | "recording" | "listening">("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [err, setErr] = useState("");
  const rec = useRef<MediaRecorder | null>(null);

  async function start() {
    setErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setState("listening");
        try {
          setResult(await fictionApi.readAlong(bookId, new Blob(chunks, { type: r.mimeType || "audio/webm" }), sentence, language));
        } catch (e) {
          setErr(errorText(e));
        } finally {
          setState("idle");
        }
      };
      rec.current = r;
      r.start();
      setResult(null);
      setState("recording");
    } catch {
      setErr("The microphone isn't available. Ask a grown-up to allow it.");
    }
  }

  const words = result?.words ?? sentence.split(/\s+/).map((word) => ({ word, lit: false }));
  // estimated timing: each word's glow follows the one before, longer words taking longer
  const delays = words.map((_, i) => words.slice(0, i).reduce((t, w) => t + 0.12 + w.word.length * 0.04, 0));
  return (
    <div className="space-y-4 rounded-2xl border border-line-2 bg-room-2 p-5">
      <p className="font-serif text-3xl leading-relaxed">
        {words.map((w, i) => (
          <motion.span
            key={i}
            className={`mr-[0.25em] inline-block ${w.lit ? "text-ivory" : "text-ivory-3"}`}
            initial={false}
            animate={w.lit ? { opacity: [0.35, 1], y: [0, -4, 0], textShadow: "0 0 18px rgba(255,248,246,0.6)" } : { opacity: 1, textShadow: "0 0 0px rgba(255,248,246,0)" }}
            transition={{ delay: delays[i], duration: 0.4 }}
          >
            {w.word}
          </motion.span>
        ))}
      </p>
      <div className="flex justify-center">
        <Button tone="wax" className="h-14 px-6 text-lg" disabled={state === "listening"} onClick={() => (state === "recording" ? rec.current?.stop() : void start())}>
          {state === "recording" ? <Square size={18} /> : <Mic size={18} />}
          {state === "recording" ? "I'm done" : "I'll read it"}
        </Button>
      </div>
      {state === "listening" && <Ink label="listening…" />}
      {result && <p className="text-center font-serif text-lg text-ivory">{result.cheer}</p>}
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}
