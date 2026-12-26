"use client";

/**
 * P3 The line that hit you: save a line (with an optional note) to your anthology; it comes back some
 * morning as Today's "morning line". SaveLineButton goes in the selection menu / line menu; Anthology lists
 * a book's saved lines; MorningLine is the Today card.
 */

import { Bookmark, BookmarkCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { studyApi, type AnthologyLine, type MorningLine as ML } from "@/lib/api-study";
import { Button, cx } from "@/components/ui";
import { Failure, ListenButton, Panel, Thinking, useAsync, type StudyProps } from "./kit";

export function SaveLineButton({
  bookId,
  linePosition,
  readerPosition,
  text,
  onSaved,
}: {
  bookId: string;
  linePosition: number;
  readerPosition: number;
  /** Optional exact selection inside the line. */
  text?: string;
  onSaved?: (l: AnthologyLine) => void;
}) {
  const [state, setState] = useState<"idle" | "note" | "busy" | "saved" | "error">("idle");
  const [note, setNote] = useState("");
  async function save() {
    setState("busy");
    try {
      const l = await studyApi.saveLine(bookId, linePosition, readerPosition, note.trim() || undefined, text);
      setState("saved");
      onSaved?.(l);
    } catch {
      setState("error");
    }
  }
  if (state === "note" || state === "busy" || state === "error")
    return (
      <span className="inline-flex items-center gap-2">
        <input
          autoFocus
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void save()}
          placeholder="Why it hit you (optional)"
          aria-label="Why this line hit you"
          className="w-48 border-b border-line-2 bg-transparent py-1 text-sm text-text placeholder:text-text-3 focus:border-[#e4572e]/60 focus:outline-none"
        />
        <Button variant="ghost" onClick={save} disabled={state === "busy"}>
          {state === "error" ? "Retry" : "Keep"}
        </Button>
      </span>
    );
  return (
    <button
      onClick={() => state === "idle" && setState("note")}
      aria-label={state === "saved" ? "Saved to your anthology" : "Save this line to your anthology"}
      className={cx("inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs transition", state === "saved" ? "text-[#e4572e]" : "text-text-3 hover:text-text")}
    >
      {state === "saved" ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
      {state === "saved" ? "In your anthology" : "This line hit me"}
    </button>
  );
}

export function Anthology({ bookId, onJump }: Pick<StudyProps, "bookId" | "onJump">) {
  const list = useAsync<{ book_id: string; title: string; lines: AnthologyLine[] }>();
  const load = list.run;
  useEffect(() => {
    void load(() => studyApi.anthology(bookId));
  }, [bookId, load]);
  const d = list.data;
  return (
    <Panel kicker="Your anthology" title={d ? `Lines from ${d.title}` : "Lines that hit you"} aside={d ? <span className="readout">{d.lines.length}</span> : null}>
      {list.busy && !d && <Thinking label="Opening your anthology" />}
      <Failure error={list.error} onRetry={list.retry} />
      {d && !d.lines.length && <p className="py-6 text-center font-serif text-text-3 italic">Save a line that hits you. It will come back one morning.</p>}
      <ul className="divide-y divide-line">
        {d?.lines.map((l) => (
          <li key={l.id} className="group py-4">
            <button onClick={() => onJump?.(l.position)} className="block text-left" disabled={!onJump}>
              <p className="border-l border-[#e4572e]/60 pl-3 font-serif text-[18px] leading-snug text-text">{l.line}</p>
            </button>
            <div className="mt-1.5 flex items-center justify-between pl-3">
              <span className="label">
                {l.role ? `${l.role} · ` : ""}
                {l.chapter_title}
              </span>
              <button
                onClick={async () => {
                  await studyApi.deleteLine(bookId, l.id).catch(() => null);
                  void load(() => studyApi.anthology(bookId));
                }}
                aria-label="Remove from anthology"
                className="text-text-3 opacity-0 transition group-hover:opacity-100 hover:text-text focus:opacity-100"
              >
                <Trash2 size={13} />
              </button>
            </div>
            {l.note && <p className="mt-1 pl-3 text-sm text-text-3 italic">{l.note}</p>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Today card: one saved line, stable for the day, least-recently-shown first, read aloud at recital pace. */
export function MorningLine({
  bookIds,
  language = "en-IN",
  onOpen,
}: {
  bookIds?: string[];
  language?: string;
  onOpen?: (bookId: string, position: number) => void;
}) {
  const m = useAsync<ML>();
  const load = m.run;
  const key = bookIds?.join(",");
  useEffect(() => {
    void load(() => studyApi.morningLine({ bookIds: key ? key.split(",") : undefined, language, voice: true }));
  }, [key, language, load]);
  const d = m.data;
  if (d && !d.available) return null; // nothing saved yet: Today simply skips this item
  return (
    <section className="glass rounded-2xl p-5">
      <div className="label mb-3">Morning line</div>
      {m.busy && <Thinking label="Picking a line you kept" />}
      <Failure error={m.error} onRetry={m.retry} />
      {d && d.available && (
        <>
          <p className="font-serif text-[22px] leading-snug text-text">{d.line}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="label">
              {d.role ? `${d.role} · ` : ""}
              {d.book_title} · {d.chapter_title}
            </span>
            <span className="flex items-center gap-2">
              <ListenButton clips={d.audios} />
              {onOpen && (
                <Button variant="quiet" onClick={() => onOpen(d.book_id, d.position)}>
                  Open the page
                </Button>
              )}
            </span>
          </div>
          {d.note && <p className="mt-2 border-l border-[#e4572e]/60 pl-3 text-sm text-text-2 italic">You wrote: {d.note}</p>}
        </>
      )}
    </section>
  );
}
