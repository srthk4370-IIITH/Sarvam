"use client";

import { AnimatePresence, motion } from "motion/react";
import { Play, Square } from "lucide-react";
import { useState } from "react";
import { companionApi, errorText, isComingSoon } from "@/lib/api";
import type { VoiceQueue } from "@/lib/sound";
import { Button, ComingSoon, Dots, ErrorNote, ease } from "@/components/ui";
import { MicButton } from "./MicButton";

/** "Previously in <title>" on return: tell what you remember first, or just play the recap. */
export function Previously({
  open,
  onClose,
  bookId,
  title,
  position,
  language,
  voice,
  speaking,
}: {
  open: boolean;
  onClose: () => void;
  bookId: string;
  title: string;
  position: number;
  language: string;
  voice: VoiceQueue;
  speaking: boolean;
}) {
  const [mode, setMode] = useState<"choose" | "tell" | "recap">("choose");
  const [said, setSaid] = useState("");
  const [check, setCheck] = useState<{ missed: string[]; message: string } | null>(null);
  const [recap, setRecap] = useState<{ recap: string; audios: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [soon, setSoon] = useState(false);

  async function playRecap() {
    setMode("recap");
    if (recap) {
      if (recap.audios.length) voice.play(recap.audios);
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const r = await companionApi.recap(bookId, position, language);
      setRecap(r);
      if (r.audios?.length) voice.play(r.audios);
    } catch (e) {
      if (isComingSoon(e)) setSoon(true);
      else setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function sendTell(text = said) {
    if (!text.trim()) return;
    setBusy(true);
    setErr("");
    try {
      setCheck(await companionApi.recapCheck(bookId, text.trim(), position));
    } catch (e) {
      if (isComingSoon(e)) setSoon(true);
      else setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    voice.stop();
    onClose();
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[55] grid place-items-center overflow-y-auto bg-ink/85 p-6 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label={`Previously in ${title}`}
          onKeyDown={(e) => e.key === "Escape" && close()}
        >
          <motion.div
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            transition={{ duration: 0.7, ease }}
            className="w-full max-w-lg"
          >
            <div className="label mb-4 text-center">Welcome back</div>
            <h2 className="text-center font-serif text-4xl font-light text-text">
              Previously in <span className="text-glow-2 italic">{title}</span>
            </h2>

            <div className="mt-10">
              {soon && <ComingSoon what="The recap" />}

              {!soon && mode === "choose" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    autoFocus
                    onClick={() => setMode("tell")}
                    className="rounded-2xl border border-line bg-surface p-5 text-left transition hover:border-glow/40"
                  >
                    <div className="font-serif text-lg text-text">Let me tell you first</div>
                    <p className="mt-1 text-xs text-text-3">Say what you remember. We&apos;ll fill the gaps.</p>
                  </button>
                  <button
                    onClick={playRecap}
                    className="rounded-2xl border border-line bg-surface p-5 text-left transition hover:border-glow/40"
                  >
                    <div className="font-serif text-lg text-text">Just play the recap</div>
                    <p className="mt-1 text-xs text-text-3">A short &ldquo;previously on&rdquo;, read aloud.</p>
                  </button>
                </div>
              )}

              {!soon && mode === "tell" && (
                <div className="space-y-4">
                  {!check ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void sendTell();
                      }}
                      className="space-y-3"
                    >
                      <textarea
                        autoFocus
                        value={said}
                        onChange={(e) => setSaid(e.target.value)}
                        rows={4}
                        placeholder="Last time…"
                        aria-label="What you remember"
                        className="w-full resize-none rounded-2xl border border-line-2 bg-transparent p-4 font-serif text-lg text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
                      />
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs text-text-3">
                          <MicButton
                            language={language}
                            onText={(t) => {
                              setSaid(t);
                              void sendTell(t);
                            }}
                            onError={setErr}
                          />
                          hold to say it
                        </div>
                        <Button type="submit" variant="primary" disabled={!said.trim() || busy}>
                          {busy ? "Checking…" : "That's what I remember"}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="rounded-2xl border border-line bg-surface p-6"
                    >
                      <p className="font-serif text-xl text-text">{check.message}</p>
                      {!!check.missed.length && (
                        <ul className="mt-4 space-y-2">
                          {check.missed.map((m, i) => (
                            <li key={i} className="flex gap-2 text-sm text-text-2">
                              <span className="text-glow">·</span>
                              {m}
                            </li>
                          ))}
                        </ul>
                      )}
                    </motion.div>
                  )}
                </div>
              )}

              {!soon && mode === "recap" && (
                <div className="rounded-2xl border border-line bg-surface p-6">
                  {busy && <Dots label="Remembering where you were…" />}
                  {recap && (
                    <>
                      <p className="font-serif text-xl leading-relaxed text-text">{recap.recap}</p>
                      {!!recap.audios.length && (
                        <button
                          onClick={() => (speaking ? voice.stop() : voice.play(recap.audios))}
                          className="mt-4 inline-flex items-center gap-2 text-xs text-text-3 hover:text-glow"
                        >
                          {speaking ? <Square size={12} /> : <Play size={12} />}
                          {speaking ? "Stop" : "Play again"}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {err && (
                <div className="mt-4">
                  <ErrorNote>{err}</ErrorNote>
                </div>
              )}
            </div>

            <div className="mt-10 flex justify-center">
              <Button variant={mode === "choose" ? "quiet" : "primary"} onClick={close}>
                {mode === "choose" ? "Skip, take me to my page" : "Back to the book"}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
