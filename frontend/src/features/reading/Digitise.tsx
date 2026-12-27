import { motion } from "motion/react";
import { Check, ImagePlus, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { readingApi, type DigitiseJob, type PageReport } from "@/lib/api-reading";
import { Count } from "@/ui/fx";
import { Button, ErrorLine, Field, Kicker, cx } from "../kit";
import { softSpring } from "@/ui/kit";

/** 1.10: every page as a tile; unreadable ones retake in one tap. */
export function PageGrid({ report, onRetake }: { report: PageReport; onRetake?: (index: number) => void }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-ivory-2">{report.summary}</p>
      <ul className="grid grid-cols-6 gap-1.5">
        {report.pages.map((p) => {
          const retake = p.status === "unreadable" || (p.issues ?? []).some((i) => i.severity === "retake");
          return (
            <li key={p.index}>
              <button disabled={!retake || !onRetake} onClick={() => onRetake?.(p.index)} title={p.message ?? p.issues?.map((i) => i.message).join(" ") ?? ""} className={cx("flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 rounded-md border font-mono text-[10px]", retake ? "border-maroon-3/60 bg-maroon/15 text-ivory" : "border-line text-ivory-3")}>
                {p.status === "ok" ? <Check size={12} /> : retake ? <RotateCcw size={12} /> : <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ivory-3" />}p{p.index + 1}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 1.5: batch-snap pages (or a scanned PDF) into an e-book. */
export function DigitiseFlow({ language = "en-IN", onDone }: { language?: string; onDone: (bookId: string) => void }) {
  const pick = useRef<HTMLInputElement>(null);
  const redo = useRef<HTMLInputElement>(null);
  const redoIndex = useRef<number | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [job, setJob] = useState<DigitiseJob | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!job || job.status !== "reading") return;
    const t = setTimeout(() => {
      // a new object on failure too, so polling carries on
      readingApi.digitiseStatus(job.id).then((j) => (setError(""), setJob(j))).catch((e) => (setError(errorText(e)), setJob({ ...job })));
    }, 2500);
    return () => clearTimeout(t);
  }, [job]);
  const act = async (fn: () => Promise<DigitiseJob>) => {
    setBusy(true);
    setError("");
    try {
      setJob(await fn());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <input ref={pick} hidden type="file" accept="image/*,application/pdf" multiple onChange={(e) => { const next = Array.from(e.target.files ?? []); e.target.value = ""; setFiles((f) => [...f, ...next]); }} />
      <input ref={redo} hidden type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; const i = redoIndex.current; if (f && job && i !== null) void act(() => readingApi.retake(job.id, i, f, f.name)); }} />
      {!job ? (
        <>
          <button onClick={() => pick.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line-2 py-6 text-sm text-ivory-2 hover:border-maroon-3/60 hover:text-ivory">
            <ImagePlus size={17} /> Add page photos in order, or a scanned PDF
          </button>
          {files.length > 0 && (
            <>
              <ol className="flex flex-wrap gap-1.5">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="readout flex items-center gap-1.5 rounded-full border border-line-2 px-2 py-1 text-[10px]">
                    {i + 1}. {f.name.slice(0, 18)}
                    <button aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={11} /></button>
                  </li>
                ))}
              </ol>
              <Field value={title} onChange={setTitle} placeholder="Title (optional, the title page is read)" />
              <Button tone="wax" disabled={busy} onClick={() => void act(() => readingApi.digitise(files, title, language))}>
                {busy ? "Sending…" : `Read ${files.length} file${files.length === 1 ? "" : "s"} with Sarvam Vision`}
              </Button>
            </>
          )}
        </>
      ) : (
        <>
          <Kicker>{job.status === "reading" ? "SARVAM VISION IS READING" : job.status.toUpperCase()}</Kicker>
          <p className="font-mono text-2xl text-ivory"><Count value={job.done} />/{job.total} <span className="text-xs text-ivory-3">pages</span></p>
          <div className="h-1 overflow-hidden rounded-full bg-white/10">
            <motion.div className="h-full bg-ivory-2" animate={{ width: `${Math.round((job.done / Math.max(job.total, 1)) * 100)}%` }} transition={softSpring} />
          </div>
          <PageGrid report={job.report} onRetake={(i) => ((redoIndex.current = i), redo.current?.click())} />
          {job.status === "error" && <ErrorLine>{job.error}</ErrorLine>}
          {job.status === "done" && job.book_id && <Button tone="wax" onClick={() => onDone(job.book_id!)}>Continue</Button>}
        </>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}
