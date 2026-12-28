import { AnimatePresence, motion } from "motion/react";
import { Mic, Pause, Play, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/i18n";
import { social, subscribe, type VoiceWaiting } from "@/lib/api-social";
import { fileUrl } from "@/lib/api-you";
import { local } from "@/lib/local";
import { softSpring } from "@/ui/kit";
import { RANK, useScreen, useTimeUp, useTurn } from "@/moments/stage";

/** A friend's voice note, arriving by itself wherever the reader is. Never blocks; one tap plays.
 *  One further on than the reader says so and carries nothing until they get there. */
export function VoiceArrivals() {
  const t = useT();
  const [items, setItems] = useState<VoiceWaiting[]>([]);
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);
  const urls = useRef(new Map<string, string>());

  const load = useCallback(() => {
    const book = location.pathname.match(/^\/read\/([^/]+)/)?.[1];
    social.voice(book, book ? local.spot(book)?.position : undefined).then((r) => setItems(r.items)).catch(() => {});
  }, []);
  // closed ones stay closed, but come back once they can be heard
  const [snoozed, setSnoozed] = useState<Set<string>>(() => new Set());
  const screen = useScreen();
  useEffect(() => setSnoozed((x) => (x.size ? new Set() : x)), [screen]);
  const next = items.find((i) => !closed.has(`${i.id}:${i.ready}`) && !snoozed.has(i.id));
  const turn = useTurn("voice", RANK.voice, !!next);
  const waiting = items.some((i) => !i.ready);

  useEffect(() => {
    load();
    const off = subscribe((ev) => (ev.type === "voice" || ev.type === "open") && load());
    const back = () => !document.hidden && load();
    document.addEventListener("visibilitychange", back);
    return () => {
      off();
      document.removeEventListener("visibilitychange", back);
    };
  }, [load]);
  // page turns are not announced: look more often while a note waits for its page
  useEffect(() => {
    const id = setInterval(() => !document.hidden && load(), waiting ? 5000 : 60000);
    return () => clearInterval(id);
  }, [waiting, load]);
  // fetched before the tap, so phones allow it to sound at once
  useEffect(() => {
    const path = next?.audio_url;
    if (path && !urls.current.has(path)) void fileUrl(path).then((u) => urls.current.set(path, u)).catch(() => {});
  }, [next?.audio_url]);

  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(false);
  };
  const close = (i: VoiceWaiting) => {
    stop();
    setError("");
    setClosed((c) => new Set(c).add(`${i.id}:${i.ready}`));
  };
  // unplayed, it steps aside and is back on the next page; one still ahead is said once
  useTimeUp(turn && !playing, 20000, () => {
    if (!next) return;
    if (next.ready) setSnoozed((x) => new Set(x).add(next.id));
    else close(next);
  }, next?.id);
  async function play(i: VoiceWaiting) {
    if (playing) return stop();
    setError("");
    try {
      const url = urls.current.get(i.audio_url!) ?? (await fileUrl(i.audio_url!));
      urls.current.set(i.audio_url!, url);
      const a = new Audio(url);
      audio.current = a;
      a.onended = () => {
        setPlaying(false);
        void social.voiceHeard(i.id).then(() => close(i), () => {});
      };
      await a.play();
      setPlaying(true);
    } catch {
      setError(t("voice.failed", "That didn't play. Tap again."));
    }
  }

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-36 z-50 flex justify-center px-3 sm:top-16 sm:justify-end sm:px-6">
      <AnimatePresence>
        {turn && next && (
          <motion.div
            key={`${next.id}:${next.ready}`}
            data-voice-arrival
            data-moment
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={softSpring}
            className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl border border-maroon-3/50 bg-room-2 p-3 shadow-2xl"
          >
            {next.ready ? (
              <button type="button" onClick={() => void play(next)} aria-label={t("voice.play", "Play voice note")} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-maroon text-ivory">
                {playing ? <Pause size={18} /> : <Play size={18} />}
              </button>
            ) : (
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-2 text-ivory-3">
                <Mic size={18} />
              </span>
            )}
            <p className="min-w-0 flex-1 text-sm text-ivory">
              {next.from} {t("voice.left", "left you a voice note")}
              <span className="block text-xs text-ivory-3">
                {error ||
                  (next.ready
                    ? (next.title ?? t("voice.tap", "Tap to hear it"))
                    : `${t("voice.ahead", "Further on. It opens when you get there")}${next.title ? `: ${next.title}` : ""}`)}
              </span>
            </p>
            <button type="button" onClick={() => close(next)} aria-label={t("voice.later", "Not now")} className="shrink-0 rounded-full p-2 text-ivory-3 hover:text-ivory">
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
