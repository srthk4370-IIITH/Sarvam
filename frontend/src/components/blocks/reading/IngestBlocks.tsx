"use client";

/**
 * Ingest blocks (PRD 7.1): smart capture (1.3), digitise mode + page check report (1.5, 1.10),
 * shelf check upload (1.9), title/author/cover confirm (1.7), waking Brain (1.8), language mix (1.6).
 */
import { motion, useReducedMotion } from "motion/react";
import { BookCheck, Camera, Check, FileUp, ImagePlus, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  readingApi,
  sha256Hex,
  type BrainProgress,
  type CaptureCheck,
  type DigitiseJob,
  type MetaSuggestion,
  type PageLanguages,
  type ShelfResult,
} from "@/lib/api-reading";
import { Btn, Chip, CountUp, Err, FadeIn, Kicker, LANG_LABEL, Panel, Stat, Working, cn, easeOut, errorText, useCall } from "./kit";

// ---------- 1.3 Smart capture ----------

/**
 * Take or pick one page photo and check it before it costs a Vision call: blur, light, glare,
 * tilt (auto-straightened) and two-page spreads (auto-split). Mount on the Import / scan screen
 * and in companion mode before "snap the page you're on".
 */
export function CaptureCheckCard({ onAccept, acceptLabel = "Use this photo" }: { onAccept: (file: File) => void; acceptLabel?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const call = useCall<CaptureCheck>();

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  async function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    await call.run(() => readingApi.captureCheck(f, f.name));
  }

  const res = call.data;
  return (
    <Panel kicker="Smart capture" title="Snap a page">
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
      {!file && (
        <button
          onClick={() => input.current?.click()}
          className="flex w-full flex-col items-center gap-3 rounded-xl border border-dashed border-white/15 px-4 py-10 text-text-2 transition hover:border-glow/50 hover:text-text"
        >
          <Camera size={22} />
          <span className="text-sm">Take a photo of the page, or choose one</span>
          <Kicker>We check blur, light and tilt first</Kicker>
        </button>
      )}
      {file && (
        <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Your page photo" className="h-44 w-full rounded-lg object-cover opacity-90 sm:w-[140px]" />
          )}
          <div className="flex flex-col gap-3">
            {call.busy && <Working label="Checking the photo…" />}
            {call.error && <Err onRetry={() => void pick(file)}>{call.error}</Err>}
            {res && (
              <FadeIn className="flex flex-col gap-2">
                <div className={cn("flex items-center gap-2 text-sm", res.ok ? "text-text" : "text-[#f1c9c2]")}>
                  {res.ok ? <Check size={16} className="text-glow" /> : <RotateCcw size={16} />}
                  {res.ok ? "Clear enough to read." : "Let's retake this one."}
                </div>
                {res.issues.map((i) => (
                  <p key={i.code} className={cn("text-sm", i.severity === "retake" ? "text-[#f1c9c2]" : "text-text-2")}>
                    {i.message}
                  </p>
                ))}
                <div className="flex flex-wrap gap-3 pt-1">
                  <Stat value={Math.round(res.metrics.sharpness)} label="sharpness" />
                  <Stat value={`${res.metrics.skew_degrees}°`} label="tilt" />
                  {res.metrics.spread && <Stat value="2" label="pages" />}
                </div>
              </FadeIn>
            )}
            <div className="mt-auto flex flex-wrap gap-2">
              <Btn variant="ghost" onClick={() => input.current?.click()}>
                <RotateCcw size={14} /> Retake
              </Btn>
              {res && (
                <Btn variant={res.ok ? "primary" : "quiet"} onClick={() => onAccept(file)}>
                  {res.ok ? acceptLabel : "Use it anyway"}
                </Btn>
              )}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

// ---------- 1.5 Digitise mode + 1.10 Page check report ----------

/**
 * Batch-snap pages (or a scanned PDF) into one e-book. Shows per-page progress and the page check
 * report with one-tap retake for unreadable pages. Mount on Library → "Add a book" → "Scan pages".
 */
export function DigitiseFlow({ language = "en-IN", onDone }: { language?: string; onDone: (bookId: string) => void }) {
  const pickInput = useRef<HTMLInputElement>(null);
  const retakeInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [job, setJob] = useState<DigitiseJob | null>(null);
  const [retakeIndex, setRetakeIndex] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!job || job.status !== "reading") return;
    const t = setTimeout(async () => {
      try {
        setJob(await readingApi.digitiseStatus(job.id));
      } catch (e) {
        setErr(errorText(e));
      }
    }, 2500);
    return () => clearTimeout(t);
  }, [job]);

  async function start() {
    setBusy(true);
    setErr("");
    try {
      setJob(await readingApi.digitise(files, title, language));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function retake(f: File | undefined) {
    if (!f || !job || retakeIndex === null) return;
    try {
      setJob(await readingApi.retake(job.id, retakeIndex, f, f.name));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setRetakeIndex(null);
    }
  }

  const frac = job ? job.done / Math.max(job.total, 1) : 0;
  return (
    <Panel kicker="Digitise" title="Turn paper pages into an e-book">
      <input
        ref={pickInput}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="hidden"
        onChange={(e) => setFiles((prev) => [...prev, ...Array.from(e.target.files ?? [])])}
      />
      <input ref={retakeInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void retake(e.target.files?.[0])} />

      {!job && (
        <div className="flex flex-col gap-4">
          <button
            onClick={() => pickInput.current?.click()}
            className="flex items-center justify-center gap-3 rounded-xl border border-dashed border-white/15 px-4 py-8 text-sm text-text-2 transition hover:border-glow/50 hover:text-text"
          >
            <ImagePlus size={18} /> Add page photos in order (or a scanned PDF)
          </button>
          {files.length > 0 && (
            <ol className="flex flex-wrap gap-2">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-1.5 rounded-full border border-white/10 py-1 pr-1.5 pl-3 font-mono text-[11px] text-text-2">
                  {i + 1}. {f.name.slice(0, 18)}
                  <button aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded-full p-0.5 hover:bg-white/10">
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ol>
          )}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Book title (optional, we can read it from the title page)"
            className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-text placeholder:text-text-3 focus:border-glow/50 focus:outline-none"
          />
          <Btn variant="primary" disabled={!files.length} busy={busy} onClick={() => void start()}>
            Read {files.length || ""} page{files.length === 1 ? "" : "s"} with Sarvam Vision
          </Btn>
        </div>
      )}

      {job && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <Stat value={<CountUp value={job.done} suffix={`/${job.total}`} />} label="pages read" />
            <Kicker>{job.status === "reading" ? "Sarvam Vision" : job.status}</Kicker>
          </div>
          <div className="h-px overflow-hidden bg-white/[0.08]">
            <motion.div className="h-full bg-glow" animate={{ width: `${Math.round(frac * 100)}%` }} transition={{ ease: easeOut }} />
          </div>
          <p className="text-sm text-text-2">{job.report.summary}</p>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {job.report.pages.map((p) => (
              <li key={p.index}>
                <button
                  disabled={p.status !== "unreadable" && !(p.issues ?? []).some((i) => i.severity === "retake")}
                  onClick={() => {
                    setRetakeIndex(p.index);
                    retakeInput.current?.click();
                  }}
                  title={p.message ?? p.issues?.map((i) => i.message).join(" ") ?? ""}
                  className={cn(
                    "flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 rounded-lg border font-mono text-[11px] transition",
                    p.status === "ok" && "border-white/10 text-text-2",
                    p.status === "unreadable" && "border-seal/60 bg-seal/10 text-[#f1c9c2] hover:bg-seal/20",
                    (p.status === "queued" || p.status === "reading") && "border-white/10 text-text-3",
                  )}
                >
                  {p.status === "ok" ? <Check size={14} /> : p.status === "unreadable" ? <RotateCcw size={14} /> : <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-glow" />}
                  p{p.index + 1}
                  {p.status === "unreadable" && <span className="text-[9px]">retake</span>}
                </button>
              </li>
            ))}
          </ul>
          {job.status === "error" && <Err>{job.error}</Err>}
          {job.status === "done" && job.book_id && (
            <Btn variant="primary" onClick={() => onDone(job.book_id!)}>
              <BookCheck size={16} /> Open the book
            </Btn>
          )}
        </div>
      )}
      {err && (
        <div className="mt-3">
          <Err>{err}</Err>
        </div>
      )}
    </Panel>
  );
}

// ---------- 1.9 Already on the shelf + upload ----------

/**
 * Upload a PDF / EPUB / TXT. Hashes it in the browser first: a book already on the shelf opens
 * instantly (same file, or the same text in another edition). Mount on Library → "Add a book".
 */
export function ShelfUpload({
  language = "en-IN",
  onOpen,
  onUploaded,
}: {
  language?: string;
  onOpen: (bookId: string) => void;
  onUploaded?: (result: ShelfResult) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<"idle" | "hashing" | "uploading" | "done">("idle");
  const [result, setResult] = useState<ShelfResult | null>(null);
  const [err, setErr] = useState("");

  async function go(f: File | undefined) {
    if (!f) return;
    setErr("");
    setResult(null);
    try {
      setStage("hashing");
      const known = await readingApi.shelfCheck(await sha256Hex(f));
      if (known.duplicate && known.book) {
        const r: ShelfResult = { duplicate: true, book: known.book, reason: "same_file", similarity: 1 };
        setResult(r);
        setStage("done");
        onUploaded?.(r);
        return;
      }
      setStage("uploading");
      const r = await readingApi.smartUpload(f, language);
      setResult(r);
      setStage("done");
      onUploaded?.(r);
    } catch (e) {
      setErr(errorText(e));
      setStage("idle");
    }
  }

  return (
    <Panel kicker="Add a book" title="Bring any book">
      <input ref={input} type="file" accept=".pdf,.epub,.txt,.md,image/*" className="hidden" onChange={(e) => void go(e.target.files?.[0])} />
      {stage === "idle" && (
        <button
          onClick={() => input.current?.click()}
          className="flex w-full items-center justify-center gap-3 rounded-xl border border-dashed border-white/15 px-4 py-8 text-sm text-text-2 transition hover:border-glow/50 hover:text-text"
        >
          <FileUp size={18} /> PDF, EPUB, TXT or a page photo
        </button>
      )}
      {stage === "hashing" && <Working label="Checking your shelf…" />}
      {stage === "uploading" && <Working label="Reading the book…" />}
      {result && (
        <FadeIn className="flex flex-col gap-3">
          <p className="text-sm text-text">
            {result.duplicate ? (
              <>
                <span className="text-glow">Already on your shelf.</span> {result.reason === "same_text" ? "Same text, another edition." : "Same file."}
              </>
            ) : (
              <>Added. Chapter 1 is ready while the Brain reads ahead.</>
            )}
          </p>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-lg italic text-text">{result.book.title}</span>
            {result.book.author && <span className="text-sm text-text-2">{result.book.author}</span>}
          </div>
          {!result.duplicate && result.languages?.mixed && (
            <p className="text-sm text-text-2">
              Mixed languages:{" "}
              {Object.entries(result.languages.mix)
                .map(([k, v]) => `${LANG_LABEL[k] ?? k} ${Math.round(v * 100)}%`)
                .join(" · ")}
            </p>
          )}
          <div className="flex gap-2">
            <Btn variant="primary" onClick={() => onOpen(result.book.id)}>
              Open it
            </Btn>
            <Btn variant="quiet" onClick={() => setStage("idle")}>
              Add another
            </Btn>
          </div>
        </FadeIn>
      )}
      {err && <Err>{err}</Err>}
    </Panel>
  );
}

// ---------- 1.7 Auto title, author, cover ----------

/** One-tap confirm of the title and author read from the title page. Mount right after an upload. */
export function MetaConfirm({ bookId, onConfirmed }: { bookId: string; onConfirmed?: (title: string, author: string | null) => void }) {
  const call = useCall<MetaSuggestion>();
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [coverOk, setCoverOk] = useState(true);
  const { run, setError } = call;

  useEffect(() => {
    void run(() => readingApi.metaSuggest(bookId)).then((m) => {
      if (!m) return;
      setTitle(m.suggested.title ?? m.current.title);
      setAuthor(m.suggested.author ?? m.current.author ?? "");
    });
  }, [bookId, run]);

  async function save() {
    setSaving(true);
    try {
      await readingApi.metaConfirm(bookId, title, author || null);
      setSaved(true);
      onConfirmed?.(title, author || null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel kicker="From the title page" title="Is this right?">
      {call.busy && <Working label="Reading the title page…" />}
      {call.error && <Err>{call.error}</Err>}
      {call.data && (
        <div className="flex gap-4">
          {coverOk ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={readingApi.coverUrl(bookId)} alt="" onError={() => setCoverOk(false)} className="h-36 w-24 shrink-0 rounded-md object-cover shadow-lg" />
          ) : (
            <TypeCover title={title} author={author} />
          )}
          <div className="flex flex-1 flex-col gap-2">
            <label className="flex flex-col gap-1">
              <Kicker>Title</Kicker>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 font-serif text-text focus:border-glow/50 focus:outline-none" />
            </label>
            <label className="flex flex-col gap-1">
              <Kicker>Author</Kicker>
              <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Unknown" className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-text focus:border-glow/50 focus:outline-none" />
            </label>
            {call.data.evidence && <p className="font-mono text-[10px] text-text-3">Found: “{call.data.evidence}”</p>}
            <div className="mt-1">
              <Btn variant={saved ? "ghost" : "primary"} busy={saving} disabled={!title.trim()} onClick={() => void save()}>
                {saved ? (
                  <>
                    <Check size={14} /> Saved
                  </>
                ) : (
                  "Looks right"
                )}
              </Btn>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

/** A typographic cover for books without an image. */
export function TypeCover({ title, author, className }: { title: string; author?: string | null; className?: string }) {
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <div
      className={cn("flex h-36 w-24 shrink-0 flex-col justify-between rounded-md border border-white/10 p-2.5 shadow-lg", className)}
      style={{ background: `linear-gradient(160deg, hsl(${h} 12% 14%), hsl(${h} 8% 6%))` }}
      aria-hidden
    >
      <span className="font-serif text-[13px] leading-tight text-text italic">{title}</span>
      <span className="font-mono text-[8px] tracking-wider text-text-2 uppercase">{author ?? ""}</span>
    </div>
  );
}

// ---------- 1.8 Waking Brain (the thread being spun) ----------

const KIND_COLOR = { person: "var(--people)", place: "var(--places)", question: "var(--threads)" } as const;
const KIND_NAME = { person: "person", place: "place", question: "question" } as const;

/**
 * Import shown as the book's thread being spun: one hairline runs across the chapters the Brain has
 * read; unnamed knots appear on it where people, places and questions first turn up (no names: nothing
 * to spoil). Live counters tick up (labor illusion: the real work, shown). Mount on the Library card
 * of a book being imported, or full-width right after upload. Chapter 1 stays readable throughout.
 */
export function WakingBrain({
  bookId,
  uptoChapter,
  onRead,
  autoStart = true,
}: {
  bookId: string;
  uptoChapter?: number;
  onRead?: () => void;
  autoStart?: boolean;
}) {
  const [p, setP] = useState<BrainProgress | null>(null);
  const [err, setErr] = useState("");
  const reduce = useReducedMotion();

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async (first: boolean) => {
      try {
        const r = first && autoStart ? await readingApi.wakeBrain(bookId, uptoChapter) : await readingApi.brainProgress(bookId);
        if (!alive) return;
        setP(r);
        if (r.status === "building") timer = setTimeout(() => void tick(false), 2000);
      } catch (e) {
        if (alive) setErr(errorText(e));
      }
    };
    void tick(true);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [bookId, uptoChapter, autoStart]);

  const knots = p?.silhouettes ?? [];
  const chapters = Math.max(p?.chapters_total ?? 1, 1);
  const minCh = knots.length ? Math.min(...knots.map((k) => k.chapter)) : 0;
  const spun = p?.fraction ?? 0;
  // Stack knots of the same chapter above/below the thread so they don't overlap.
  const perChapter: Record<number, number> = {};
  return (
    <Panel kicker={p?.status === "building" ? "Spinning the thread" : "The thread"} title={p?.status === "done" ? "The Brain is awake" : "Reading ahead of you"}>
      <div className="relative h-28 w-full" aria-hidden>
        <div className="absolute top-1/2 right-0 left-0 h-px bg-white/[0.08]" />
        <motion.div
          className="absolute top-1/2 left-0 h-px bg-gradient-to-r from-white/30 to-glow"
          style={{ boxShadow: "0 0 8px var(--glow)" }}
          animate={{ width: `${Math.round(spun * 100)}%` }}
          transition={{ duration: reduce ? 0 : 0.8, ease: easeOut }}
        />
        {knots.map((k, i) => {
          const slot = (perChapter[k.chapter] = (perChapter[k.chapter] ?? 0) + 1);
          const x = ((k.chapter - minCh + 0.5) / chapters) * 100;
          const y = 50 + (slot % 2 ? -1 : 1) * Math.ceil(slot / 2) * 9;
          return (
            <motion.span
              key={`${k.kind}-${i}`}
              className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rotate-45 border"
              style={{ left: `${Math.min(x, 98)}%`, top: `${Math.max(8, Math.min(92, y))}%`, borderColor: KIND_COLOR[k.kind], background: "rgba(0,0,0,0.6)" }}
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, delay: reduce ? 0 : (i % 10) * 0.05 }}
              title={KIND_NAME[k.kind]}
            />
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <Stat value={<CountUp value={p?.counts.people ?? 0} />} label="people" color="var(--people)" />
        <Stat value={<CountUp value={p?.counts.places ?? 0} />} label="places" color="var(--places)" />
        <Stat value={<CountUp value={p?.counts.threads ?? 0} />} label="questions" color="var(--threads)" />
        <Stat value={`${p?.chapters_done ?? 0}/${p?.chapters_total ?? "…"}`} label="chapters read" />
      </div>
      {p?.status === "error" && (
        <div className="mt-3">
          <Err>{p.error}</Err>
        </div>
      )}
      {err && (
        <div className="mt-3">
          <Err>{err}</Err>
        </div>
      )}
      {onRead && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Btn variant="primary" onClick={onRead}>
            Start reading now
          </Btn>
          <span className="text-xs text-text-3">The Brain keeps reading ahead of you.</span>
        </div>
      )}
    </Panel>
  );
}

// ---------- 1.6 Mixed-language pages ----------

/**
 * A quiet chip showing the languages on this page (renders only when the page is mixed).
 * Mount in the reader's top chrome; `onLanguages` hands per-passage codes to read-aloud.
 */
export function LanguageMix({
  bookId,
  chapter,
  page,
  onLanguages,
}: {
  bookId: string;
  chapter: number;
  page: number;
  onLanguages?: (byPassageStart: Record<number, string>) => void;
}) {
  const [data, setData] = useState<PageLanguages | null>(null);
  const cb = useRef(onLanguages);
  useEffect(() => {
    cb.current = onLanguages;
  });
  useEffect(() => {
    let alive = true;
    readingApi
      .pageLanguages(bookId, chapter, page)
      .then((d) => {
        if (!alive) return;
        setData(d);
        cb.current?.(Object.fromEntries(d.passages.map((x) => [x.start, x.language])));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [bookId, chapter, page]);
  if (!data) return null;
  const onPage = Array.from(new Set(data.passages.map((x) => x.language)));
  if (onPage.length < 2) return null;
  return (
    <div className="inline-flex items-center gap-1.5" title="Languages detected on this page">
      {onPage.map((l) => (
        <Chip key={l}>{LANG_LABEL[l] ?? l}</Chip>
      ))}
    </div>
  );
}
