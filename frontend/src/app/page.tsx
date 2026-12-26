"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, FileText, Plus, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, errorText, uploadWithProgress, type BookSummary, type Language } from "@/lib/api";
import { local } from "@/lib/local";
import { Starfield } from "@/components/Starfield";
import { TodayCard } from "@/components/TodayCard";
import { Button, Dots, ErrorNote, cx, ease } from "@/components/ui";

function hue(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function Cover({ book, progress }: { book: BookSummary; progress: number }) {
  const h = hue(book.title);
  return (
    <div
      className="relative aspect-[2/3] overflow-hidden rounded-[6px] border border-white/10 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)] transition duration-500 group-hover:-translate-y-1 group-hover:border-glow/40"
      style={{
        background: `radial-gradient(120% 80% at 30% 0%, hsl(${h} 35% 22%), hsl(${(h + 40) % 360} 30% 8%) 70%)`,
      }}
    >
      <div className="absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/50 to-transparent" />
      <div className="absolute inset-3 rounded-[3px] border border-white/10" />
      <div className="absolute inset-0 flex flex-col justify-between p-6">
        <div className="label text-white/40">{book.format}</div>
        <div>
          <div className="font-serif text-2xl leading-tight text-white/90 italic">{book.title}</div>
          {book.author && <div className="mt-2 text-xs text-white/50">{book.author}</div>}
        </div>
      </div>
      {progress > 0 && (
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/10">
          <div className="h-full bg-glow" style={{ width: `${Math.max(progress * 100, 2)}%` }} />
        </div>
      )}
    </div>
  );
}

export default function Library() {
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [languages, setLanguages] = useState<Language[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .books()
      .then((list) => {
        setBooks(list);
        const p: Record<string, number> = {};
        const pos: Record<string, number> = {};
        for (const b of list) {
          const spot = local.spot(b.id);
          if (spot && b.total_positions) {
            p[b.id] = spot.position / b.total_positions;
            pos[b.id] = spot.position;
          }
        }
        setProgress(p);
        setPositions(pos);
      })
      .catch((e) => {
        setBooks([]);
        setError(errorText(e));
      });
    api.languages().then(setLanguages).catch(() => {});
  }, []);

  return (
    <main className="relative flex-1 px-6 pb-24 sm:px-10">
      <Starfield density={0.9} />
      <nav className="mx-auto flex max-w-6xl items-center justify-between py-7">
        <span className="label text-text-2">Reading companion</span>
        <span className="label">Built on Sarvam</span>
      </nav>

      <header className="mx-auto max-w-6xl pt-16 pb-20 sm:pt-24">
        <motion.p
          className="label mb-6"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease }}
        >
          Your library
        </motion.p>
        <motion.h1
          className="max-w-3xl font-serif text-5xl leading-[1.05] font-light tracking-tight text-text sm:text-7xl"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease, delay: 0.1 }}
        >
          Every book you meant to finish, <span className="text-glow-2 italic">still waiting.</span>
        </motion.h1>
        <motion.p
          className="mt-6 max-w-xl text-text-2"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1, delay: 0.4 }}
        >
          Read or listen in your language. A companion that only knows what you&apos;ve read, and never gives the
          story away.
        </motion.p>
      </header>

      <section className="mx-auto max-w-6xl">
        {books && <TodayCard books={books} positions={positions} language={books[0]?.language ?? "en-IN"} />}
        <div className="mb-8 flex items-end justify-between border-b border-line pb-4">
          <span className="label">{books ? `${books.length} on the shelf` : "Shelf"}</span>
          <Button onClick={() => setAdding((a) => !a)} variant={adding ? "quiet" : "ghost"}>
            {adding ? <X size={15} /> : <Plus size={15} />}
            {adding ? "Close" : "Add a book"}
          </Button>
        </div>

        <AnimatePresence>
          {adding && (
            <AddBook
              languages={languages}
              onAdded={(b) => {
                setBooks((list) => [b, ...(list ?? []).filter((x) => x.id !== b.id)]);
                setAdding(false);
              }}
            />
          )}
        </AnimatePresence>

        {error && (
          <div className="mb-8">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}

        {books === null ? (
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="shimmer aspect-[2/3] rounded-[6px] border border-line" />
            ))}
          </div>
        ) : books.length === 0 && !error ? (
          <p className="py-16 text-center font-serif text-xl text-text-3 italic">
            The shelf is empty. Add the book you keep meaning to get back to.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-3 lg:grid-cols-5">
            {books.map((b, i) => (
              <motion.div
                key={b.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, ease, delay: 0.05 * i }}
              >
                <Link href={`/read/${b.id}`} className="group block" aria-label={`Open ${b.title}`}>
                  <Cover book={b} progress={progress[b.id] ?? 0} />
                  <div className="mt-4 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm text-text">{b.title}</div>
                      <div className="mt-1 font-mono text-[11px] text-text-3">
                        {b.chapters} ch ·{" "}
                        {progress[b.id] ? `${Math.round(progress[b.id] * 100)}% read` : "not started"}
                      </div>
                    </div>
                    <ArrowUpRight size={16} className="mt-0.5 text-text-3 transition group-hover:text-glow" />
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function AddBook({ languages, onAdded }: { languages: Language[]; onAdded: (b: BookSummary) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [lang, setLang] = useState("en-IN");
  const [phase, setPhase] = useState<"idle" | "sending" | "reading">("idle");
  const [sent, setSent] = useState(0);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function upload() {
    if (!file) return;
    setError("");
    setPhase("sending");
    setSent(0);
    try {
      const book = await uploadWithProgress(file, lang, (f) => {
        setSent(f);
        if (f >= 1) setPhase("reading");
      });
      onAdded(book);
    } catch (e) {
      setError(errorText(e, "Upload failed."));
      setPhase("idle");
    }
  }

  const busy = phase !== "idle";
  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.5, ease }}
      className="overflow-hidden"
    >
      <div className="mb-12 grid gap-6 rounded-2xl border border-line bg-surface p-6 sm:grid-cols-[1fr_auto] sm:p-8">
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files?.[0];
            if (f) setFile(f);
          }}
          disabled={busy}
          className={cx(
            "flex min-h-36 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 text-center transition",
            drag ? "border-glow bg-glow/5" : "border-line-2 hover:border-glow/50",
          )}
        >
          {file ? (
            <>
              <FileText size={22} className="text-glow" />
              <span className="text-sm text-text">{file.name}</span>
              <span className="font-mono text-[11px] text-text-3">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
            </>
          ) : (
            <>
              <Upload size={22} className="text-text-3" />
              <span className="text-sm text-text-2">Drop a PDF, EPUB, TXT, photos of pages or a ZIP of photos</span>
              <span className="label">Scans are read by Sarvam Vision</span>
            </>
          )}
          <input
            ref={input}
            type="file"
            accept=".pdf,.epub,.txt,.jpg,.jpeg,.png,.tif,.tiff,.zip,image/*"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </button>

        <div className="flex flex-col justify-between gap-5 sm:w-64">
          <label className="block">
            <span className="label">Written in</span>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              disabled={busy}
              className="mt-2 block w-full rounded-lg border border-line-2 bg-ink-2 px-3 py-2 text-sm text-text"
            >
              {(languages.length ? languages : [{ code: "en-IN", name: "English" }]).map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          {busy ? (
            <div className="space-y-2">
              <div className="h-[2px] overflow-hidden rounded bg-line">
                <motion.div
                  className="h-full bg-glow"
                  animate={{ width: phase === "reading" ? "100%" : `${sent * 100}%` }}
                />
              </div>
              <Dots label={phase === "sending" ? `Sending… ${Math.round(sent * 100)}%` : "Reading your book. Scans take a little longer…"} />
            </div>
          ) : (
            <Button variant="primary" onClick={upload} disabled={!file}>
              Add to library
            </Button>
          )}
        </div>
        {error && (
          <div className="sm:col-span-2">
            <ErrorNote onRetry={upload}>{error}</ErrorNote>
          </div>
        )}
      </div>
    </motion.div>
  );
}
