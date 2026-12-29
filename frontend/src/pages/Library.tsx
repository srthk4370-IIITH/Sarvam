import { Loading } from "@/ui/Slow";
import { AnimatePresence, animate, motion, useMotionValue, useMotionValueEvent, useTransform, type MotionValue } from "motion/react";
import { CategoryChip, type Genre } from "@/ui/Category";
import { BooksForYou, FindABook } from "@/catalogue/BooksForYou";
import { FindByNeed } from "@/guide/Guide";
import { ArrowRight, ChevronLeft, ChevronRight, Search, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { errorText, type BookSummary } from "@/lib/api";
import { youApi, type ClassicBook } from "@/lib/api-you";
import { uploadToShelf } from "@/lib/api-catalogue";
import { local } from "@/lib/local";
import { swr } from "@/lib/cache";
import { warmBook } from "@/lib/warm";
import { useShell } from "@/shell/Shell";
import { t, useT } from "@/i18n";
import { Cover } from "@/ui/Cover";
import { bestRank } from "@/shelf/best";
import { HearIt } from "@/shelf/HearIt";
import { Rail } from "@/shelf/Rail";
import { Scramble, Ticks } from "@/ui/fx";
import { AddBookSheet } from "@/features/reading";
import { LibraryBrain } from "./LibraryBrain";
import { Panel } from "@/ui/kit";
import { ErrorLine, cx, softSpring, spring } from "@/ui/kit";

type Item = { id: string; title: string; author: string | null; total: number; classic?: ClassicBook; genre?: Genre };
type LastRoom = { scene?: { place?: string; time?: string }; present?: string[]; chapter?: string };

const STEP = 1; // index units per book

const WAITING: Record<string, string> = {
  fiction: "Its people are waiting to meet you.",
  children: "Its adventure is waiting for you.",
  poetry_plays: "Its lines are waiting to be heard.",
  life_history: "Its life story is waiting for you.",
  self_help: "Its advice is waiting to be tried.",
  academic: "Its lessons are waiting for you.",
  ideas: "Its ideas are waiting to be argued with.",
};
const waiting = (category?: string | null) => {
  const line = WAITING[category ?? ""];
  return line ? t(`library.waiting.${category}`, line) : t("library.waiting.other", "Its first page is waiting.");
};

/**
 * The library (PRD 6.3) as a turntable: your books stand in a slow arc, the one facing you comes
 * forward and tells you where you were in it. Drag, scroll or use the arrows to turn. Classics
 * wait on a second arc. Drop a file anywhere to add a book.
 */
export function Library() {
  useT(); // re-render when the screen language changes
  const nav = useNavigate();
  const { books, refresh } = useShell();
  const [classics, setClassics] = useState<ClassicBook[]>([]);
  const [uploading, setUploading] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [dropping, setDropping] = useState(false);
  const [adding, setAdding] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<"mine" | "room" | null>(null);
  const [already, setAlready] = useState<{ id: string; title: string } | null>(null);
  // phones: finding a new book folds away, so your shelf is the first thing under your thumb
  const [finding, setFinding] = useState(false);

  useEffect(() => {
    return swr("classics", youApi.classics, setClassics);
  }, []);

  async function upload(f: File) {
    setErr("");
    setAlready(null);
    setUploading(0);
    try {
      const b = await uploadToShelf(f, "en-IN", setUploading);
      refresh();
      if (b.already) setAlready(b);
      else nav(`/read/${b.id}`);
    } catch (e) {
      setErr(errorText(e, t("library.read_failed", "Couldn't read that file.")));
    } finally {
      setUploading(null);
    }
  }

  useEffect(() => {
    const on = (e: Event) => void upload((e as CustomEvent<File>).detail);
    addEventListener("bb:upload", on);
    return () => removeEventListener("bb:upload", on);
  });

  // your shelf: what you added or opened, most recently read first. The room's: everything, the best three first.
  const all = (books ?? []) as (BookSummary & { mine?: boolean })[];
  const own = all.filter((b) => b.mine || local.spot(b.id));
  const tab = picked ?? (own.length ? "mine" : "room");
  const shown: Item[] = (tab === "mine" ? own : all)
    .filter((b) => `${b.title} ${b.author ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .map((b) => ({ id: b.id, title: b.title, author: b.author, total: b.total_positions, genre: b.genre }))
    .sort((a, b) => (tab === "mine" ? (local.spot(b.id)?.at ?? 0) - (local.spot(a.id)?.at ?? 0) : bestRank(a.title) - bestRank(b.title)));
  const heading = tab === "mine" ? t("library.title", "Your library") : t("nav.library", "Library");
  const extra: Item[] = classics.filter((c) => !all.some((b) => b.id === c.book_id)).map((c) => ({ id: c.book_id, title: c.title, author: c.author, total: c.total_positions, classic: c }));

  return (
    <div
      className="relative mx-auto w-full overflow-x-hidden pb-24"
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
            <Scramble text={`${tab === "mine" ? t("library.your_shelf", "Your shelf") : t("library.room_shelf", "The room's shelf")} · ${shown.length} ${shown.length === 1 ? t("library.book", "book") : t("library.books", "books")}`.toUpperCase()} />
          </div>
          <h1 className="chrome chrome-sweep mt-3 font-serif text-6xl leading-none tracking-tight" data-text={heading}>
            {heading}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <input ref={file} type="file" accept=".epub,.pdf,.txt" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} onClick={() => setAdding(true)} disabled={uploading != null} className="inline-flex items-center gap-2 rounded-full border border-line-2 bg-room-2/70 px-4 py-2 text-sm text-ivory-2 hover:text-ivory disabled:opacity-60">
            <Upload size={14} /> {t("library.add", "Add a book")}
          </motion.button>
        </div>
      </motion.div>

      <div className="mx-auto mt-5 flex max-w-6xl gap-2 px-6 sm:px-10" role="group" aria-label={t("library.which_shelf", "Which shelf")}>
        {(["mine", "room"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setPicked(k)} className={cx("rounded-full border px-4 py-1.5 text-sm", tab === k ? "border-maroon-3 bg-maroon text-ivory" : "border-line-2 text-ivory-3 hover:text-ivory")}>
            {k === "mine" ? t("library.your_shelf", "Your shelf") : t("library.room_shelf", "The room's shelf")}
          </button>
        ))}
      </div>
      <div className="mx-auto max-w-6xl px-6 sm:px-10">
        {/* a filter only helps once there is a shelf to filter */}
        <input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("library.search", "Search by title or author")} aria-label={t("library.search", "Search by title or author")} className={cx("mt-4 w-full max-w-sm rounded-full border border-line-2 bg-room-2/70 px-4 py-2.5 text-sm text-ivory sm:py-2", !q && (tab === "mine" ? own : all).length < 5 && "max-sm:hidden")} />
        <button type="button" aria-expanded={finding} onClick={() => setFinding((f) => !f)} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-line-2 px-4 text-sm text-ivory-2 sm:hidden">
          <Search size={14} aria-hidden /> {finding ? t("library.find_close", "Hide book search") : t("library.find_open", "Find a new book")}
        </button>
        <div className={cx(!finding && "max-sm:hidden")}>
          <FindByNeed className="mt-6" />
          <FindABook shelf={all} />
        </div>
      </div>
      {already && (
        <div role="status" className="mx-auto mt-4 flex max-w-6xl flex-wrap items-center gap-3 px-6 text-sm text-ivory-2 sm:px-10">
          “{already.title}” {t("library.already", "is already on your shelf.")}
          <button type="button" onClick={() => nav(`/read/${already.id}`)} className="underline hover:text-ivory">
            {t("library.open", "Open it")}
          </button>
        </div>
      )}

      {uploading != null && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto mt-6 flex max-w-6xl items-center gap-4 px-10">
          <Ticks value={uploading} count={40} />
          <span className="readout">{uploading < 1 ? `${t("library.sending", "SENDING")} · ${Math.round(uploading * 100)}%` : t("library.reading", "READING THE BOOK…")}</span>
        </motion.div>
      )}
      {err && (
        <div className="mx-auto mt-6 max-w-lg">
          <ErrorLine>{err}</ErrorLine>
        </div>
      )}

      {books === null ? (
        <div className="grid h-[50vh] place-items-center">
          <Loading className="w-full max-w-md" />
        </div>
      ) : shown.length ? (
        <Turntable key={tab} items={shown} onOpen={(id) => nav(`/read/${id}`)} label={tab === "mine" ? t("library.yours", "YOURS") : t("library.rooms", "THE ROOM'S")} />
              ) : q.trim() ? (
        <p className="mx-auto mt-20 text-center font-serif text-2xl text-ivory-3 italic">{t("library.no_match", "No book by that name here.")}</p>
      ) : (
        <p className="mx-auto mt-20 max-w-xl text-center font-serif text-2xl text-ivory-3 italic">{tab === "mine" ? t("library.empty_mine", "Nothing here yet. Drop a book, or open one from the room's shelf.") : t("library.empty_room", "The shelf is empty. Drop a book here, or search above.")}</p>
      )}

      {books && <LibraryBrain books={books} />}

      {extra.length > 0 && (
        <section className="mt-10">
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="mx-auto max-w-6xl px-6 sm:px-10">
            <div className="readout text-maroon-3">{t("library.classics", "Classics · Ready to read")}</div>
            <h2 className="mt-2 font-serif text-4xl text-ivory">{t("library.waiting_title", "Waiting for you")}</h2>
          </motion.div>
          <Rail className="mt-8 gap-6 px-6 pb-6 sm:px-10">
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
                  {c.classic?.warm && <span className="text-maroon-3">{t("library.brain_ready", "Story map ready")}</span>}
                </div>
                {c.classic?.blurb && <p className="mt-1 line-clamp-2 text-xs text-ivory-3 group-hover:text-ivory-2">{c.classic.blurb}</p>}
              </motion.button>
            ))}
          </Rail>
        </section>
      )}

      <Panel open={adding} onClose={() => setAdding(false)} kicker={t("library.add_kicker", "add a book · file, scan or a classic")} title={t("library.add_title", "Bring a book in")} width="min(480px, 100vw)">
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
              <div className="mt-3 font-serif text-3xl text-ivory">{t("library.drop", "Let go to add it to the shelf")}</div>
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

/** A translated sentence with its {names} filled in, each one bright. */
function Filled({ text, values }: { text: string; values: Record<string, string> }) {
  return text.split(/(\{\w+\})/).map((part, i) =>
    i % 2 ? <span key={i} className="text-ivory">{values[part.slice(1, -1)]}</span> : part,
  );
}

function Turntable({ items, onOpen, label }: { items: Item[]; onOpen: (id: string) => void; label: string }) {
  useT();
  const pos = useMotionValue(0);
  const [focus, setFocus] = useState(0);
  useMotionValueEvent(pos, "change", (v) => setFocus(Math.max(0, Math.min(items.length - 1, Math.round(v)))));
  const go = (i: number) => animate(pos, Math.max(0, Math.min(items.length - 1, i)), { type: "spring", stiffness: 140, damping: 22 });
  const wheel = useRef(0);
  // the book at the front is ready before it's opened
  const front = items[focus]?.id;
  useEffect(() => {
    if (!front) return;
    const t = setTimeout(() => void warmBook(front).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [front]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // typing in the search box, or Enter on another control, is not for the turntable
      if ((e.target as Element).closest?.("input,textarea,select,button,a,[role=dialog]")) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (e.key === "ArrowRight") go(focus + 1);
      else if (e.key === "ArrowLeft") go(focus - 1);
      else if (e.key === "Enter" && items[focus]) onOpen(items[focus].id);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });
  const item = items[focus];
  const spot = item ? local.spot(item.id) : null;
  const room = item ? local.get<LastRoom | null>(`lastRoom:${item.id}`, null) : null;
  const progress = spot && item ? spot.position / Math.max(item.total, 1) : 0;

  return (
    <div className="relative mt-3">
      <motion.div
        className="relative mx-auto h-[330px] cursor-grab touch-pan-y select-none active:cursor-grabbing"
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
        <div className="pointer-events-none absolute inset-0 [&>button]:pointer-events-auto" style={{ transformStyle: "preserve-3d" }}>
          {items.map((b, i) => (
            <TurnBook key={b.id} b={b} i={i} pos={pos} focused={i === focus} onClick={() => (i === focus ? onOpen(b.id) : go(i))} />
          ))}
        </div>
        {/* the plinth light */}
        <div aria-hidden className="pointer-events-none absolute bottom-6 left-1/2 h-24 w-[520px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(var(--glow),0.22),transparent)]" />
      </motion.div>

      <div className="mx-auto flex max-w-3xl items-start gap-6 px-6">
        <button onClick={() => go(focus - 1)} disabled={focus === 0} className="mt-2 rounded-full border border-line-2 p-2 text-ivory-3 hover:text-ivory disabled:opacity-20" aria-label={t("library.previous", "Previous book")}>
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
                  {t("library.percent_in", "{n}% in.").replace("{n}", String(Math.round(progress * 100)))}{" "}
                  {room?.scene?.place && (
                    <>
                      <Filled
                        text={room.present?.length ? t("library.left_with", "You left it in {place} with {people}.") : t("library.left_in", "You left it in {place}.")}
                        values={{ place: room.scene.place, people: room.present?.slice(0, 2).join(` ${t("common.and", "and")} `) ?? "" }}
                      />
                    </>
                  )}
                </p>
              ) : (
                <p className="mt-3 font-serif text-lg text-ivory-3 italic">{t("library.unopened", "Unopened.")} {waiting(item.genre?.primary)}</p>
              )}
              {spot && (
                <div className="mx-auto mt-4 h-px w-64 overflow-hidden bg-white/[0.07]">
                  <motion.div className="h-full bg-maroon-3" initial={{ width: 0 }} animate={{ width: `${progress * 100}%` }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
                </div>
              )}
              <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} onClick={() => onOpen(item.id)} className="mt-4 inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-sm text-ivory shadow-[0_10px_40px_-10px_rgba(var(--glow),0.8)] hover:bg-maroon-2">
                {spot ? t("common.step_back_in", "Step back in") : t("library.open", "Open it")} <ArrowRight size={14} />
              </motion.button>
              {!spot && (
                <span className="ml-3 inline-block align-top mt-4">
                  <HearIt bookId={item.id} />
                </span>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        <button onClick={() => go(focus + 1)} disabled={focus === items.length - 1} className="mt-2 rounded-full border border-line-2 p-2 text-ivory-3 hover:text-ivory disabled:opacity-20" aria-label={t("library.next", "Next book")}>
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
      className="absolute top-3 left-1/2 -ml-[90px] w-[180px]"
      style={{ x, z, rotateY: ry, opacity: o, filter: bright, zIndex: focused ? 10 : 1 }}
      whileHover={focused ? { y: -8 } : undefined}
      aria-label={b.title}
    >
      <Cover bookId={b.id} category={b.genre?.primary} title={b.title} author={b.author} className={cx("aspect-[2/3] w-full", focused ? "shadow-[0_50px_90px_-30px_rgba(0,0,0,1),0_0_60px_-20px_rgba(var(--glow),0.5)]" : "shadow-[0_30px_60px_-30px_rgba(0,0,0,1)]")} />
      {spot && <span className="absolute top-3 right-3 h-2 w-2 rounded-full bg-maroon-3 shadow-[0_0_10px_rgba(var(--glow),0.9)]" />}
      {/* reflection on the floor */}
      <div aria-hidden className="pointer-events-none mt-1 h-16 overflow-hidden opacity-25 [mask-image:linear-gradient(to_bottom,black,transparent)]">
        <div className="-scale-y-100">
          <Cover title={b.title} author={b.author} category={b.genre?.primary} className="aspect-[2/3] w-full" />
        </div>
      </div>
    </motion.button>
  );
}
