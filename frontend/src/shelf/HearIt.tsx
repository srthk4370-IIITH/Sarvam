import { Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, errorText, streamCast, type BookContents } from "@/lib/api";
import { catalogueApi } from "@/lib/api-catalogue";
import { VoiceQueue } from "@/lib/sound";
import { cx } from "@/ui/kit";
import { sameTitle } from "./best";

let stopOther: (() => void) | null = null;

const FRONT = /content|preface|copyright|dedicat|transcriber|illustration|note|introduction/i;

/** Where the book really begins: the first passage of prose, past title pages, contents and front matter. */
async function firstSentence(book: BookContents) {
  // front matter often carries the book's own name
  const chapters = book.toc.filter((t) => t.pages > 0 && !FRONT.test(t.title) && !sameTitle(t.title, book.title));
  for (const ch of chapters.slice(0, 4)) {
    const page = await api.page(book.id, ch.index, 0);
    const hit = page.passages.find((p) => {
      const t = p.sentences.join(" ").replace(/\[.*?\]/g, "").trim();
      return t.length > 60 && /\p{Ll}|[\u0900-\u0DFF]/u.test(t) && /[.!?;”"।]/.test(t);
    });
    if (hit) return { chapter: ch.index, passage: hit.start };
  }
  return { chapter: (chapters[0] ?? book.toc[0]).index, passage: 0 };
}

/** Hear it before you start (R7): the book's first real sentence onwards, in full cast. A catalogue book (gid) is fetched first. */
export function HearIt({ bookId, gid, compact }: { bookId?: string; gid?: number | string; compact?: boolean }) {
  const [state, setState] = useState<"idle" | "waiting" | "playing">("idle");
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState("");
  const run = useRef<{ abort: AbortController; voice: VoiceQueue } | null>(null);

  const stop = () => {
    run.current?.abort.abort();
    run.current?.voice.stop();
    run.current = null;
    setState("idle");
  };
  useEffect(() => stop, [bookId, gid]);
  useEffect(() => {
    setSlow(false);
    if (state !== "waiting") return;
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [state]);

  async function play() {
    stopOther?.();
    stopOther = stop;
    setError("");
    setState("waiting");
    const mine = { abort: new AbortController(), voice: new VoiceQueue() };
    run.current = mine;
    mine.voice.begin();
    mine.voice.onEnd = () => run.current === mine && stop();
    try {
      const id = bookId ?? (await catalogueApi.add(Number(gid), false)).id;
      const book = await api.book(id);
      const first = await firstSentence(book);
      if (run.current !== mine) return;
      let clips = 0;
      await streamCast(
        id,
        first.chapter,
        0,
        book.language,
        (c) => {
          if (run.current !== mine || clips >= 3) return;
          // headings and front matter on the same page are passed over
          if (c.passage_start != null && c.passage_start < first.passage) return;
          clips += 1;
          mine.voice.append([c.audio]);
          setState("playing");
          if (clips === 3) {
            mine.voice.close();
            mine.abort.abort(); // a taste, not the whole page: don't pay for the rest
          }
        },
        mine.abort.signal,
      );
      if (run.current === mine) mine.voice.close();
    } catch (e) {
      if (run.current !== mine || mine.abort.signal.aborted) return;
      stop();
      setError(errorText(e, "Couldn't prepare this. Try again in a moment."));
    }
  }

  return (
    <span className="inline-flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (state === "idle") void play();
          else stop();
        }}
        className={cx("inline-flex items-center gap-2 rounded-full border border-line-2 bg-room-2/70 text-ivory hover:border-maroon-3", compact ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm")}
      >
        {state === "idle" ? <Volume2 size={14} /> : <Square size={12} />}
        {state === "idle" ? "Hear it" : state === "waiting" ? (slow ? "Still thinking..." : "Gathering the voices...") : "Stop"}
      </button>
      {error && (
        <span role="alert" className="max-w-56 text-center text-xs text-maroon-3">
          {error}
        </span>
      )}
    </span>
  );
}
