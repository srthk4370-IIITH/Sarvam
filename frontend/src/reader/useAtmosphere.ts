import { useCallback, useEffect, useRef, useState } from "react";
import type { Mood } from "@/lib/api";
import type { AmbientLayer } from "@/lib/api-fiction";
import type { Scene, SoundKind } from "@/lib/api-living";
import { local } from "@/lib/local";
import { music } from "@/lib/sound";
import { soundscape } from "@/lib/audio/soundscape";
import { score, type Score } from "@/lib/score";

const MOOD: Record<string, Mood> = {
  calm: "calm", tense: "tense", sad: "sad", joyful: "joyful", mysterious: "mysterious",
  romantic: "calm", eerie: "mysterious", grand: "joyful",
};
const LAYER: Record<SoundKind, AmbientLayer> = {
  rain: "rain", crowd: "crowd", bells: "bells", wind: "wind", fire: "fire", sea: "sea", night: "night",
  birds: "wind", carriage: "crowd", clock: "bells", river: "sea", forest: "wind", city: "crowd",
};

/**
 * The sound of the room: on by default, following the scene's mood and place. It starts at the
 * first tap (browsers block autoplay), mutes for good with one tap, ducks under voices and stops
 * when the tab is hidden.
 */
export function useAtmosphere(scene: Scene | null, speaking: boolean, composed: Score | null = null) {
  const [on, setOn] = useState(() => local.get<boolean>("atmosphere", true));
  const [armed, setArmed] = useState(false);
  const last = useRef(scene);
  const comp = useRef(composed);
  comp.current = composed;

  useEffect(() => {
    if (armed) return;
    const arm = () => setArmed(true);
    addEventListener("pointerdown", arm, { once: true });
    addEventListener("keydown", arm, { once: true });
    return () => {
      removeEventListener("pointerdown", arm);
      removeEventListener("keydown", arm);
    };
  }, [armed]);

  const apply = useCallback((s: Scene | null) => {
    if (!s) return;
    // SC1: the page's composed score when there is one; the mood pad otherwise
    if (comp.current) {
      music.stop();
      score.play(comp.current);
    } else {
      score.stop();
      music.play(MOOD[s.mood] ?? "calm");
    }
    const layers = new Map<AmbientLayer, number>();
    for (const l of s.sound.layers) {
      const k = LAYER[l.kind];
      if (k) layers.set(k, Math.max(layers.get(k) ?? 0, l.level));
    }
    if (s.weather === "rain" || s.weather === "storm") layers.set("rain", s.weather === "storm" ? 0.9 : 0.5);
    if (s.time === "night" && !layers.size) layers.set("night", 0.3);
    soundscape.set([...layers].slice(0, 3).map(([layer, intensity]) => ({ layer, intensity })));
  }, []);

  useEffect(() => {
    last.current = scene;
    if (on && armed) apply(scene);
  }, [scene, composed, on, armed, apply]);

  useEffect(() => {
    soundscape.duck(speaking);
    score.duck(speaking);
  }, [speaking]);

  useEffect(() => {
    const vis = () => {
      if (document.hidden) {
        music.stop();
        score.stop();
        soundscape.stop();
      } else if (on && armed) apply(last.current);
    };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [on, armed, apply]);

  useEffect(
    () => () => {
      music.stop();
      score.stop();
      soundscape.stop();
    },
    [],
  );

  const toggle = useCallback(() => {
    const next = !on;
    local.set("atmosphere", next);
    setOn(next);
    if (!next) {
      music.stop();
      score.stop();
      soundscape.stop();
    } else {
      setArmed(true);
      apply(last.current);
    }
  }, [on, apply]);

  return { on, playing: on && armed, toggle };
}
