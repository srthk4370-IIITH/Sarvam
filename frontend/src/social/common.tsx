import { put, stored } from "@/lib/cache";
import { demoSession } from "@/social/auth";
import { AnimatePresence, motion } from "motion/react";
import { Languages, Lock, Mic, MoreHorizontal, Pause, Play, SmilePlus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router";
import { api, errorText, isComingSoon, type BookSummary } from "@/lib/api";
import { fileUrl, youApi } from "@/lib/api-you";
import { API } from "@/lib/api";
import { NEEDS_HANDLE, social, subscribe, type LineRef, type Me, type Reaction, type ReactionKind, type SealKind, type UserCard } from "@/lib/api-social";
import { toWavPieces, useRecorder } from "@/features/reading/wav";
import { Button, ErrorLine, cx, spring, useNote } from "@/ui/kit";

export const socialError = (e: unknown) => (isComingSoon(e) ? "This part of the reading room isn't open on the server yet." : errorText(e));

/** Same rule as the server (social/spoilers.py), so a copy on your shelf can be matched to a community. */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "untitled";
export const workIdFor = (b: { title: string; author: string | null }) => `${slug(b.title)}__${slug(b.author || "unknown")}`;

/** One request shared by everything that mounts together (a chat full of voice notes). */
function shared<T>(fn: () => Promise<T>) {
  let p: Promise<T> | null = null;
  return () => {
    if (!p) {
      p = fn();
      setTimeout(() => (p = null), 10000);
    }
    return p;
  };
}
const shelf = shared(() => api.books());
const readingLanguage = shared(() => youApi.profile().then((p) => p.reading_language));

export function useBooks() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  useEffect(() => {
    shelf().then(setBooks).catch(() => {});
  }, []);
  return books;
}

export function ago(at: number) {
  const s = Date.now() / 1000 - at;
  return s < 60 ? "now" : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
}
export const chapterLabel = (n: number | null | undefined) => (n ? `CH ${n}` : "NO SPOILERS");
export const quote25 = (t: string) => {
  const w = t.replace(/_/g, "").trim().replace(/^["“]+|["”]+$/g, "").split(/\s+/); // we add our own quote marks
  return w.length > 25 ? `${w.slice(0, 25).join(" ")}…` : w.join(" ");
};

/** Loading with a visible error; keeps the old data while reloading. */
export function useFetch<T>(fn: () => Promise<T>, deps: unknown[], key?: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const seq = useRef(0);
  const keyRef = useRef(key);
  keyRef.current = key;
  const reload = useCallback(() => {
    const n = ++seq.current;
    const key = keyRef.current;
    setError("");
    fnRef
      .current()
      .then((d) => {
        if (key) void put(key, d);
        if (n === seq.current) setData(d);
      })
      .catch((e) => n === seq.current && setError(socialError(e)));
  }, []);
  useEffect(() => {
    setData(null);
    reload();
    // what it showed last time, while it asks again
    const n = seq.current;
    if (key) void stored<T>(key).then((v) => v !== undefined && n === seq.current && setData((now) => now ?? v));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, setData, error, reload };
}

/** Call `more` as the reader nears the end of a list. Put the ref on a marker after the last row. */
export function useNearEnd(more: () => void, on: boolean) {
  const [el, setEl] = useState<Element | null>(null);
  const fn = useRef(more);
  fn.current = more;
  useEffect(() => {
    if (!el || !on) return;
    const seen = new IntersectionObserver((rows) => rows.some((r) => r.isIntersecting) && fn.current(), { rootMargin: "800px" });
    seen.observe(el);
    return () => seen.disconnect();
  }, [el, on]);
  return setEl;
}

/** Done on screen at once; if the server doesn't take it, it stays there with a way to try again. */
export function useSend() {
  const [state, setState] = useState<"idle" | "sent" | "failed">("idle");
  const last = useRef<() => Promise<unknown>>(null);
  const run = useCallback((fn: () => Promise<unknown>) => {
    last.current = fn;
    setState("sent");
    fn().catch(() => setState("failed"));
  }, []);
  const retry = useCallback(() => last.current && run(last.current), [run]);
  return { state, run, retry };
}

export function NotSent({ onRetry }: { onRetry: () => void }) {
  return (
    <span role="alert" className="text-xs text-maroon-3">
      Not sent.{" "}
      <button type="button" onClick={(e) => (e.stopPropagation(), onRetry())} className="underline">
        Retry
      </button>
    </span>
  );
}

/** An error line; if the server wants a handle first, the way to pick one. */
export function Oops({ error, onRetry }: { error: string; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <ErrorLine onRetry={onRetry}>
      {error}
      {NEEDS_HANDLE.test(error) && (
        <Link to="/u/me" className="ml-2 text-maroon-3 underline">
          pick one
        </Link>
      )}
    </ErrorLine>
  );
}

/** Run an action and say so if it fails. */
export function useAct() {
  const note = useNote();
  return useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (e) {
        note(socialError(e), "wax");
      }
    },
    [note],
  );
}

let meCache: Me | null = null;
// a saved handle or profile makes the copy stale, even with no screen listening: never flash "pick a handle" again
if (typeof addEventListener === "function") addEventListener("bb:me", () => (meCache = null));
export function useMe() {
  const [me, setMe] = useState<Me | null>(meCache);
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    social
      .me()
      .then((m) => {
        meCache = m;
        setError("");
        setMe(m);
      })
      .catch((e) => setError(socialError(e)));
  }, []);
  useEffect(() => {
    reload();
    addEventListener("bb:me", reload);
    return () => removeEventListener("bb:me", reload);
  }, [reload]);
  return { me, error, reload };
}

/** Unread across all chats, for the nav badge; also shows the server's live notices. */
export function useUnread() {
  const [n, setN] = useState(0);
  const note = useNote();
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const load = () => {
      clearTimeout(t);
      if (demoSession()) return; // no chats without an account
      t = setTimeout(() => social.chats().then((r) => setN(r.chats.reduce((a, c) => a + (c.unread ?? 0), 0))).catch(() => {}), 300);
    };
    load();
    addEventListener("bb:unread", load);
    const off = subscribe((ev) => {
      if (ev.type === "message" || ev.type === "open") load();
      else if (ev.type === "notify") note(ev.text);
      else if (ev.type === "friend") note(ev.event === "request" ? `@${ev.user?.handle} wants to be friends.` : `@${ev.user?.handle} is now part of your circle.`);
    });
    return () => {
      clearTimeout(t);
      removeEventListener("bb:unread", load);
      off();
    };
  }, [note]);
  return n;
}

export function Avatar({ user, size = 36, link = true }: { user: UserCard; size?: number; link?: boolean }) {
  const inner = (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full font-serif text-[#f2ebe3]"
      style={{ width: size, height: size, fontSize: size * 0.44, background: "radial-gradient(circle at 35% 28%, rgba(212,96,111,0.55), rgba(124,29,42,0.55) 45%, rgba(20,8,10,0.95) 78%)", boxShadow: "0 0 0 1px rgba(255,240,232,0.12)" }}
    >
      {user.avatar_url ? <img src={user.avatar_url.startsWith("/social/") ? API + user.avatar_url : user.avatar_url} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : (user.display_name || user.handle || "?")[0].toUpperCase()}
    </span>
  );
  return link && user.handle ? (
    <Link to={`/u/${user.handle}`} aria-label={`@${user.handle}`} onClick={(e) => e.stopPropagation()}>
      {inner}
    </Link>
  ) : (
    inner
  );
}

const SampleTag = () => <span className="readout ml-1.5 text-[8.5px] text-ivory-3">SAMPLE READER</span>;

/** Rooms and Chats: one Community (R10). Friends live inside Chats. */
export function CommunityTabs({ at }: { at: "rooms" | "chats" }) {
  return (
    <nav aria-label="Community" className="mb-4 flex w-fit gap-1 rounded-full border border-line p-1">
      {([["rooms", "/community"], ["chats", "/chats"]] as const).map(([t, to]) => (
        <Link key={t} to={to} aria-current={at === t ? "page" : undefined} className={cx("rounded-full px-4 py-1 text-xs capitalize", at === t ? "bg-maroon text-ivory" : "text-ivory-3 hover:text-ivory")}>
          {t}
        </Link>
      ))}
    </nav>
  );
}

/** A handle that links to the reader; the app's own threads have a name and no page. */
export function Byline({ user }: { user: UserCard }) {
  return user.handle ? (
    <Link to={`/u/${user.handle}`} className="truncate text-[13px] text-ivory-2 hover:text-ivory">
      @{user.handle}
      {user.sample && <SampleTag />}
    </Link>
  ) : (
    <span className="truncate text-[13px] text-ivory-2">{user.display_name ?? "Reader"}</span>
  );
}

export function PersonRow({ user, children, sub }: { user: UserCard; children?: ReactNode; sub?: ReactNode }) {
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex items-center gap-3 rounded-xl border border-line bg-room-2/60 px-3 py-2.5">
      <Avatar user={user} />
      <div className="min-w-0 flex-1">
        <Link to={`/u/${user.handle}`} className="block truncate font-serif text-[17px] text-ivory hover:text-maroon-3">
          {user.display_name || `@${user.handle}`}
          {user.sample && <SampleTag />}
        </Link>
        <span className="readout block truncate text-[9.5px]">{sub ?? (user.now_reading ? `@${user.handle} · READING ${user.now_reading.title.toUpperCase()} · CH ${user.now_reading.chapter}` : `@${user.handle}`)}</span>
      </div>
      {children}
    </motion.div>
  );
}

export function PageHead({ readout, title, aside }: { readout: string; title: string; aside?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="readout text-maroon-3">{readout}</div>
        <h1 className="chrome chrome-sweep mt-2 font-serif text-4xl leading-tight sm:text-5xl" data-text={title} style={{ overflowWrap: "anywhere" }}>
          {title}
        </h1>
      </div>
      {aside}
    </header>
  );
}

export const inputCls = "w-full rounded-xl border border-line-2 bg-transparent px-3.5 py-2.5 font-serif text-[16px] text-ivory placeholder:text-ivory-3 focus:border-maroon-3/60 focus:outline-none";

/** A centred sheet above everything (panels included). */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[75] grid place-items-center overflow-y-auto bg-[rgba(8,2,3,0.7)] p-5 backdrop-blur-sm" onClick={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 18, scale: 0.96 }}
            animate={{ y: 0, scale: 1 }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-line-2 bg-room-2 p-6 shadow-[0_40px_100px_-30px_rgba(0,0,0,1)]"
          >
            <h2 className="font-serif text-2xl text-ivory">{title}</h2>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Confirm({ open, title, body, yes, no = "Keep it closed", onYes, onClose }: { open: boolean; title: string; body: string; yes: string; no?: string; onYes: () => void; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="font-serif text-[16px] text-ivory-2">{body}</p>
      <div className="flex justify-end gap-2">
        <Button tone="quiet" onClick={onClose}>
          {no}
        </Button>
        <Button
          tone="wax"
          onClick={() => {
            onClose();
            onYes();
          }}
        >
          {yes}
        </Button>
      </div>
    </Dialog>
  );
}

/** Report this, and (optionally) block the person. */
export function SafetyMenu({ kind, id, user, onBlocked, onRemove, inline }: { kind: string; id: string; user?: UserCard; onBlocked?: () => void; onRemove?: () => void; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"report" | "block" | "remove" | null>(null);
  const [reason, setReason] = useState("");
  const act = useAct();
  const note = useNote();
  const item = "block w-full rounded-lg px-3 py-1.5 text-left text-[13px] whitespace-nowrap text-ivory-2 hover:bg-white/[0.06] hover:text-ivory";
  const items = (
    <>
      {onRemove && (
        <button type="button" className={item} onClick={() => setMode("remove")}>
          Remove friend
        </button>
      )}
      <button type="button" className={item} onClick={() => setMode("report")}>
        Report
      </button>
      {user?.handle && (
        <button type="button" className={item} onClick={() => setMode("block")}>
          Block @{user.handle}
        </button>
      )}
    </>
  );
  return (
    <span className={inline ? "block" : "relative inline-block"} onClick={(e) => e.stopPropagation()}>
      {inline ? (
        <span className="block border-t border-line pt-2">{items}</span>
      ) : (
      <button type="button" aria-label="More options" aria-expanded={open} onClick={() => setOpen((o) => !o)} onBlur={() => setTimeout(() => setOpen(false), 180)} className="rounded-full p-1 text-ivory-3 hover:text-ivory">
        <MoreHorizontal size={14} />
      </button>
      )}
      {open && (
        <span onMouseDown={(e) => e.preventDefault()} className="absolute top-6 right-0 z-30 block rounded-xl border border-line-2 bg-room-3 p-1 shadow-[0_20px_40px_-15px_rgba(0,0,0,1)]">
          {items}
        </span>
      )}
      <Dialog open={mode === "report"} onClose={() => setMode(null)} title="Report this">
        <textarea autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What's wrong with it?" className={inputCls} />
        <div className="flex justify-end">
          <Button
            tone="wax"
            disabled={!reason.trim()}
            onClick={async () => {
              if (await act(() => social.report(kind, id, reason.trim()))) {
                note("Reported. Thank you.");
                setMode(null);
                setReason("");
              }
            }}
          >
            Send report
          </Button>
        </div>
      </Dialog>
      <Confirm
        open={mode === "remove"}
        onClose={() => setMode(null)}
        title={`Remove @${user?.handle}?`}
        body="You stop being friends. Your chat stays, but neither of you can write in it."
        yes="Remove"
        no="Keep"
        onYes={() => onRemove?.()}
      />
      <Confirm
        open={mode === "block"}
        onClose={() => setMode(null)}
        title={`Block @${user?.handle}?`}
        body="You stop being friends and neither of you sees the other anywhere."
        yes="Block"
        onYes={async () => {
          if (await act(() => social.block(user!.handle))) {
            note(`@${user!.handle} is blocked.`);
            onBlocked?.();
          }
        }}
      />
    </span>
  );
}

/** A wax-sealed envelope: something from further ahead than you've read. */
export function Sealed<T>({ kind, id, chapter, from, onOpen, compact, what }: { what?: string; kind: SealKind; id: string; chapter: number | null | undefined; from?: UserCard; onOpen: (full: T) => void; compact?: boolean }) {
  const [ask, setAsk] = useState(false);
  const act = useAct();
  return (
    <div className={cx("relative overflow-hidden rounded-xl border border-maroon-3/30 bg-[radial-gradient(120%_100%_at_0%_0%,rgba(90,16,30,0.4),rgba(14,5,8,0.9)_70%)] text-left", compact ? "px-3 py-2.5" : "px-4 py-4")} onClick={(e) => e.stopPropagation()}>
      {!compact && (
        <div aria-hidden className="mb-3 space-y-2 blur-[5px]">
          <div className="h-2.5 w-4/5 rounded bg-ivory/15" />
          <div className="h-2.5 w-3/5 rounded bg-ivory/10" />
        </div>
      )}
      <div className="flex items-center gap-3">
        <motion.span initial={{ scale: 0.4, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={spring} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ivory" style={{ background: "radial-gradient(circle at 35% 30%, #c4485a, #8e1f2f 60%, #4f0d17)" }}>
          <Lock size={13} />
        </motion.span>
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[15px] leading-snug text-ivory">{what ? `${what} · chapter` : "From chapter"} {chapter ?? "?"} · opens when you get there</p>
          <span className="readout text-[9.5px]">{from?.handle ? `SEALED BY @${from.handle.toUpperCase()}` : "SEALED"}</span>
        </div>
        <button type="button" onClick={() => setAsk(true)} className="readout shrink-0 text-maroon-3 hover:underline">
          OPEN ANYWAY
        </button>
      </div>
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        title="Break the seal?"
        body={`This talks about chapter ${chapter ?? "?"}, which you haven't reached. It may spoil the story.`}
        yes="Open anyway"
        onYes={async () => {
          const full = await act(() => social.unseal<T>(kind, id));
          if (full) onOpen({ ...full, sealed: false });
        }}
      />
    </div>
  );
}

/** A quoted line from a book (never more than 25 words), with the way to that page. */
export function QuoteCard({ line, books }: { line: LineRef; books: BookSummary[] }) {
  const nav = useNavigate();
  const mine = books.find((b) => b.id === line.book_id) ?? books.find((b) => workIdFor(b) === line.work_id);
  return (
    <figure onClick={mine ? () => nav(`/read/${mine.id}?at=${line.position}`) : undefined} className={cx("rounded-xl border border-line-2 bg-leaf px-4 py-3 text-left", mine && "cursor-pointer hover:border-maroon-3/50")}>
      <blockquote className="font-serif text-[17px] leading-snug text-ivory italic">“{quote25(line.text)}”</blockquote>
      {line.note && <p className="mt-2 text-[13px] text-ivory-2">{line.note}</p>}
      <figcaption className="readout mt-2 flex items-center justify-between gap-4 text-[9.5px]">
        <span>{mine ? mine.title.toUpperCase() : "FROM A BOOK"} · CH {line.chapter}</span>
        {mine && (
          <button type="button" onClick={() => nav(`/read/${mine.id}?at=${line.position}`)} className="text-maroon-3 hover:underline">
            OPEN AT THIS LINE
          </button>
        )}
      </figcaption>
    </figure>
  );
}

const LANGS = ["en-IN", "hi-IN", "ta-IN", "te-IN", "kn-IN", "ml-IN", "bn-IN", "mr-IN", "gu-IN", "pa-IN", "od-IN"];

/** Play a protected clip (needs our identity header, so it's fetched first). */
function PlayClip({ url, label }: { url: string; label: string }) {
  const [on, setOn] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const act = useAct();
  useEffect(
    () => () => {
      audio.current?.pause();
      if (audio.current) URL.revokeObjectURL(audio.current.src);
    },
    [url],
  );
  const toggle = () =>
    act(async () => {
      if (on) return audio.current?.pause();
      if (!audio.current) {
        audio.current = new Audio(await fileUrl(url));
        audio.current.onpause = () => setOn(false);
        audio.current.onplay = () => setOn(true);
      }
      await audio.current.play();
    });
  return (
    <button type="button" onClick={(e) => (e.stopPropagation(), void toggle())} aria-label={on ? `Pause ${label}` : `Play ${label}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-maroon text-ivory">
      {on ? <Pause size={13} /> : <Play size={13} />}
    </button>
  );
}

/** A voice note: play, transcript, and (in chats) a translation into your reading language. */
export function VoiceBubble({ url, transcript, messageId, translated }: { url: string; transcript?: string | null; messageId?: string; translated?: { language: string; text: string; audio_url?: string | null } | null }) {
  const [tr, setTr] = useState(translated ?? null);
  const [busy, setBusy] = useState(false);
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem("bb:social-lang") : null;
  const [lang, setLang] = useState(saved ?? "");
  const [reading, setReading] = useState("en-IN");
  const act = useAct();
  useEffect(() => {
    readingLanguage().then(setReading).catch(() => {});
  }, []);
  const target = lang || reading;
  return (
    <div className="min-w-52 space-y-2 text-left">
      <div className="flex items-center gap-3">
        <PlayClip url={url} label="voice note" />
        <span aria-hidden className="flex h-6 flex-1 items-center gap-[2px]">
          {Array.from({ length: 28 }, (_, i) => (
            <span key={i} className="w-[2px] rounded-full bg-ivory/40" style={{ height: `${25 + 75 * Math.abs(Math.sin(i * 1.7 + url.length))}%` }} />
          ))}
        </span>
      </div>
      {transcript && <p className="font-serif text-[15px] leading-snug text-ivory-2">{transcript}</p>}
      {tr && (
        <div className="flex items-start gap-2 border-t border-line pt-2">
          {tr.audio_url && <PlayClip url={tr.audio_url} label="translation" />}
          <p className="font-serif text-[15px] leading-snug text-ivory" lang={tr.language.slice(0, 2)}>
            {tr.text}
          </p>
        </div>
      )}
      {messageId && (
        <div className="readout flex items-center gap-2 text-[9.5px]">
          <button
            type="button"
            disabled={busy}
            className="inline-flex items-center gap-1 text-maroon-3 hover:underline disabled:opacity-50"
            onClick={async () => {
              setBusy(true);
              const r = await act(() => social.translate(messageId, target));
              if (r) setTr(r);
              setBusy(false);
            }}
          >
            <Languages size={11} /> {busy ? "TRANSLATING…" : "TRANSLATE"}
          </button>
          <select
            aria-label="Translate to"
            value={target}
            onChange={(e) => {
              setLang(e.target.value);
              localStorage.setItem("bb:social-lang", e.target.value);
            }}
            className="rounded bg-room-3 px-1 text-ivory-2"
          >
            {LANGS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

const MAX_NOTE = 119; // the server takes up to two minutes

/** Hold to record, release to hand over a WAV. Enter or space toggles for keyboard users. */
export function HoldToRecord({ onVoice, disabled, max = MAX_NOTE }: { onVoice: (wav: Blob) => void; disabled?: boolean; max?: number }) {
  const held = useRef(false);
  const t0 = useRef(0);
  const note = useNote();
  const rec = useRecorder(async (blob) => {
    if (Date.now() - t0.current < 700) return note("Hold the mic while you speak.");
    try {
      onVoice((await toWavPieces(blob, max + 1))[0]);
    } catch {
      note("That recording couldn't be read. Try again.", "wax");
    }
  }, max);
  const stopRef = useRef(rec.stop);
  stopRef.current = rec.stop;
  const down = async () => {
    if (disabled || held.current) return;
    held.current = true;
    t0.current = Date.now();
    addEventListener("pointerup", up, { once: true });
    addEventListener("pointercancel", up, { once: true });
    await rec.start();
    if (!held.current) stopRef.current(); // let go while the mic was still opening
  };
  const up = () => {
    held.current = false;
    stopRef.current();
  };
  useEffect(() => {
    if (rec.error) note(rec.error, "wax");
  }, [rec.error, note]);
  return (
    <span className="inline-flex items-center gap-2">
      {rec.recording && <span className="readout text-maroon-3">REC {Math.floor(rec.seconds)}s</span>}
      <motion.button
        type="button"
        disabled={disabled}
        aria-label="Hold to record a voice note"
        aria-pressed={rec.recording}
        animate={rec.recording ? { scale: [1.1, 1.25, 1.1] } : { scale: 1 }}
        transition={rec.recording ? { duration: 1, repeat: Infinity } : spring}
        onPointerDown={(e) => (e.preventDefault(), e.stopPropagation(), void down())}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.key !== "Enter" && e.key !== " ") || e.repeat) return;
          e.preventDefault();
          if (held.current) up();
          else void down();
        }}
        className={cx("grid h-10 w-10 shrink-0 touch-none place-items-center rounded-full border select-none disabled:opacity-40", rec.recording ? "border-maroon-3 bg-maroon text-ivory" : "border-line-2 text-ivory-2 hover:text-ivory")}
      >
        <Mic size={16} />
      </motion.button>
    </span>
  );
}

export const REACTIONS: readonly (readonly [ReactionKind, string, string])[] = [
  ["heart", "\u2764\uFE0F", "Heart"],
  ["laugh", "\u{1F602}", "Laugh"],
  ["wow", "\u{1F62E}", "Wow"],
  ["sad", "\u{1F622}", "Sad"],
  ["fire", "\u{1F525}", "Fire"],
  ["clap", "\u{1F44F}", "Clap"],
];
const face = (k: ReactionKind) => REACTIONS.find(([r]) => r === k)![1];

/** Shown at once, then whatever the server says; put back if it refuses. */
export function useReact(send: (reaction: ReactionKind | null) => Promise<{ reactions: Reaction[] }>, current: Reaction[] | undefined, set: (r: Reaction[]) => void) {
  const act = useAct();
  return (kind: ReactionKind) => {
    const before = current ?? [];
    const had = before.find((r) => r.mine)?.reaction;
    const next = had === kind ? null : kind;
    const without = before.map((r) => (r.mine ? { ...r, mine: false, count: r.count - 1, names: r.names.filter((n) => n !== "You") } : r));
    if (next && !without.some((r) => r.reaction === next)) without.push({ reaction: next, count: 0, mine: false, names: [] });
    set(without.map((r) => (r.reaction === next ? { ...r, mine: true, count: r.count + 1, names: [...r.names, "You"] } : r)).filter((r) => r.count > 0));
    void act(async () => {
      try {
        set((await send(next)).reactions);
      } catch (e) {
        set(before);
        throw e;
      }
    });
  };
}

/** Press and hold, for touch. */
export function useHold(onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse") timer.current = setTimeout(onHold, 450);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => (e.nativeEvent as PointerEvent).pointerType === "touch" && e.preventDefault(),
  };
}

export function ReactButton({ open, setOpen, mine, onPick, right }: { open: boolean; setOpen: (o: boolean) => void; mine?: ReactionKind; onPick: (k: ReactionKind) => void; right?: boolean }) {
  return (
    <span
      className="relative inline-block"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))}
    >
      <button type="button" aria-label="React" aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-full p-1 text-ivory-3 hover:text-ivory">
        <SmilePlus size={13} />
      </button>
      {open && (
        <span role="group" aria-label="Reactions" className={cx("absolute bottom-7 z-30 flex gap-0.5 rounded-full border border-line-2 bg-room-3 p-1 shadow-[0_20px_40px_-15px_rgba(0,0,0,1)]", right ? "right-0" : "left-0")}>
          {REACTIONS.map(([k, glyph, label], i) => (
            <button
              key={k}
              type="button"
              autoFocus={i === 0}
              aria-label={label}
              aria-pressed={mine === k}
              onClick={() => (onPick(k), setOpen(false))}
              className={cx("grid h-9 w-9 place-items-center rounded-full text-lg hover:bg-white/10", mine === k && "bg-maroon/60")}
            >
              {glyph}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

export function ReactionPills({ reactions, onPick }: { reactions?: Reaction[]; onPick: (k: ReactionKind) => void }) {
  if (!reactions?.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {reactions.map((r) => (
        <button
          key={r.reaction}
          type="button"
          onClick={() => onPick(r.reaction)}
          aria-pressed={r.mine}
          aria-label={`${REACTIONS.find(([k]) => k === r.reaction)![2]} from ${r.names.join(", ")}`}
          title={r.names.join(", ")}
          className={cx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] leading-none text-ivory-2", r.mine ? "border-maroon-3/60 bg-maroon/30" : "border-line-2")}
        >
          {face(r.reaction)}
          <span className="max-w-24 truncate">{r.count > 2 ? r.count : r.names.join(", ")}</span>
        </button>
      ))}
    </span>
  );
}
