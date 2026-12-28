import { BookOpen, ImagePlus, Quote, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useFavourites } from "@/foryou/favStore";
import { api, type BookContents } from "@/lib/api";
import { catalogueApi, type CatalogueBook } from "@/lib/api-catalogue";
import { forum, type Attachments, type Comment, type Draft, type Flair, type Post } from "@/lib/api-social";
import { Button, cx, useNote } from "@/ui/kit";
import { HoldToRecord, inputCls, socialError, useBooks, useFetch, workIdFor } from "./common";
import { BookChip, FLAIRS } from "./posts";

const MAX_PICTURE = 6 * 1024 * 1024;

/** The chapter list of your own copy of this work, if you have one. */
export function useWorkToc(workId: string | undefined) {
  const mine = useBooks().find((b) => workIdFor(b) === workId);
  const [book, setBook] = useState<BookContents | null>(null);
  useEffect(() => {
    setBook(null);
    if (mine) api.book(mine.id).then(setBook).catch(() => {});
  }, [mine?.id]);
  return book;
}

let gifsOn: Promise<boolean> | null = null;
function useGifsOn() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    gifsOn ??= forum.gifsOn().then((r) => r.on).catch(() => ((gifsOn = null), false));
    void gifsOn.then(setOn);
  }, []);
  return on;
}

function useObjectUrl(blob: Blob | null) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : ""), [blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

type Line = { text: string; book_id: string; position: number };
type Tray = "line" | "book" | "gif" | null;

type Props = { workId: string; yours: number; autoFocus?: boolean } & (
  | { postId?: undefined; parentId?: undefined; onDone: (p: Post) => void }
  | { postId: string; parentId?: string; onDone: (c: Comment) => void }
);

/** Words plus at most one of each: a picture, a voice note, a line, a book, a GIF. For a room and for a reply. */
export function Composer({ workId, yours, autoFocus, postId, parentId, onDone }: Props) {
  const reply = !!postId;
  const note = useNote();
  const toc = useWorkToc(workId);
  const gifs = useGifsOn();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [flair, setFlair] = useState<Flair>("discussion");
  const [picked, setPicked] = useState<number | null>(null);
  const [picture, setPicture] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [voice, setVoice] = useState<Blob | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  const [book, setBook] = useState<CatalogueBook | null>(null);
  const [gif, setGif] = useState<NonNullable<Attachments["gif"]> | null>(null);
  const [tray, setTray] = useState<Tray>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pictureUrl = useObjectUrl(picture);
  const voiceUrl = useObjectUrl(voice);
  const chapter = picked ?? yours;
  const last = Math.max(yours, chapter, (toc?.toc.length ?? 1) - 1);
  const empty = !body.trim() && !picture && !voice && !line && !book && !gif;

  async function send() {
    setBusy(true);
    setError("");
    setTray(null);
    const draft: Draft = {
      body: body.trim(),
      chapter,
      picture,
      alt: picture ? alt.trim() : undefined,
      audio: voice,
      line: line?.text,
      line_book_id: line?.book_id,
      line_position: line?.position,
      book_gid: book?.gutenberg_id,
      gif_id: gif?.id,
    };
    try {
      const made = postId ? await forum.comment(postId, { ...draft, parent_id: parentId }) : await forum.create({ ...draft, work_id: workId, title: title.trim(), flair });
      if ((made.chapter_raised_from ?? null) != null) note(`The AI moved this to chapter ${made.chapter}, so no one is spoiled.`, "wax");
      setTitle("");
      setBody("");
      setPicture(null);
      setAlt("");
      setVoice(null);
      setLine(null);
      setBook(null);
      setGif(null);
      (onDone as (x: Post | Comment) => void)(reply ? { ...(made as Comment), parent_id: (made as Comment).parent_id ?? parentId } : made);
    } catch (e) {
      setError(socialError(e)); // everything typed is still here
    }
    setBusy(false);
  }

  const tool = "grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line-2 text-ivory-2 hover:text-ivory";
  const toggle = (t: Tray) => setTray((v) => (v === t ? null : t));
  return (
    <>
      {busy && (
        <article aria-live="polite" className="rounded-2xl border border-line bg-room-2/60 p-4 opacity-70">
          <span className="readout text-[9px]">CHECKING</span>
          {title.trim() && <h3 className="mt-2 font-serif text-xl text-ivory">{title}</h3>}
          {body.trim() && <p className="mt-1 font-serif text-[16px] whitespace-pre-line text-ivory-2">{body}</p>}
          {line && <p className="mt-2 font-serif text-[16px] text-ivory-2 italic">“{line.text}”</p>}
          {pictureUrl && <img src={pictureUrl} alt="" className="mt-2 max-h-40 rounded-lg" />}
          {gif && <img src={gif.preview} alt="" className="mt-2 max-h-40 rounded-lg" />}
        </article>
      )}
      <form
        className={cx("space-y-3", busy && "hidden")}
        onSubmit={(e) => {
          e.preventDefault();
          if (!empty && !busy) void send();
        }}
      >
        {!reply && <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" aria-label="Title" maxLength={160} className={inputCls} />}
        <textarea autoFocus={autoFocus} value={body} onChange={(e) => setBody(e.target.value)} placeholder={parentId ? "Reply…" : reply ? "Add to the thread…" : "What do you want to say?"} aria-label={reply ? "Your reply" : "Your post"} rows={reply ? 2 : 6} maxLength={reply ? 2000 : 5000} className={cx(inputCls, "resize-none")} />

        {pictureUrl && (
          <Preview label="picture" onRemove={() => setPicture(null)}>
            <img src={pictureUrl} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
            <input value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={140} placeholder="Describe it (optional)" aria-label="Picture description" className="min-w-0 flex-1 bg-transparent text-sm text-ivory placeholder:text-ivory-3 focus:outline-none" />
          </Preview>
        )}
        {voiceUrl && (
          <Preview label="voice note" onRemove={() => setVoice(null)}>
            <audio src={voiceUrl} controls className="h-9 min-w-0 flex-1" />
          </Preview>
        )}
        {line && (
          <Preview label="line" onRemove={() => setLine(null)}>
            <p className="line-clamp-2 min-w-0 flex-1 font-serif text-[15px] text-ivory italic">“{line.text}”</p>
          </Preview>
        )}
        {book && (
          <Preview label="book" onRemove={() => setBook(null)}>
            <span className="min-w-0 flex-1">
              <BookChip book={{ ...book, book_id: null, author: book.author ?? "" }} />
            </span>
          </Preview>
        )}
        {gif && (
          <Preview label="GIF" onRemove={() => setGif(null)}>
            <img src={gif.preview} alt="" className="h-16 rounded-lg" />
            <span className="flex-1" />
          </Preview>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <label className={cx(tool, "cursor-pointer focus-within:border-maroon-3")} title="Add a picture">
            <ImagePlus size={16} />
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Add a picture"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f && f.size > MAX_PICTURE) return note("Pictures can be 6 MB at most.", "wax");
                if (f) setPicture(f);
              }}
            />
          </label>
          <HoldToRecord onVoice={setVoice} disabled={busy} />
          <button type="button" onClick={() => toggle("line")} aria-expanded={tray === "line"} aria-label="Add a line from the book" title="Add a line" className={tool}>
            <Quote size={15} />
          </button>
          <button type="button" onClick={() => toggle("book")} aria-expanded={tray === "book"} aria-label="Add a book" title="Add a book" className={tool}>
            <BookOpen size={15} />
          </button>
          {gifs && (
            <button type="button" onClick={() => toggle("gif")} aria-expanded={tray === "gif"} aria-label="Add a GIF" className={cx(tool, "text-[11px] font-semibold")}>
              GIF
            </button>
          )}
        </div>

        {tray === "line" && <LinePicker workId={workId} onPick={(l) => (setLine(l), setTray(null))} />}
        {tray === "book" && <BookPicker onPick={(b) => (setBook(b), setTray(null))} />}
        {tray === "gif" && <GifPicker onPick={(g) => (setGif(g), setTray(null))} />}

        {!reply && (
          <div className="flex flex-wrap gap-1.5">
            {FLAIRS.map((f) => (
              <button type="button" key={f.id} onClick={() => setFlair(f.id)} aria-pressed={flair === f.id} className={cx("rounded-full border px-3 py-1 text-xs", flair === f.id ? "border-maroon-3/60 bg-maroon text-ivory" : "border-line text-ivory-3")}>
                {f.label}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-maroon-3">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <label className="flex min-w-0 items-center gap-2 text-[12px] text-ivory-3">
            <span className="shrink-0">Talks about up to</span>
            <select value={chapter} onChange={(e) => setPicked(Number(e.target.value))} className="max-w-40 min-w-0 rounded bg-room-3 px-1.5 py-1 text-ivory">
              {Array.from({ length: last + 1 }, (_, i) => (
                <option key={i} value={i}>
                  {i ? `Chapter ${i}` : "Nothing"}
                </option>
              ))}
            </select>
          </label>
          <Button tone="wax" type="submit" disabled={empty || busy}>
            {reply ? "Reply" : "Post"}
          </Button>
        </div>
      </form>
    </>
  );
}

function Preview({ label, onRemove, children }: { label: string; onRemove: () => void; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line-2 p-2">
      {children}
      <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="shrink-0 rounded-full p-1.5 text-ivory-3 hover:text-ivory">
        <X size={14} />
      </button>
    </div>
  );
}

const trayCls = "scroll-thin max-h-60 space-y-1 overflow-y-auto rounded-xl border border-line-2 p-2";
const rowCls = "block w-full rounded-lg px-3 py-2 text-left hover:bg-white/[0.06]";

/** The lines you kept from this book. */
function LinePicker({ workId, onPick }: { workId: string; onPick: (l: Line) => void }) {
  const { items } = useFavourites();
  const mine = new Set(useBooks().filter((b) => workIdFor(b) === workId).map((b) => b.id));
  const lines = (items ?? []).flatMap((f) => {
    const bid = f.book_id;
    if ((f.kind !== "line" && f.kind !== "page") || !f.text || !bid || !(mine.has(bid) || f.work_id === workId) || !f.ref.startsWith(`${bid}:`)) return [];
    const position = Number(f.ref.slice(bid.length + 1));
    return Number.isInteger(position) ? [{ text: f.text, book_id: bid, position }] : [];
  });
  return (
    <div className={trayCls}>
      {!lines.length && <p className="px-3 py-2 text-sm text-ivory-3">{items ? "No kept lines from this book yet." : "Loading…"}</p>}
      {lines.map((l) => (
        <button type="button" key={`${l.book_id}:${l.position}`} onClick={() => onPick(l)} className={cx(rowCls, "font-serif text-[15px] text-ivory italic")}>
          “{l.text}”
        </button>
      ))}
    </div>
  );
}

function useLater(text: string) {
  const [later, setLater] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setLater(text), 350);
    return () => clearTimeout(t);
  }, [text]);
  return later;
}

function BookPicker({ onPick }: { onPick: (b: CatalogueBook) => void }) {
  const [text, setText] = useState("");
  const q = useLater(text.trim());
  const found = useFetch(() => catalogueApi.search(q, null), [q]);
  return (
    <div className="space-y-2">
      <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Find a book" aria-label="Find a book" className={inputCls} />
      <div className={trayCls}>
        {found.error && <p className="px-3 py-2 text-sm text-maroon-3">{found.error}</p>}
        {found.data && !found.data.books.length && <p className="px-3 py-2 text-sm text-ivory-3">No book by that name.</p>}
        {found.data?.books.map((b) => (
          <button type="button" key={b.gutenberg_id} onClick={() => onPick(b)} className={rowCls}>
            <span className="block truncate font-serif text-[15px] text-ivory">{b.title}</span>
            <span className="block truncate text-[12px] text-ivory-3">{b.author}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function GifPicker({ onPick }: { onPick: (g: NonNullable<Attachments["gif"]>) => void }) {
  const [text, setText] = useState("");
  const q = useLater(text.trim());
  const found = useFetch(() => forum.gifs(q), [q]);
  return (
    <div className="space-y-2">
      <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Search GIFs" aria-label="Search GIFs" maxLength={50} className={inputCls} />
      {found.error && <p className="text-sm text-maroon-3">{found.error}</p>}
      <div className="scroll-thin grid max-h-60 grid-cols-3 gap-1.5 overflow-y-auto">
        {found.data?.gifs.map((g, i) => (
          <button type="button" key={g.id} onClick={() => onPick(g)} aria-label={`GIF ${i + 1}`} className="overflow-hidden rounded-lg border border-line hover:border-maroon-3">
            <img src={g.preview} alt="" loading="lazy" className="h-20 w-full object-cover" />
          </button>
        ))}
      </div>
      <p className="text-right text-[11px] text-ivory-3">Powered by GIPHY</p>
    </div>
  );
}
