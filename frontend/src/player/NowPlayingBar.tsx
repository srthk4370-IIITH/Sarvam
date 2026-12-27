import { Pause, Play, X } from "lucide-react";
import { player, SPEEDS, usePlayer } from "./index";
import { local } from "@/lib/local";

/** Play, pause, who is speaking, speed; the spoken line when captions are on. Renders nothing when silent. */
export function NowPlayingBar() {
  const s = usePlayer();
  if (!s.playing && !s.paused && !s.preparing) return null;
  const captions = local.get<{ captions?: boolean } | null>("a11y", null)?.captions;
  const translated = !!s.meta.language && !!s.meta.sourceLanguage && s.meta.language.slice(0, 2) !== s.meta.sourceLanguage.slice(0, 2);
  const nextSpeed = SPEEDS.find((x) => x > s.speed + 0.01) ?? SPEEDS[0];
  return (
    <div data-now-playing role="region" aria-label="Now playing" className="fixed inset-x-0 bottom-[5.25rem] z-40 mx-auto w-fit max-w-[min(44rem,94vw)] rounded-2xl border border-line-2 bg-room-2/95 px-3 py-2 text-ivory shadow-xl backdrop-blur-xl">
      {(captions || translated) && s.line && (
        <p role="status" className="mb-2 line-clamp-3 px-1 text-center text-[15px]">
          {s.line}
        </p>
      )}
      {s.asking && (
        <div role="alert" className="mb-2 flex items-center justify-center gap-3">
          <span className="font-serif italic">Still with me?</span>
          <button onClick={player.awake} className="rounded-full bg-maroon px-4 py-1.5 text-sm">
            Yes, keep reading
          </button>
        </div>
      )}
      <div className="flex items-center justify-center gap-3">
        <button onClick={player.toggle} disabled={s.preparing} aria-label={s.playing ? "Pause" : "Play"} className="grid h-9 w-9 place-items-center rounded-full bg-maroon disabled:opacity-50">
          {s.playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <span className="min-w-24 truncate text-center font-serif text-[15px] italic">{s.preparing ? "Preparing voices…" : (s.speaker ?? "narrator")}</span>
        <button onClick={() => player.setSpeed(nextSpeed)} aria-label={`Speed ${s.speed} times. Change speed`} className="rounded-full border border-line-2 px-2.5 py-1 text-xs tabular-nums">
          {s.speed}×
        </button>
        <button onClick={player.stop} aria-label="Stop listening" className="rounded-full p-1.5 text-ivory-3 hover:text-ivory">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
