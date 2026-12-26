"use client";

import { Waves } from "lucide-react";
import { useEffect, useState } from "react";
import { fictionApi, type AmbientLayer, type Soundscape as Scape } from "@/lib/api-fiction";
import { cx } from "@/components/ui";
import { soundscape } from "./soundscape-engine";

const NAMES: Record<AmbientLayer, string> = {
  rain: "rain", crowd: "crowd", bells: "bells", wind: "wind", fire: "fire", sea: "sea", night: "night",
};

/**
 * F3 Ambient soundscape: Prism picks which layers fit this page; the browser synthesises them.
 * Off by default. Put the toggle in the listen bar / settings; while `narrating` is true the bed ducks.
 */
export function SoundscapeToggle({
  bookId,
  chapter,
  page,
  narrating = false,
  defaultOn = false,
}: {
  bookId: string;
  chapter: number;
  page: number;
  narrating?: boolean;
  defaultOn?: boolean;
}) {
  const [on, setOn] = useState(defaultOn);
  const [scape, setScape] = useState<Scape | null>(null);
  const [loaded, setLoaded] = useState("");
  const [volume, setVolume] = useState(0.35);
  const key = `${bookId}:${chapter}:${page}`;
  const busy = on && loaded !== key;

  useEffect(() => {
    if (!on) {
      soundscape.stop();
      return;
    }
    let live = true;
    fictionApi
      .soundscape(bookId, chapter, page)
      .then((s) => {
        if (!live) return;
        setScape(s);
        soundscape.set(s.layers);
      })
      .catch(() => live && soundscape.set([]))
      .finally(() => live && setLoaded(`${bookId}:${chapter}:${page}`));
    return () => {
      live = false;
    };
  }, [on, bookId, chapter, page]);

  useEffect(() => soundscape.duck(narrating), [narrating]);
  useEffect(() => soundscape.setVolume(volume), [volume]);
  useEffect(() => () => soundscape.stop(), []);

  const layers = on && scape ? scape.layers : [];
  return (
    <div className="inline-flex items-center gap-3 rounded-full border border-white/10 bg-black/30 py-1 pl-1 pr-3 backdrop-blur">
      <button
        onClick={() => setOn((v) => !v)}
        aria-pressed={on}
        aria-label={on ? "Turn ambient sound off" : "Turn ambient sound on"}
        className={cx(
          "grid h-8 w-8 place-items-center rounded-full transition",
          on ? "bg-white/10 text-text" : "text-text-3 hover:text-text",
        )}
      >
        <Waves size={15} className={busy ? "breathe" : ""} />
      </button>
      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-3">
        {!on ? "ambience off" : busy && !scape ? "listening to the page…" : layers.length ? layers.map((l) => NAMES[l.layer]).join(" · ") : "quiet scene"}
      </span>
      {on && (
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          aria-label="Ambient volume"
          className="w-16"
        />
      )}
    </div>
  );
}
