import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { ChevronDown, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { forYouApi, loadError, type Reel } from "@/lib/api-foryou";
import { ErrorLine, Ink, cx, spring } from "@/ui/kit";
import { playClip, stopClip, toggleClip } from "./audio";
import { ReelCard, cardTone } from "./ReelCards";

const SOUND = "bb:reels-sound";
const SEEN = "bb:reels-seen";
const DOTS = 9;

const seenIds = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SEEN) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const markSeen = (id: string) => {
  const s = seenIds().filter((x) => x !== id);
  localStorage.setItem(SEEN, JSON.stringify([...s, id].slice(-400)));
};
const shuffle = <T,>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
/** A fresh order every time: unseen first, shuffled, then the rest; never three of one kind in a row. */
function freshOrder(batch: Reel[]): Reel[] {
  const seen = new Set(seenIds());
  const pool = [...shuffle(batch.filter((r) => !seen.has(r.id))), ...shuffle(batch.filter((r) => seen.has(r.id)))];
  const out: Reel[] = [];
  while (pool.length) {
    const k = (r: Reel) => (r.sealed ? "sealed" : r.kind);
    const run = out.length >= 2 && k(out[out.length - 1]) === k(out[out.length - 2]) ? k(out[out.length - 1]) : null;
    const i = Math.max(0, pool.findIndex((r) => k(r) !== run));
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

/** Full-screen, one card at a time: swipe, scroll or arrow keys; space plays and pauses. */
export function Reels({ onClose, focus }: { onClose: () => void; focus?: { book?: string | null; character?: string } }) {
  const [reels, setReels] = useState<Reel[]>([]);
  const [next, setNext] = useState<number | string | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(() => localStorage.getItem(SOUND) !== "on"); // quiet until asked
  const still = !!useReducedMotion();
  const [playing, setPlaying] = useState(false);
  const [audioNote, setAudioNote] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const fetching = useRef(false);
  const activeRef = useRef(0);
  activeRef.current = active;

  const load = useCallback((cursor: number | string | null) => {
    if (fetching.current) return;
    fetching.current = true;
    setLoading(true);
    setErr("");
    forYouApi
      .reels(cursor)
      .then((r) => {
        setReels((old) => {
          const batch = freshOrder((r.reels ?? []).filter((x) => !old.some((o) => o.id === x.id)));
          // opened from a story ring: that character's or book's reels come first
          const hit = (x: Reel) => (focus?.character ? x.by?.character === focus.character : focus?.book ? x.book_id === focus.book : false);
          if (old.length) return [...old, ...batch];
          const all = [...batch.filter(hit), ...batch.filter((x) => !hit(x))];
          const open = all.findIndex((x) => !x.sealed); // never lead with a locked reel
          if (open > 0) all.unshift(...all.splice(open, 1));
          return all;
        });
        setNext(r.next ?? null);
      })
      .catch((e) => setErr(loadError(e, "The reels didn't load.")))
      .finally(() => {
        fetching.current = false;
        setLoading(false);
      });
  }, []);
  useEffect(() => {
    load(null);
  }, [load]);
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
  useEffect(() => {
    if (reel) markSeen(reel.id);
  }, [reel]);
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([]);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clip = reel?.sealed ? null : reel?.audio || reel?.audio_url || null;
  const play = useCallback(() => {
    if (!clip) return;
    setAudioNote("");
    setPlaying(true);
    playClip(clip, () => setPlaying(false)).catch((e) => {
      setPlaying(false);
      setAudioNote(e instanceof DOMException ? "Tap “hear it” to play." : loadError(e, "Couldn't play this one."));
    });
  }, [clip]);
  useEffect(() => {
    setPlaying(false);
    setAudioNote("");
    if (!muted && navigator.userActivation?.hasBeenActive !== false) play();
    return stopClip;
  }, [reel?.id, muted, play]);

  const toggle = useCallback(() => {
    if (!clip) return;
    if (toggleClip()) setPlaying((p) => !p);
    else play();
  }, [clip, play]);
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;

  const go = useCallback(
    (d: number) => {
      const el = scroller.current;
      el?.scrollTo({ top: (activeRef.current + d) * el.clientHeight, behavior: still ? "auto" : "smooth" });
    },
    [still],
  );
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    scroller.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('[aria-modal="true"]')) return; // a question is being asked on top
      const on = e.target as HTMLElement;
      if (on.matches("input, textarea, select")) return void (e.key === "Escape" && on.blur());
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowDown" || e.key === "PageDown") (e.preventDefault(), go(1));
      else if (e.key === "ArrowUp" || e.key === "PageUp") (e.preventDefault(), go(-1));
      else if (e.key === " " && !on.matches("button, a")) (e.preventDefault(), toggleRef.current());
    };
    addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      removeEventListener("keydown", key);
    };
  }, [go, onClose]);

  const sound = () => {
    localStorage.setItem(SOUND, muted ? "on" : "off");
    if (!muted) setPlaying(false);
    setMuted(!muted);
  };
  const patch = useCallback((id: string, p: Partial<Reel>) => setReels((old) => old.map((r) => (r.id === id ? { ...r, ...p } : r))), []);
  const first = Math.max(0, Math.min(active - (DOTS >> 1), reels.length - DOTS));

  return createPortal(
    <MotionConfig reducedMotion="user">
    <motion.div role="dialog" aria-label="Reels" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[35] bg-room">
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-5 py-4">
        <span className="readout">
          REELS{reels.length ? ` · ${String(active + 1).padStart(2, "0")}/${String(reels.length).padStart(2, "0")}` : ""}
        </span>
        <span className="flex gap-1">
          <button onClick={sound} aria-pressed={!muted} aria-label={muted ? "Turn sound on" : "Turn sound off"} className={cx("readout inline-flex items-center gap-2 rounded-full border px-3 py-1.5", muted ? "border-line-2 text-ivory-3 hover:text-ivory" : "border-maroon-3/60 text-maroon-3")}>
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />} {muted ? "SOUND OFF" : "SOUND ON"}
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
              initial={{ opacity: 0, y: 40 }}
              animate={i === active ? { opacity: 1, y: 0, scale: 1, rotateX: 0 } : { opacity: 0.2, y: 0, scale: 0.9, rotateX: i < active ? -7 : 7 }}
              transition={spring}
              style={{ transformPerspective: 1200 }}
              aria-current={i === active}
              inert={i !== active}
              className={cx("relative aspect-[9/16] max-h-full w-auto max-w-full overflow-hidden rounded-[28px] border p-6 shadow-[0_40px_120px_-30px_rgba(0,0,0,1)] sm:p-7", cardTone(r))}
              onClick={(e) => {
                if (i !== active || (e.target as HTMLElement).closest("button, a, input, textarea, form")) return;
                const now = performance.now();
                const box = e.currentTarget.getBoundingClientRect();
                if (now - lastTap.current < 280) {
                  // double tap: a heart bursts where you tapped and the reel is kept
                  if (tapTimer.current) clearTimeout(tapTimer.current);
                  const h = { id: now, x: e.clientX - box.left, y: e.clientY - box.top };
                  setHearts((x) => [...x, h]);
                  setTimeout(() => setHearts((x) => x.filter((y) => y.id !== h.id)), 900);
                  const fav = e.currentTarget.querySelector<HTMLButtonElement>('button[aria-label="Add to favourites"]');
                  fav?.click();
                } else {
                  // single tap: pause or play, like a reel
                  tapTimer.current = setTimeout(() => toggleRef.current(), 280);
                }
                lastTap.current = now;
              }}
            >
              {/* a slow living light behind each reel */}
              <motion.div aria-hidden className="pointer-events-none absolute -top-1/4 -left-1/4 h-3/4 w-3/4 rounded-full bg-maroon/25 blur-3xl" animate={i === active && !still ? { x: ["0%", "40%", "10%", "0%"], y: ["0%", "30%", "60%", "0%"] } : {}} transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }} />
              <motion.div aria-hidden className="pointer-events-none absolute -right-1/4 -bottom-1/4 h-2/3 w-2/3 rounded-full bg-[rgba(226,100,120,0.12)] blur-3xl" animate={i === active && !still ? { x: ["0%", "-30%", "0%"], y: ["0%", "-40%", "0%"] } : {}} transition={{ duration: 11, repeat: Infinity, ease: "easeInOut" }} />
              {/* progress across the top, like a story */}
              {i === active && (
                <div aria-hidden className="absolute inset-x-5 top-3 h-[2px] overflow-hidden rounded-full bg-white/10">
                  <motion.div key={r.id} className="h-full bg-maroon-3" initial={{ width: "0%" }} animate={{ width: "100%" }} transition={{ duration: 12, ease: "linear" }} />
                </div>
              )}
              <AnimatePresence>
                {i === active &&
                  hearts.map((h) => (
                    <motion.span key={h.id} aria-hidden className="pointer-events-none absolute z-20 text-7xl text-maroon-3 drop-shadow-[0_0_20px_rgba(226,100,120,0.9)]" style={{ left: h.x - 36, top: h.y - 44 }} initial={{ scale: 0, opacity: 0, rotate: -15 }} animate={{ scale: [0, 1.3, 1], opacity: [0, 1, 1], rotate: [-15, 8, 0], y: [0, -10, -40] }} exit={{ opacity: 0, scale: 0.6 }} transition={{ duration: 0.8 }}>
                      ♥
                    </motion.span>
                  ))}
              </AnimatePresence>
              <ReelCard
                r={r}
                active={i === active}
                playing={i === active && playing}
                onPlay={i === active && clip ? toggle : undefined}
                audioNote={i === active ? audioNote : ""}
                onPatch={(p) => patch(r.id, p)}
              />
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
      {reels.length > 1 && (
        <div aria-hidden className="pointer-events-none absolute top-1/2 right-2 flex -translate-y-1/2 flex-col items-center gap-1.5">
          {reels.slice(first, first + DOTS).map((r, i) => (
            <motion.span key={r.id} layout={!still} className={cx("w-1.5 rounded-full", first + i === active ? "h-5 bg-maroon-3" : r.sealed ? "h-1.5 bg-maroon" : "h-1.5 bg-white/20")} />
          ))}
        </div>
      )}
      <AnimatePresence>
        {active === 0 && reels.length > 1 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, y: [0, 5, 0] }} exit={{ opacity: 0 }} transition={{ y: { duration: 1.6, repeat: Infinity } }} className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center text-ivory-3">
            <ChevronDown size={18} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
    </MotionConfig>,
    document.body,
  );
}
