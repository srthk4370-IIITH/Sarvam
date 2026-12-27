import { motion } from "motion/react";
import { Mic as MicIcon, Square } from "lucide-react";
import { useRef, useState } from "react";
import { companionApi, errorText } from "@/lib/api";
import { cx } from "@/ui/kit";

/** Hold-or-tap to speak (Saaras): rings ripple while listening; the words come back as text. */
export function Mic({ language, onText, onError, size = 40 }: { language: string; onText: (t: string) => void; onError?: (e: string) => void; size?: number }) {
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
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
        setState("busy");
        try {
          const { text } = await companionApi.stt(new Blob(chunks.current, { type: r.mimeType }), language);
          if (text.trim()) onText(text.trim());
        } catch (e) {
          onError?.(errorText(e, "Couldn't hear that."));
        } finally {
          setState("idle");
        }
      };
      r.start();
      rec.current = r;
      setState("rec");
    } catch {
      onError?.("The microphone isn't available.");
    }
  }

  return (
    <button
      type="button"
      onClick={() => (state === "rec" ? rec.current?.stop() : state === "idle" && void start())}
      aria-label={state === "rec" ? "Stop and send" : "Speak"}
      className={cx("relative grid shrink-0 place-items-center rounded-full transition-colors", state === "rec" ? "bg-maroon-2 text-ivory" : "border border-line-2 text-ivory-2 hover:text-ivory")}
      style={{ width: size, height: size }}
    >
      {state === "rec" &&
        [0, 1].map((i) => (
          <motion.span
            key={i}
            className="absolute inset-0 rounded-full border border-maroon-3"
            animate={{ scale: [1, 1.8], opacity: [0.7, 0] }}
            transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.7, ease: "easeOut" }}
          />
        ))}
      {state === "busy" ? (
        <motion.span className="h-3 w-3 rounded-full border-2 border-ivory-3 border-t-transparent" animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }} />
      ) : state === "rec" ? (
        <Square size={13} fill="currentColor" />
      ) : (
        <MicIcon size={16} />
      )}
    </button>
  );
}
