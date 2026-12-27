/** Shared bits for the reading features: languages, a clip player, a recording mic, one-shot actions. */
import { motion } from "motion/react";
import { Mic as MicIcon, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText, type Language } from "@/lib/api";
import { local } from "@/lib/local";
import { cx } from "../kit";

export const LANG: Record<string, string> = {
  "en-IN": "English", "hi-IN": "हिन्दी", "ta-IN": "தமிழ்", "te-IN": "తెలుగు", "kn-IN": "ಕನ್ನಡ", "mr-IN": "मराठी",
  "pa-IN": "ਪੰਜਾਬੀ", "bn-IN": "বাংলা", "gu-IN": "ગુજરાતી", "ml-IN": "മലയാളം", "od-IN": "ଓଡ଼ିଆ", "ur-IN": "اردو",
};
export const langName = (code?: string | null) => (code ? (LANG[code] ?? code) : "");
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

let cached: Language[] | null = null;
export function useLanguages(): Language[] {
  const [list, setList] = useState<Language[]>(cached ?? Object.entries(LANG).map(([code, name]) => ({ code, name })));
  useEffect(() => {
    if (cached) return;
    api.languages().then((l) => setList((cached = l))).catch(() => {});
  }, []);
  return list;
}

/** The reader's other language, remembered across sheets. */
export function useTargetLanguage(source: string): [string, (c: string) => void] {
  const [code, setCode] = useState(() => local.get<string>("targetLang", ""));
  const value = code && code !== source ? code : source.startsWith("hi") ? "en-IN" : "hi-IN";
  return [value, (c) => (setCode(c), local.set("targetLang", c))];
}

export function LangPick({ value, onChange, exclude, label = "Language" }: { value: string; onChange: (c: string) => void; exclude?: string; label?: string }) {
  const langs = useLanguages().filter((l) => l.code !== exclude);
  return (
    <label className="flex items-center gap-3">
      <span className="readout shrink-0">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1 rounded-full border border-line-2 bg-room-2 px-3 py-1.5 text-sm text-ivory focus:border-maroon-3/60 focus:outline-none">
        {langs.map((l) => (
          <option key={l.code} value={l.code}>
            {LANG[l.code] && LANG[l.code] !== l.name ? `${LANG[l.code]} · ${l.name}` : l.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One user-triggered call with busy / error state. */
export function useAction<T>() {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useCallback(async (fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setError("");
    try {
      const r = await fn();
      setData(r);
      return r;
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  return { data, setData, busy, error, setError, run };
}

/** Plays base64 WAV clips (or URLs) in order, reporting clip index and time for sentence sync. */
export function usePlayer() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState({ clip: -1, time: 0 });
  const rate = useRef(1);
  const stop = useCallback(() => {
    const a = audio.current;
    if (a) {
      a.onended = a.ontimeupdate = a.onloadedmetadata = null;
      a.pause();
      audio.current = null;
    }
    setPlaying(false);
  }, []);
  const playFrom = useCallback(
    (sources: string[], start = 0, offset = 0, onDone?: () => void) => {
      stop();
      const go = (i: number, from: number) => {
        const src = sources[i];
        if (src === undefined) {
          setPlaying(false);
          setAt({ clip: -1, time: 0 });
          onDone?.();
          return;
        }
        const a = new Audio(/^(https?:|data:|blob:)/.test(src) ? src : `data:audio/wav;base64,${src}`);
        a.playbackRate = rate.current;
        audio.current = a;
        setAt({ clip: i, time: from });
        a.ontimeupdate = () => setAt({ clip: i, time: a.currentTime });
        a.onended = () => go(i + 1, 0);
        a.onloadedmetadata = () => {
          if (from > 0) a.currentTime = from;
        };
        setPlaying(true);
        a.play().catch(() => setPlaying(false));
      };
      go(start, offset);
    },
    [stop],
  );
  const setRate = useCallback((r: number) => {
    rate.current = r;
    if (audio.current) audio.current.playbackRate = r;
  }, []);
  useEffect(() => stop, [stop]);
  const play = useCallback((s: string[], onDone?: () => void) => playFrom(s, 0, 0, onDone), [playFrom]);
  return { playing, clip: at.clip, time: at.time, play, playFrom, stop, setRate };
}

/** Hold (or hold Space) to record; releasing hands back the audio itself. */
export function HoldMic({ onAudio, disabled, label, size = 48 }: { onAudio: (b: Blob) => void; disabled?: boolean; label: string; size?: number }) {
  const [rec, setRec] = useState(false);
  const [error, setError] = useState("");
  const r = useRef<MediaRecorder | null>(null);
  const held = useRef(false);
  const start = async () => {
    if (disabled || held.current) return;
    held.current = true;
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const off = () => stream.getTracks().forEach((t) => t.stop());
      if (!held.current) return off();
      const m = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      m.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      m.onstop = () => {
        off();
        setRec(false);
        const blob = new Blob(chunks, { type: m.mimeType || "audio/webm" });
        if (blob.size > 1500) onAudio(blob);
      };
      r.current = m;
      m.start();
      setRec(true);
    } catch {
      held.current = false;
      setError("The microphone isn't available. You can type instead.");
    }
  };
  const stop = () => {
    held.current = false;
    if (r.current?.state === "recording") r.current.stop();
  };
  useEffect(() => stop, []);
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        disabled={disabled}
        aria-label={rec ? "Recording, release to send" : label}
        onPointerDown={(e) => (e.preventDefault(), void start())}
        onPointerUp={stop}
        onPointerLeave={stop}
        onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && (e.preventDefault(), void start())}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && stop()}
        style={{ width: size, height: size }}
        className={cx("relative grid shrink-0 touch-none place-items-center rounded-full select-none disabled:opacity-40", rec ? "bg-maroon text-ivory" : "border border-line-2 text-ivory-2 hover:text-ivory")}
      >
        {rec && [0, 1].map((i) => <motion.span key={i} className="absolute inset-0 rounded-full border border-maroon-3" animate={{ scale: [1, 1.8], opacity: [0.7, 0] }} transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.7 }} />)}
        {rec ? <Square size={13} fill="currentColor" /> : <MicIcon size={17} />}
      </button>
      <span className="text-xs text-ivory-3">{error || (rec ? "Listening. Release to send." : label)}</span>
    </div>
  );
}
