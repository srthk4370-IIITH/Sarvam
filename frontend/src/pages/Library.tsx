import { AnimatePresence, motion } from "motion/react";
import { Plus, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { errorText, uploadWithProgress, type BookSummary } from "@/lib/api";
import { youApi, type ClassicBook } from "@/lib/api-you";
import { local } from "@/lib/local";
import { useShell } from "@/shell/Shell";
import { Scramble, Ticks } from "@/ui/fx";
import { ErrorLine, Ink, softSpring, spring } from "@/ui/kit";

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}
const BINDINGS = ["#3a0f18", "#4a121e", "#2a0c12", "#55161f", "#1f1214", "#33201f", "#40141c"];

/** A book on the shelf: a cloth spine that slides out toward you when you reach for it. */
function Spine({ book, i, onOpen }: { book: { id: string; title: string; author: string | null; total: number }; i: number; onOpen: () => void }) {
  const h = hash(book.id);
  const spot = local.spot(book.id);
  const progress = spot ? spot.position / Math.max(book.total, 1) : 0;
  const height = 230 + (h % 60);
  const width = 46 + (h % 18);
  const [hover, setHover] = useState(false);
  return (
    <motion.button
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: i * 0.05 }}
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
      whileHover={{ y: -22, rotate: -2 }}
      whileTap={{ scale: 0.97 }}
      onClick={onOpen}
      className="relative shrink-0 rounded-[3px] text-left"
      style={{
        height,
        width,
        background: `linear-gradient(90deg, rgba(0,0,0,0.45), rgba(255,255,255,0.06) 18%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.35)), ${BINDINGS[h % BINDINGS.length]}`,
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.05), 0 20px 40px -20px rgba(0,0,0,0.9)",
      }}
      aria-label={`Open ${book.title}`}
    >
      <span className="absolute inset-x-0 top-4 h-px bg-[rgba(255,240,235,0.25)]" />
      <span className="absolute inset-x-0 top-5 h-px bg-[rgba(255,240,235,0.12)]" />
      <span className="absolute inset-x-0 bottom-6 h-px bg-[rgba(255,240,235,0.25)]" />
      <span className="absolute inset-x-0 top-10 bottom-12 flex items-center justify-center overflow-hidden">
        <span className="font-serif text-[15px] whitespace-nowrap text-[#efe4dc] [writing-mode:vertical-rl] rotate-180">{book.title}</span>
      </span>
      {progress > 0 && <span className="absolute bottom-2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-maroon-3 shadow-[0_0_8px_rgba(226,100,120,0.9)]" />}
      <AnimatePresence>
        {hover && (
          <motion.span initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pointer-events-none absolute -top-16 left-1/2 z-10 w-52 -translate-x-1/2 rounded-lg border border-line-2 bg-room-3 px-3 py-2 text-center">
            <span className="block font-serif text-[15px] leading-tight text-ivory">{book.title}</span>
            <span className="readout block text-[9.5px]">{book.author ?? "unknown"} · {progress > 0 ? `${Math.round(progress * 100)}% READ` : "UNOPENED"}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

export function Library() {
  const nav = useNavigate();
  const { books, refresh } = useShell();
  const [classics, setClassics] = useState<ClassicBook[]>([]);
  const [uploading, setUploading] = useState<number | null>(null);
  const [err, setErr] = useState("");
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

  const mine = books ?? [];
  const extra = classics.filter((c) => !mine.some((b) => b.id === c.book_id));

  return (
    <div className="mx-auto w-full max-w-6xl px-6 pt-10 pb-24 sm:px-10">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={softSpring} className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="readout">
            <Scramble text={`THE SHELF · ${mine.length} BOOKS`} />
          </div>
          <h1 className="chrome chrome-sweep mt-3 font-serif text-6xl leading-none tracking-tight" data-text="Your library">
            Your library
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <input ref={file} type="file" accept=".epub,.pdf,.txt" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} onClick={() => file.current?.click()} disabled={uploading != null} className="inline-flex items-center gap-2 rounded-full border border-line-2 bg-room-2/70 px-4 py-2 text-sm text-ivory-2 hover:text-ivory disabled:opacity-60">
            <Upload size={14} /> Add a book
          </motion.button>
        </div>
      </motion.div>

      {uploading != null && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-6 flex items-center gap-4">
          <Ticks value={uploading} count={40} />
          <span className="readout">{uploading < 1 ? `SENDING · ${Math.round(uploading * 100)}%` : "READING THE BOOK…"}</span>
        </motion.div>
      )}
      {err && (
        <div className="mt-6 max-w-lg">
          <ErrorLine>{err}</ErrorLine>
        </div>
      )}

      {/* the shelf */}
      <div className="relative mt-16">
        {books === null ? (
          <Ink label="taking the books down…" />
        ) : mine.length === 0 ? (
          <p className="font-serif text-xl text-ivory-3 italic">The shelf is empty. Add a book, or take a classic from below.</p>
        ) : (
          <div className="flex items-end gap-1.5 overflow-x-auto px-2 pt-20 pb-0">
            {mine.map((b, i) => (
              <Spine key={b.id} i={i} book={{ id: b.id, title: b.title, author: b.author, total: b.total_positions }} onOpen={() => nav(`/read/${b.id}`)} />
            ))}
          </div>
        )}
        <div className="h-3 rounded-sm bg-gradient-to-b from-[#2a1a1c] to-[#120a0b] shadow-[0_24px_40px_-12px_rgba(0,0,0,1)]" />
        <div className="mx-4 h-px bg-[rgba(255,240,235,0.15)]" />
      </div>

      {extra.length > 0 && (
        <section className="mt-20">
          <div className="readout mb-5 flex items-center gap-3">
            CLASSICS, READY TO READ <span className="h-px flex-1 bg-line" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {extra.map((c, i) => (
              <motion.button
                key={c.id}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ ...spring, delay: i * 0.04 }}
                whileHover={{ y: -3 }}
                onClick={() => nav(`/read/${c.book_id}`)}
                className="group rounded-xl border border-line bg-room-2/60 p-5 text-left backdrop-blur hover:border-line-2"
              >
                <div className="readout flex justify-between text-[9.5px]">
                  <span>{(c.genre ?? "classic").toUpperCase()}</span>
                  {c.warm && <span className="text-maroon-3">BRAIN READY</span>}
                </div>
                <div className="mt-2 font-serif text-xl leading-tight text-ivory">{c.title}</div>
                <div className="font-serif text-ivory-3 italic">{c.author}</div>
                {c.blurb && <p className="mt-2 line-clamp-2 text-sm text-ivory-3">{c.blurb}</p>}
                <div className="mt-3 inline-flex items-center gap-1 text-xs text-maroon-3 opacity-0 transition group-hover:opacity-100">
                  <Plus size={12} /> start reading
                </div>
              </motion.button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
