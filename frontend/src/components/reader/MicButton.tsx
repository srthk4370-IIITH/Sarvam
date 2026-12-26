"use client";

import { Mic } from "lucide-react";
import { useRef, useState } from "react";
import { companionApi, errorText, isComingSoon } from "@/lib/api";
import { cx } from "@/components/ui";

/** Hold to talk: records while pressed, sends to Saaras speech-to-text, returns the words. */
export function MicButton({
  language,
  onText,
  onError,
}: {
  language: string;
  onText: (text: string) => void;
  onError: (msg: string) => void;
}) {
  const [state, setState] = useState<"idle" | "recording" | "transcribing">("idle");
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  async function start() {
    if (state !== "idle") return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
        if (blob.size < 2000) {
          setState("idle");
          return;
        }
        setState("transcribing");
        try {
          const res = await companionApi.stt(blob, language);
          if (res.text.trim()) onText(res.text.trim());
        } catch (e) {
          onError(isComingSoon(e) ? "Voice input is coming soon. Type your question for now." : errorText(e));
        } finally {
          setState("idle");
        }
      };
      rec.current = r;
      r.start();
      setState("recording");
    } catch {
      onError("Microphone not available. Allow mic access, or type instead.");
    }
  }

  function stop() {
    if (rec.current && rec.current.state === "recording") rec.current.stop();
  }

  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault();
        void start();
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          void start();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") stop();
      }}
      aria-label={state === "recording" ? "Recording, release to send" : "Hold to talk"}
      title="Hold to talk"
      className={cx(
        "relative grid h-10 w-10 shrink-0 place-items-center rounded-full border transition select-none",
        state === "recording"
          ? "border-seal bg-seal/20 text-white"
          : state === "transcribing"
            ? "border-line-2 text-glow"
            : "border-line-2 text-text-2 hover:border-glow/50 hover:text-glow",
      )}
    >
      {state === "recording" && <span className="absolute inset-0 animate-ping rounded-full border border-seal/60" />}
      <Mic size={16} className={state === "transcribing" ? "breathe" : ""} />
    </button>
  );
}
