"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Mood } from "@/lib/api";
import type { AmbientLayer } from "@/lib/api-fiction";
import type { Scene, SoundKind } from "@/lib/api-living";
import { local } from "@/lib/local";
import { music } from "@/lib/sound";
import { soundscape } from "@/components/blocks/fiction/soundscape-engine";

const MOOD_MAP: Record<string, Mood> = {
  calm: "calm", tense: "tense", sad: "sad", joyful: "joyful", mysterious: "mysterious",
  romantic: "calm", eerie: "mysterious", grand: "joyful",
};

/** New sound kinds fold into the synthesised layers we have. */
const LAYER_MAP: Record<SoundKind, AmbientLayer> = {
  rain: "rain", crowd: "crowd", bells: "bells", wind: "wind", fire: "fire", sea: "sea", night: "night",
  birds: "wind", carriage: "crowd", clock: "bells", river: "sea", forest: "wind", city: "crowd",
};

/**
 * Sound for the room (PRD 6.4): on by default in every book, following the scene's mood and
 * place. Browsers only allow audio after a gesture, so it starts at the reader's first tap or
 * key. One tap mutes it for good; it ducks under voices and stops when the tab is hidden.
 */
export function useAtmosphere(scene: Scene | null, speaking: boolean) {
  const [on, setOn] = useState(true);
  const [armed, setArmed] = useState(false); // a gesture has happened
  const sceneRef = useRef(scene);

  useEffect(() => {
    queueMicrotask(() => setOn(local.get<boolean>("atmosphere", true)));
  }, []);

  useEffect(() => {
    if (armed) return;
    const arm = () => setArmed(true);
    window.addEventListener("pointerdown", arm, { once: true });
    window.addEventListener("keydown", arm, { once: true });
    return () => {
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
    };
  }, [armed]);

  const apply = useCallback((s: Scene | null) => {
    if (!s) return;
    music.play(MOOD_MAP[s.mood] ?? "calm");
    const layers = new Map<AmbientLayer, number>();
    for (const l of s.sound.layers) {
      const k = LAYER_MAP[l.kind];
      if (k) layers.set(k, Math.max(layers.get(k) ?? 0, l.level));
    }
    if (s.weather === "rain" || s.weather === "storm") layers.set("rain", Math.max(layers.get("rain") ?? 0, s.weather === "storm" ? 0.9 : 0.5));
    if (s.time === "night" && !layers.size) layers.set("night", 0.35);
    soundscape.set([...layers].slice(0, 3).map(([layer, intensity]) => ({ layer, intensity })));
  }, []);

  // follow the scene
  useEffect(() => {
    sceneRef.current = scene;
    if (on && armed) apply(scene);
  }, [scene, on, armed, apply]);

  // voices first
  useEffect(() => {
    soundscape.duck(speaking);
  }, [speaking]);

  // silence when the tab is hidden; resume when back
  useEffect(() => {
    const vis = () => {
      if (document.hidden) {
        music.stop();
        soundscape.stop();
      } else if (on && armed) apply(sceneRef.current);
    };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [on, armed, apply]);

  useEffect(
    () => () => {
      music.stop();
      soundscape.stop();
    },
    [],
  );

  const toggle = useCallback(() => {
    setOn((v) => {
      const next = !v;
      local.set("atmosphere", next);
      if (!next) {
        music.stop();
        soundscape.stop();
      } else {
        setArmed(true);
        apply(sceneRef.current);
      }
      return next;
    });
  }, [apply]);

  return { on, playing: on && armed, toggle };
}
