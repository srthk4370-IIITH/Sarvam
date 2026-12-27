"use client";

import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type BookSummary, type Language } from "@/lib/api";
import { loadThreads, type LooseThread } from "@/lib/threads";
import { Spine } from "@/components/sutra/Spine";
import { Dust } from "@/components/sutra";
import { ShelfUpload, DigitiseFlow } from "@/components/blocks/reading";
import { ClassicsShelf } from "@/components/blocks/you";
import { lastSpot, local } from "@/lib/local";
import { useShell } from "@/components/shell/AppShell";
import { IngestSequence } from "@/components/world/IngestSequence";
import { LibraryBrain } from "@/components/living/LibraryBrain";
import { Button, Glass, Readout, Segmented, ease, useToast, Toast } from "@/components/ui";

export default function LibraryPage() {
  const { books, refreshBooks } = useShell();
  const router = useRouter();
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [languages, setLanguages] = useState<Language[]>([]);
  const [adding, setAdding] = useState(false);
  const [ingest, setIngest] = useState<{ bookId: string; language: string } | null>(null);
  const { toast, clear } = useToast();
  const [threads, setThreads] = useState<Record<string, LooseThread[]>>({});
  const [current, setCurrent] = useState<string | null>(null);
  const shelfRef = useRef<HTMLElement>(null);
  const spineEls = useRef(new Map<string, HTMLElement>());
  const startedBooks = useMemo(
    () =>
      (books ?? [])
        .map((b) => ({ book_id: b.id, position: typeof window === "undefined" ? 0 : (local.spot(b.id)?.position ?? 0) }))
        .filter((b) => b.position > 0),
    [books],
  );

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("add")) queueMicrotask(() => setAdding(true));
    api.languages().then(setLanguages).catch(() => {});
  }, []);

  useEffect(() => {
    if (!books) return;
    const p: Record<string, number> = {};
    for (const b of books) {
      const spot = local.spot(b.id);
      if (spot && b.total_positions) p[b.id] = spot.position / b.total_positions;
    }
    queueMicrotask(() => {
      setProgress(p);
      setCurrent(lastSpot()?.bookId ?? null);
    });
    // loose threads for every book the reader has started
    let off = false;
    for (const b of books) {
      const spot = local.spot(b.id);
      if (!spot) continue;
      void loadThreads(b.id, spot.position).then((t) => !off && setThreads((all) => ({ ...all, [b.id]: t })));
    }
    return () => {
      off = true;
    };
  }, [books]);

  function pull(bookId: string, t: LooseThread) {
    const q = new URLSearchParams({ thread: t.id, q: t.text });
    if (t.position !== null) q.set("at", String(t.position));
    router.push(`/read/${bookId}?${q.toString()}`);
  }

  const started = Object.keys(progress).length;

  return (
    <div className="relative mx-auto w-full max-w-6xl px-4 pt-10 sm:px-8">
      <Dust count={50} />
      <Toast toast={toast} onClose={clear} />
      <header className="flex flex-wrap items-end justify-between gap-6 pb-10">
        <div>
          <div className="label mb-3">Library</div>
          <h1 className="display text-4xl font-semibold text-text sm:text-5xl">Your shelf</h1>
          <p className="mt-2 max-w-md text-sm text-text-2">Every loose thread is a question only the book can close. Pull one to go back in.</p>
          <div className="mt-3 flex gap-3">
            <Readout value={books?.length ?? "–"} label="books" />
            <span className="text-text-3">·</span>
            <Readout value={started} label="started" />
          </div>
        </div>
        <Button variant={adding ? "ghost" : "primary"} onClick={() => setAdding((a) => !a)}>
          {adding ? <X size={15} /> : <Plus size={15} />}
          {adding ? "Close" : "Add a book"}
        </Button>
      </header>

      <AnimatePresence>
        {adding && (
          <AddBook
            languages={languages}
            onUploaded={(bookId, language) => {
              setAdding(false);
              refreshBooks();
              setIngest({ bookId, language });
            }}
            onOpen={(id) => router.push(`/read/${id}`)}
          />
        )}
      </AnimatePresence>

      {/* Your books */}
      <section aria-label="Your books" className="relative" ref={shelfRef}>
        {books === null ? (
          <div className="flex gap-6">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="shimmer h-[280px] w-16 rounded-[3px] border border-line" />
            ))}
          </div>
        ) : books.length === 0 ? (
          <Glass className="p-10 text-center">
            <p className="font-serif text-xl text-text-2 italic">The shelf is empty. Add the book you keep meaning to get back to.</p>
          </Glass>
        ) : (
          <div className="flex flex-wrap items-start gap-x-4 gap-y-10">
            {books.map((b: BookSummary, i) => (
              <motion.div
                key={b.id}
                ref={(el) => {
                  if (el) spineEls.current.set(b.id, el);
                  else spineEls.current.delete(b.id);
                }}
                initial={{ opacity: 0, y: 24, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ duration: 0.8, ease, delay: 0.05 * i }}
              >
                <Spine
                  title={b.title}
                  author={b.author}
                  progress={progress[b.id] ?? 0}
                  chapterLabel={progress[b.id] ? `${Math.round(progress[b.id] * 100)}% · ${b.chapters} ch` : `${b.chapters} ch · new`}
                  threads={threads[b.id] ?? []}
                  pulledOut={b.id === current}
                  onOpen={() => router.push(`/read/${b.id}`)}
                  onPull={(t) => pull(b.id, t)}
                />
              </motion.div>
            ))}
          </div>
        )}
        {/* the shelf's light */}
        <div className="pointer-events-none mt-6 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
        <LibraryBrain started={startedBooks} shelf={shelfRef} spineEls={spineEls} />
      </section>

      {/* Free classics */}
      <section aria-label="Free classics" className="mt-16 pb-10">
        <div className="mb-6 flex items-baseline justify-between">
          <div>
            <div className="label mb-2">Free classics</div>
            <h2 className="display text-2xl font-semibold text-text">Start with a classic</h2>
          </div>
          <span className="readout text-text-3">public domain · any language</span>
        </div>
        <ClassicsShelf onOpen={(id) => router.push(`/read/${id}`)} />
      </section>

      <AnimatePresence>
        {ingest && (
          <IngestSequence
            bookId={ingest.bookId}
            language={ingest.language}
            onAdded={() => refreshBooks()}
            onClose={() => {
              setIngest(null);
              refreshBooks();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Add a book: a file (hashed first, so a book already on the shelf opens instantly) or photos of
 * paper pages (Sarvam Vision, with a page check). Either way, the cinematic waking sequence follows.
 */
function AddBook({
  languages,
  onUploaded,
  onOpen,
}: {
  languages: Language[];
  onUploaded: (bookId: string, lang: string) => void;
  onOpen: (bookId: string) => void;
}) {
  const [lang, setLang] = useState("en-IN");
  const [how, setHow] = useState<"file" | "photos">("file");
  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.5, ease }}
      className="overflow-hidden"
    >
      <Glass className="mb-12 p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <Segmented
            label="How to add"
            value={how}
            onChange={setHow}
            options={[
              { value: "file", label: "A file", hint: "PDF, EPUB or TXT" },
              { value: "photos", label: "Photos of pages", hint: "Read by Sarvam Vision" },
            ]}
          />
          <label className="flex items-center gap-2">
            <span className="label">Written in</span>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="rounded-lg border border-line-2 bg-ink-2 px-3 py-1.5 text-sm text-text"
            >
              {(languages.length ? languages : [{ code: "en-IN", name: "English" }]).map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {how === "file" ? (
          <ShelfUpload
            language={lang}
            onOpen={onOpen}
            onUploaded={(r) => {
              if (!r.duplicate) onUploaded(r.book.id, lang);
            }}
          />
        ) : (
          <DigitiseFlow language={lang} onDone={(id) => onUploaded(id, lang)} />
        )}
      </Glass>
    </motion.div>
  );
}
