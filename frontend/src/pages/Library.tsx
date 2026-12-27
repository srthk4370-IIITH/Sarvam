import { AnimatePresence, animate, motion, useMotionValue, useMotionValueEvent, useTransform, type MotionValue } from "motion/react";
import { CategoryChip, type Genre } from "@/ui/Category";
import { BooksForYou } from "@/catalogue/BooksForYou";
import { ArrowRight, ChevronLeft, ChevronRight, Square, Upload, Volume2 } from "lucide-react";
import { useOpening } from "@/ui/Opening";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { errorText, uploadWithProgress, type BookSummary } from "@/lib/api";
import { youApi, type ClassicBook } from "@/lib/api-you";
import { local } from "@/lib/local";
import { useShell } from "@/shell/Shell";
import { Cover } from "@/ui/Cover";
import { Scramble, Ticks } from "@/ui/fx";
import { AddBookSheet } from "@/features/reading";
import { LibraryBrain } from "./LibraryBrain";
import { Panel } from "@/ui/kit";
import { ErrorLine, Ink, cx, softSpring, spring } from "@/ui/kit";

type Item = { id: string; title: string; author: string | null; total: number; classic?: ClassicBook; genre?: Genre };
type LastRoom = { scene?: { place?: string; time?: string }; present?: string[]; chapter?: string };

const STEP = 1; // index units per book

/**
 * The library (PRD 6.3) as a turntable: your books stand in a slow arc, the one facing you comes
 * forward and tells you where you were in it. Drag, scroll or use the arrows to turn. Classics
 * wait on a second arc. Drop a file anywhere to add a book.
 */
export function Library() {
  const nav = useNavigate();
  const { books, refresh } = useShell();
  const [classics, setClassics] = useState<ClassicBook[]>([]);
  const [uploading, setUploading] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [dropping, setDropping] = useState(false);
  const [adding, setAdding] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    youApi.classics().then(setClassics).catch(() => {});
  }, []);

  async function upload(f: File) {
    setErr("");
    setUploading(0);
    try {
      const b: BookSummary = await uploadWithProgress(f, "en-IN", setUploading);
      refresh();
      nav(`/read/${b.id}`);
    } catch (e) {
      setErr(errorText(e, "Couldn't read that file."));
    } finally {
      setUploading(null);
    }
  }

  // most recently read first
  const mine: Item[] = (books ?? [])
    .map((b) => ({ id: b.id, title: b.title, author: b.author, total: b.total_positions, genre: b.genre }))
    .sort((a, b) => (local.spot(b.id)?.at ?? 0) - (local.spot(a.id)?.at ?? 0));
  const extra: Item[] = classics.filter((c) => !mine.some((b) => b.id === c.book_id)).map((c) => ({ id: c.book_id, title: c.title, author: c.author, total: c.total_positions, classic: c }));

  return (
    <div
      className="relative mx-auto w-full overflow-x-clip pb-24"
      onDragOver={(e) => {
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void upload(f);
      }}
    >
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={softSpring} className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6 px-6 pt-8 sm:px-10">
        <div>
          <div className="readout">
            <Scramble text={`THE SHELF · ${mine.length} BOOKS · ${extra.length} CLASSICS`} />
          </div>
          <h1 className="chrome chrome-sweep mt-3 font-serif text-6xl leading-none tracking-tight" data-text="Your library">
            Your library
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <input ref={file} type="file" accept=".epub,.pdf,.txt" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} onClick={() => setAdding(true)} disabled={uploading != null} className="inline-flex items-center gap-2 rounded-full border border-line-2 bg-room-2/70 px-4 py-2 text-sm text-ivory-2 hover:text-ivory disabled:opacity-60">
            <Upload size={14} /> Add a book
          </motion.button>
        </div>
      </motion.div>

      {uploading != null && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto mt-6 flex max-w-6xl items-center gap-4 px-10">
          <Ticks value={uploading} count={40} />
          <span className="readout">{uploading < 1 ? `SENDING · ${Math.round(uploading * 100)}%` : "READING THE BOOK…"}</span>
        </motion.div>
      )}
      {err && (
        <div className="mx-auto mt-6 max-w-lg">
          <ErrorLine>{err}</ErrorLine>
        </div>
      )}

      {books === null ? (
        <div className="grid h-[50vh] place-items-center">
          <Ink label="taking the books down…" />
        </div>
      ) : mine.length ? (
        <Turntable items={mine} onOpen={(id) => nav(`/read/${id}`)} label="YOURS" />
      ) : (
        <p className="mx-auto mt-20 max-w-xl text-center font-serif text-2xl text-ivory-3 italic">The shelf is empty. Drop a book here, or take a classic below.</p>
      )}

      {books && <LibraryBrain books={books} />}

      {extra.length > 0 && (
        <section className="mt-10">
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="mx-auto max-w-6xl px-6 sm:px-10">
            <div className="readout text-maroon-3">Classics · Ready to read</div>
            <h2 className="mt-2 font-serif text-4xl text-ivory">Waiting for you</h2>
          </motion.div>
          <div className="scroll-thin mt-8 flex gap-6 overflow-x-auto px-6 pb-6 sm:px-10" style={{ perspective: 1200 }}>
            {extra.map((c, i) => (
              <motion.button
                key={c.id}
                initial={{ opacity: 0, rotateY: -40, x: 60 }}
                whileInView={{ opacity: 1, rotateY: 0, x: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ ...spring, delay: i * 0.06 }}
                whileHover={{ y: -10, rotateY: 8 }}
                onClick={() => nav(`/read/${c.id}`)}
                className="group w-44 shrink-0 text-left"
              >
                <Cover title={c.title} author={c.author} className="aspect-[2/3] w-full shadow-[0_30px_60px_-25px_rgba(0,0,0,1)]" />
                <div className="readout mt-3 flex justify-between text-[9.5px]">
                  <span>{(c.classic?.genre ?? "classic").toUpperCase()}</span>
                  {c.classic?.warm && <span className="text-maroon-3">Brain ready</span>}
                </div>
                {c.classic?.blurb && <p className="mt-1 line-clamp-2 text-xs text-ivory-3 group-hover:text-ivory-2">{c.classic.blurb}</p>}
              </motion.button>
            ))}
          </div>
        </section>
      )}

      <Panel open={adding} onClose={() => setAdding(false)} kicker="add a book · file, scan or a classic" title="Bring a book in" width="min(480px, 100vw)">
        <AddBookSheet
          onOpen={(bid) => {
            setAdding(false);
            refresh();
            nav(`/read/${bid}`);
          }}
        />
      </Panel>
      <AnimatePresence>
        {dropping && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none fixed inset-4 z-50 grid place-items-center rounded-3xl border-2 border-dashed border-maroon-3/70 bg-room/80 backdrop-blur">
            <div className="text-center">
              <Upload className="mx-auto text-maroon-3" />
              <div className="mt-3 font-serif text-3xl text-ivory">Let go to add it to the shelf</div>
              <div className="readout mt-1">Epub · Pdf · Txt</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mx-auto max-w-6xl px-6 pb-24 sm:px-10">
        <BooksForYou />
      </div>
    </div>
  );
}

function Turntable({ items, onOpen, label }: { items: Item[]; onOpen: (id: string) => void; label: string }) {
  const pos = useMotionValue(0);
  const [focus, setFocus] = useState(0);
  useMotionValueEvent(pos, "change", (v) => setFocus(Math.max(0, Math.min(items.length - 1, Math.round(v)))));
  const go = (i: number) => animate(pos, Math.max(0, Math.min(items.length - 1, i)), { type: "spring", stiffness: 140, damping: 22 });
  const wheel = useRef(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(focus + 1);
      else if (e.key === "ArrowLeft") go(focus - 1);
      else if (e.key === "Enter") onOpen(items[focus].id);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });
  const item = items[focus];
  const { opening, playOpening, stopOpening } = useOpening();
  // turning to another book stops the one being previewed
  useEffect(() => stopOpening(), [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const spot = item ? local.spot(item.id) : null;
  const room = item ? local.get<LastRoom | null>(`lastRoom:${item.id}`, null) : null;
  const progress = spot && item ? spot.position / Math.max(item.total, 1) : 0;

  return (
    <div className="relative mt-6">
      <motion.div
        className="relative mx-auto h-[420px] cursor-grab touch-pan-y select-none active:cursor-grabbing"
        style={{ perspective: 1400 }}
        onPan={(_, i) => pos.set(Math.max(-0.4, Math.min(items.length - 0.6, pos.get() - i.delta.x / 190)))}
        onPanEnd={(_, i) => go(Math.round(pos.get() - i.velocity.x / 900))}
        onWheel={(e) => {
          wheel.current += e.deltaY + e.deltaX;
          if (Math.abs(wheel.current) > 60) {
            go(focus + Math.sign(wheel.current));
            wheel.current = 0;
          }
        }}
      >
        <div className="absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
          {items.map((b, i) => (
            <TurnBook key={b.id} b={b} i={i} pos={pos} focused={i === focus} onClick={() => (i === focus ? onOpen(b.id) : go(i))} />
          ))}
        </div>
        {/* the plinth light */}
        <div aria-hidden className="pointer-events-none absolute bottom-6 left-1/2 h-24 w-[520px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(var(--glow),0.22),transparent)]" />
      </motion.div>

      <div className="mx-auto flex max-w-3xl items-start gap-6 px-6">
        <button onClick={() => go(focus - 1)} disabled={focus === 0} className="mt-2 rounded-full border border-line-2 p-2 text-ivory-3 hover:text-ivory disabled:opacity-20" aria-label="Previous book">
          <ChevronLeft size={16} />
        </button>
        <AnimatePresence mode="wait">
          {item && (
            <motion.div key={item.id} initial={{ opacity: 0, y: 10, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -6, filter: "blur(6px)" }} transition={{ duration: 0.3 }} className="flex-1 text-center">
              <div className="readout">
                {label} · {String(focus + 1).padStart(2, "0")}/{String(items.length).padStart(2, "0")}
              </div>
              <div className="mt-2 font-serif text-4xl leading-tight text-ivory">{item.title}</div>
              {item.author && <div className="font-serif text-lg text-ivory-3 italic">{item.author}</div>}
              <CategoryChip genre={item.genre} className="mt-2" />
              {spot ? (
                <p className="mx-auto mt-4 max-w-lg font-serif text-lg leading-snug text-ivory-2">
                  {Math.round(progress * 100)}% in.{" "}
                  {room?.scene?.place && (
                    <>
                      You left it in <span className="text-ivory">{room.scene.place}</span>
                      {room.present?.length ? (
                        <>
                          {" "}with <span className="text-ivory">{room.present.slice(0, 2).join(" and ")}</span>
                        </>
                      ) : null}
                      .
                    </>
                  )}
                </p>
              ) : (
                <p className="mt-4 font-serif text-lg text-ivory-3 italic">Unopened. Its people are waiting to meet you.</p>
              )}
              {spot && (
                <div className="mx-auto mt-4 h-px w-64 overflow-hidden bg-white/[0.07]">
                  <motion.div className="h-full bg-maroon-3" initial={{ width: 0 }} animate={{ width: `${progress * 100}%` }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
                </div>
              )}
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} onClick={() => onOpen(item.id)} className="inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-sm text-ivory shadow-[0_10px_40px_-10px_rgba(var(--glow),0.8)] hover:bg-maroon-2">
                  {spot ? "Step back in" : "Open it"} <ArrowRight size={14} />
                </motion.button>
                {!spot && (
                  <motion.button whileTap={{ scale: 0.96 }} onClick={() => void playOpening(item.id)} className="inline-flex items-center gap-2 rounded-full border border-line-2 px-4 py-2.5 text-sm text-ivory-2 hover:border-maroon-3/50 hover:text-ivory" aria-label="Hear how this book begins">
                    {opening?.id === item.id ? <Square size={12} /> : <Volume2 size={14} />}
                    {opening?.id === item.id ? (opening.phase === "loading" ? "Finding the voice…" : "Stop") : "Hear how it begins"}
                  </motion.button>
                )}
              </div>
              <AnimatePresence>
                {opening?.id === item.id && opening.line && (
                  <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mx-auto mt-4 max-w-md font-serif text-[17px] leading-snug text-ivory-2 italic">
                    “{opening.line}”
                  </motion.p>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
        <button onClick={() => go(focus + 1)} disabled={focus === items.length - 1} className="mt-2 rounded-full border border-line-2 p-2 text-ivory-3 hover:text-ivory disabled:opacity-20" aria-label="Next book">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

/** One book on the turntable: placed on an arc by its distance from the front. */
function TurnBook({ b, i, pos, focused, onClick }: { b: Item; i: number; pos: MotionValue<number>; focused: boolean; onClick: () => void }) {
  const d = useTransform(pos, (p) => (i - p) * STEP);
  const x = useTransform(d, (v) => Math.sign(v) * Math.min(Math.abs(v), 1) * 230 + Math.sign(v) * Math.max(Math.abs(v) - 1, 0) * 120);
  const z = useTransform(d, (v) => -Math.min(Math.abs(v), 4) * 170);
  const ry = useTransform(d, (v) => -Math.max(-1, Math.min(1, v)) * 48);
  const o = useTransform(d, (v) => Math.max(0, 1 - Math.max(Math.abs(v) - 3, 0)));
  const bright = useTransform(d, (v) => `brightness(${1 - Math.min(Math.abs(v), 3) * 0.22})`);
  const spot = local.spot(b.id);
  return (
    <motion.button
      onClick={onClick}
      className="absolute top-6 left-1/2 -ml-[115px] w-[230px]"
      style={{ x, z, rotateY: ry, opacity: o, filter: bright, zIndex: focused ? 10 : 1 }}
      whileHover={focused ? { y: -8 } : undefined}
      aria-label={b.title}
    >
      <Cover bookId={b.id} title={b.title} author={b.author} className={cx("aspect-[2/3] w-full", focused ? "shadow-[0_50px_90px_-30px_rgba(0,0,0,1),0_0_60px_-20px_rgba(var(--glow),0.5)]" : "shadow-[0_30px_60px_-30px_rgba(0,0,0,1)]")} />
      {spot && <span className="absolute top-3 right-3 h-2 w-2 rounded-full bg-maroon-3 shadow-[0_0_10px_rgba(var(--glow),0.9)]" />}
      {/* reflection on the floor */}
      <div aria-hidden className="pointer-events-none mt-1 h-16 overflow-hidden opacity-25 [mask-image:linear-gradient(to_bottom,black,transparent)]">
        <div className="-scale-y-100">
          <Cover title={b.title} author={b.author} className="aspect-[2/3] w-full" />
        </div>
      </div>
    </motion.button>
  );
}
