import { AnimatePresence, motion } from "motion/react";
import { BookOpen, ChevronDown, MessageCircle, MessagesSquare, Phone, User, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { forYouApi, loadError, nameOf, type Reel } from "@/lib/api-foryou";
import { ErrorLine, Ink, cx, spring } from "@/ui/kit";
import { playClip, stopClip } from "./audio";
import { FavouriteButton } from "./FavouriteButton";
import { Sealed } from "./Sealed";

const LABEL: Record<Reel["kind"], string> = { line: "A LINE", quote: "A QUOTE", character_post: "FROM THE BOOK'S PEOPLE", theory: "A THEORY", friend_line: "A FRIEND KEPT THIS" };

/** Full-screen, one card at a time: swipe, scroll or arrow keys. */
export function Reels({ onClose }: { onClose: () => void }) {
  const [reels, setReels] = useState<Reel[]>([]);
  const [next, setNext] = useState<number | string | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [audioNote, setAudioNote] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const fetching = useRef(false);

  const load = useCallback((cursor: number | string | null) => {
    if (fetching.current) return;
    fetching.current = true;
    setLoading(true);
    setErr("");
    forYouApi
      .reels(cursor)
      .then((r) => {
        setReels((old) => [...old, ...(r.reels ?? []).filter((x) => !old.some((o) => o.id === x.id))]);
        setNext(r.next ?? null);
      })
      .catch((e) => setErr(loadError(e, "The reels didn't load.")))
      .finally(() => {
        fetching.current = false;
        setLoading(false);
      });
  }, []);
  useEffect(() => load(null), [load]);
  useEffect(() => {
    if (next && !err && active >= reels.length - 3) load(next);
  }, [active, reels.length, next, err, load]);

  // which card is centred
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.i))), { root, threshold: 0.6 });
    root.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [reels.length]);

  // its voice, only once the reader has touched the page (browsers insist, and so do we)
  const reel = reels[active];
  const clip = reel?.sealed ? null : reel?.audio || reel?.audio_url || null;
  const play = useCallback(() => {
    if (!clip) return;
    setAudioNote("");
    setPlaying(true);
    playClip(clip, () => setPlaying(false)).catch((e) => {
      setPlaying(false);
      setAudioNote(e instanceof DOMException ? "Tap the speaker to hear it." : loadError(e, "Couldn't play this one."));
    });
  }, [clip]);
  useEffect(() => {
    setPlaying(false);
    setAudioNote("");
    if (!muted && navigator.userActivation?.hasBeenActive !== false) play();
    return stopClip;
  }, [reel?.id, muted, play]);

  const go = useCallback((d: number) => {
    const el = scroller.current;
    el?.scrollBy({ top: d * el.clientHeight, behavior: "smooth" });
  }, []);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    scroller.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowDown" || e.key === "PageDown") (e.preventDefault(), go(1));
      else if (e.key === "ArrowUp" || e.key === "PageUp") (e.preventDefault(), go(-1));
    };
    addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      removeEventListener("keydown", key);
    };
  }, [go, onClose]);

  return createPortal(
    <motion.div role="dialog" aria-label="Reels" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[35] bg-room">
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-5 py-4">
        <span className="readout">
          REELS{reels.length ? ` · ${String(active + 1).padStart(2, "0")}/${String(reels.length).padStart(2, "0")}` : ""}
        </span>
        <span className="flex gap-1">
          <button onClick={() => setMuted((m) => !m)} aria-label={muted ? "Sound on" : "Sound off"} className="rounded-full p-2 text-ivory-3 hover:bg-white/5 hover:text-ivory">
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button onClick={onClose} aria-label="Close reels" className="rounded-full p-2 text-ivory-3 hover:bg-white/5 hover:text-ivory">
            <X size={18} />
          </button>
        </span>
      </div>
      <div ref={scroller} tabIndex={-1} className="h-full snap-y snap-mandatory overflow-y-auto overscroll-contain outline-none [scrollbar-width:none]">
        {reels.map((r, i) => (
          <section key={r.id} data-i={i} className="flex h-full snap-start snap-always items-center justify-center px-5 py-16">
            <motion.article
              animate={{ opacity: i === active ? 1 : 0.25, scale: i === active ? 1 : 0.94 }}
              transition={spring}
              className="relative flex h-full w-full max-w-md flex-col overflow-hidden rounded-3xl border border-line-2 bg-[radial-gradient(120%_80%_at_15%_0%,rgba(110,18,34,0.55),rgba(14,5,8,0.95)_62%)] p-7"
            >
              <div className="readout flex justify-between gap-3 text-[9px]">
                <span className="text-maroon-3">{LABEL[r.kind] ?? "FOR YOU"}</span>
                <span className="truncate uppercase">
                  {r.work?.title} · CH {r.chapter}
                </span>
              </div>
              {r.sealed ? (
                <div className="flex flex-1 items-center">
                  <Sealed chapter={r.chapter} about={r.work?.title} />
                </div>
              ) : (
                <>
                  <div className="scroll-thin my-6 flex min-h-0 flex-1 overflow-y-auto">
                    <p className={cx("my-auto font-serif leading-snug text-ivory", (r.text?.length ?? 0) > 220 ? "text-2xl" : "text-[2.1rem]", (r.kind === "line" || r.kind === "quote" || r.kind === "friend_line") && "italic")}>
                      {r.kind === "line" || r.kind === "quote" || r.kind === "friend_line" ? `“${r.text?.replace(/_/g, "")}”` : r.text}
                    </p>
                  </div>
                  <div className="font-serif text-lg text-ivory-2">— {r.by?.character ?? (r.by ? nameOf(r.by) : (r.work?.author ?? r.work?.title))}</div>
                  {i === active && clip && (
                    <button onClick={() => (playing ? (stopClip(), setPlaying(false)) : play())} className="readout mt-3 inline-flex items-center gap-2 self-start text-maroon-3">
                      <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden>
                        {[0, 1, 2, 3].map((b) => (
                          <motion.span key={b} className="w-[2px] rounded-full bg-maroon-3" animate={{ height: playing ? [3, 12, 5, 9, 3] : 3 }} transition={playing ? { duration: 0.9, repeat: Infinity, delay: b * 0.12 } : {}} />
                        ))}
                      </span>
                      {playing ? "SPEAKING · TAP TO STOP" : "HEAR IT"}
                    </button>
                  )}
                  {i === active && audioNote && <p className="mt-2 text-xs text-ivory-3">{audioNote}</p>}
                  <Actions r={r} />
                </>
              )}
            </motion.article>
          </section>
        ))}
        {/* keyed per batch: otherwise scroll-snap stays pinned to the tail when cards arrive above it */}
        {(loading || err || !next) && (
          <section key={`tail-${reels.length}`} className="flex h-full snap-start items-center justify-center px-8 text-center">
            {loading ? (
              <Ink label="finding more…" />
            ) : err ? (
              <ErrorLine onRetry={() => load(reels.length ? next : null)}>{err}</ErrorLine>
            ) : (
              <p className="max-w-sm font-serif text-xl text-ivory-3 italic">{reels.length ? "That is everything for now. Read a little further and more arrives." : "Read a few pages and reels from your books gather here."}</p>
            )}
          </section>
        )}
      </div>
      <AnimatePresence>
        {active === 0 && reels.length > 1 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, y: [0, 5, 0] }} exit={{ opacity: 0 }} transition={{ y: { duration: 1.6, repeat: Infinity } }} className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center text-ivory-3">
            <ChevronDown size={18} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>,
    document.body,
  );
}

function Act({ to, icon, label }: { to: string; icon: ReactNode; label: string }) {
  return (
    <Link to={to} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
      {icon} {label}
    </Link>
  );
}

function Actions({ r }: { r: Reel }) {
  const who = r.by?.character;
  const isLine = r.kind === "line" || r.kind === "quote" || r.kind === "friend_line";
  const ref = r.post_id ?? r.line_id ?? (isLine && r.book_id && r.position != null ? `${r.book_id}:${r.position}` : r.id);
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-3">
      <FavouriteButton kind={isLine ? "line" : "post"} refId={ref} bookId={r.book_id ?? undefined} workId={r.work?.work_id} chapter={r.chapter} text={r.text} title={r.work?.title} size={22} />
      {who && r.book_id && <Act to={`/read/${r.book_id}?talk=${encodeURIComponent(who)}`} icon={<MessageCircle size={13} />} label="REPLY" />}
      {who && r.book_id && <Act to={`/read/${r.book_id}?call=${encodeURIComponent(who)}`} icon={<Phone size={13} />} label="CALL" />}
      {!who && r.by?.handle && <Act to={`/u/${r.by.handle}`} icon={<User size={13} />} label="THEIR PAGE" />}
      {r.post_id && <Act to={`/post/${r.post_id}`} icon={<MessagesSquare size={13} />} label="DISCUSS" />}
      {r.book_id && <Act to={`/read/${r.book_id}${r.position != null ? `?at=${r.position}` : ""}`} icon={<BookOpen size={13} />} label="OPEN IN BOOK" />}
    </div>
  );
}
