import { motion } from "motion/react";
import { Mic, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, errorText, type BookSummary } from "@/lib/api";
import { youApi, type Profile, type ProfilePatch } from "@/lib/api-you";
import { lastSpot, local } from "@/lib/local";
import { applyAccessibility } from "./a11y";
import { cx, spring } from "../kit";

export const LANGS: { code: string; name: string; english: string }[] = [
  { code: "en-IN", name: "English", english: "English" },
  { code: "hi-IN", name: "हिन्दी", english: "Hindi" },
  { code: "bn-IN", name: "বাংলা", english: "Bengali" },
  { code: "gu-IN", name: "ગુજરાતી", english: "Gujarati" },
  { code: "kn-IN", name: "ಕನ್ನಡ", english: "Kannada" },
  { code: "ml-IN", name: "മലയാളം", english: "Malayalam" },
  { code: "mr-IN", name: "मराठी", english: "Marathi" },
  { code: "od-IN", name: "ଓଡ଼ିଆ", english: "Odia" },
  { code: "pa-IN", name: "ਪੰਜਾਬੀ", english: "Punjabi" },
  { code: "ta-IN", name: "தமிழ்", english: "Tamil" },
  { code: "te-IN", name: "తెలుగు", english: "Telugu" },
];
export const langName = (code: string) => LANGS.find((l) => l.code === code)?.name ?? code;

/** Profile with optimistic patch. Accessibility applies to the page as soon as it loads or changes. */
export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const reload = useCallback(() => {
    setError("");
    youApi.profile().then(setProfile).catch((e) => setError(errorText(e)));
  }, []);
  useEffect(reload, [reload]);
  useEffect(() => {
    if (profile) applyAccessibility(profile.accessibility);
  }, [profile]);
  const patch = useCallback(async (p: ProfilePatch) => {
    setSaving(true);
    setError("");
    setProfile((c) => (c ? ({ ...c, ...p, accessibility: { ...c.accessibility, ...p.accessibility } } as Profile) : c));
    try {
      const next = await youApi.patchProfile(p);
      setProfile(next);
      return next;
    } catch (e) {
      setError(errorText(e));
      youApi.profile().then(setProfile).catch(() => {});
      return null;
    } finally {
      setSaving(false);
    }
  }, []);
  return { profile, error, saving, patch, reload };
}

/** The book a cross-book screen acts on: the one passed in, else the one read last. */
export function target(bookId: string, position: number) {
  if (bookId) return { bookId, position };
  const last = lastSpot();
  return { bookId: last?.bookId ?? "", position: last?.spot.position ?? 0 };
}

export function useBooks() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  useEffect(() => {
    api.books().then(setBooks).catch(() => {});
  }, []);
  return books;
}

export const readingLanguage = () => local.get<string>("lang:reading", "en-IN");

/** Tap to record, tap again to send. Gives back the audio itself. */
export function Recorder({ onBlob, onError, busy, label, size = 56 }: { onBlob: (b: Blob) => void; onError: (e: string) => void; busy?: boolean; label: string; size?: number }) {
  const [on, setOn] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (rec.current?.state === "recording") rec.current.stop();
    };
  }, []);
  async function toggle() {
    if (on) return rec.current?.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!alive.current) return;
        setOn(false);
        onBlob(new Blob(chunks, { type: r.mimeType }));
      };
      r.start();
      rec.current = r;
      setOn(true);
    } catch {
      onError("The microphone isn't available.");
    }
  }
  return (
    <button type="button" disabled={busy} onClick={() => void toggle()} aria-label={on ? "Stop and send" : label} className={cx("relative grid shrink-0 place-items-center rounded-full disabled:opacity-40", on ? "bg-maroon-2 text-ivory" : "border border-line-2 text-ivory-2 hover:text-ivory")} style={{ width: size, height: size }}>
      {on && [0, 1].map((i) => <motion.span key={i} className="absolute inset-0 rounded-full border border-maroon-3" animate={{ scale: [1, 1.8], opacity: [0.7, 0] }} transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.7 }} />)}
      {on ? <Square size={15} fill="currentColor" /> : <Mic size={20} />}
    </button>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 py-1.5 text-left disabled:opacity-40">
      <span>
        <span className="block text-sm text-ivory">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-ivory-3">{hint}</span>}
      </span>
      <span className={cx("flex h-5 w-9 shrink-0 rounded-full p-0.5", checked ? "justify-end bg-maroon" : "justify-start bg-white/10")}>
        <motion.span layout transition={spring} className="h-4 w-4 rounded-full bg-ivory" />
      </span>
    </button>
  );
}

export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { id: string; label: string }[] }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1 text-sm text-ivory">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="max-w-[65%] min-w-0 truncate rounded-lg border border-line-2 bg-room-2 px-3 py-1.5 text-sm text-ivory focus:border-maroon-3/60 focus:outline-none">
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

export const LANG_OPTIONS = LANGS.map((l) => ({ id: l.code, label: l.name }));
