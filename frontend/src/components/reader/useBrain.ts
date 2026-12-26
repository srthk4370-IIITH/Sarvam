"use client";

import { useCallback, useRef, useState } from "react";
import { brainApi, errorText, type BrainView } from "@/lib/api";

/** Loads the Book Brain only when something asks for it, and only up to the reader's position. */
export function useBrain(bookId: string) {
  const [brain, setBrain] = useState<BrainView | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const loadedFor = useRef<number | null>(null);
  const inflight = useRef<number | null>(null);

  const load = useCallback(
    async (chapter: number, position: number, force = false) => {
      if (!force && (loadedFor.current === position || inflight.current === position)) return;
      inflight.current = position;
      setState("loading");
      try {
        await brainApi.build(bookId, chapter);
        const view = await brainApi.view(bookId, position);
        if (inflight.current !== position) return;
        setBrain(view);
        loadedFor.current = position;
        setState("idle");
      } catch (e) {
        setError(errorText(e, "The Book Brain couldn't load."));
        setState("error");
      } finally {
        if (inflight.current === position) inflight.current = null;
      }
    },
    [bookId],
  );

  return { brain, state, error, load };
}

export type BrainHandle = ReturnType<typeof useBrain>;
