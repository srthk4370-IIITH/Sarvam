import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { playClips } from "@/lib/api-you";
import { local } from "@/lib/local";

/** "Hear it before you start": the book's first line, read aloud in the reader's language (Translate + Bulbul). */
export function useOpening() {
  const [state, setState] = useState<{ id: string; phase: "loading" | "playing"; line: string } | null>(null);
  const stop = useRef<() => void>(() => {});
  const cache = useRef(new Map<string, { line: string; audios: string[] }>());
  useEffect(() => () => stop.current(), []);

  const play = useCallback(async (id: string) => {
    stop.current();
    if (state?.id === id) return setState(null); // a second tap stops it
    setState({ id, phase: "loading", line: "" });
    try {
      let hit = cache.current.get(id);
      if (!hit) {
        const book = await api.book(id);
        // the first real prose: skip title pages, contents and front matter
        const front = /content|preface|copyright|dedicat|transcriber|illustration|note|introduction/i;
        const chapters = [...book.toc].sort((a, b) => a.start - b.start).filter((t) => t.pages > 0 && !front.test(t.title));
        let line = "";
        for (const ch of chapters.slice(0, 4)) {
          const page = await api.page(id, ch.index, 0);
          const p = page.passages.map((x) => x.sentences.join(" ").replace(/\[.*?\]/g, "").trim()).find((t) => t.length > 60 && /[a-z]/.test(t) && /[.!?;”"]/.test(t));
          if (p) {
            const body = p.replace(/^\s*([IVXLC]+|\d+)\.\s+/, ""); // drop a leading section number ("I. ")
            line = body.match(/^.{40,240}?[.!?;](?=\s|$)/)?.[0] ?? body.slice(0, 240);
            break;
          }
        }
        if (!line) throw new Error("no opening line");
        const lang = local.get<string>("lang:reading", "en-IN") ?? "en-IN";
        const r = await api.readAloud(line, lang, book.language, 1);
        hit = { line, audios: r.audios };
        cache.current.set(id, hit);
      }
      setState({ id, phase: "playing", line: hit.line });
      stop.current = playClips(hit.audios, () => setState((s) => (s?.id === id ? null : s)));
    } catch {
      setState(null);
    }
  }, [state]);

  return { opening: state, playOpening: play, stopOpening: () => { stop.current(); setState(null); } };
}
