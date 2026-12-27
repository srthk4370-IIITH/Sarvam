import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { companionApi, errorText, type ExportJob } from "@/lib/api";
import { Button, Choice, Empty, ErrorLine, Ink } from "../kit";
import type { FeatureProps } from "../types";
import { LangPick } from "./lib";

/** 1.13: the book as EPUB or PDF, original or translated, for private use. */
export default function ExportBook({ bookId, book }: FeatureProps) {
  const [lang, setLang] = useState(book?.language ?? "en-IN");
  const [format, setFormat] = useState<"epub" | "pdf">("epub");
  const [job, setJob] = useState<(ExportJob & { id: string }) | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const done = !!job && /done|ready|complete/i.test(job.status);
  const failed = !!job && /error|fail/i.test(job.status);
  useEffect(() => {
    if (!job || done || failed) return;
    const t = setTimeout(() => {
      companionApi.exportStatus(job.id).then((s) => setJob({ ...s, id: job.id })).catch((e) => (setError(errorText(e)), setJob(null)));
    }, 2000);
    return () => clearTimeout(t);
  }, [job, done, failed]);
  if (!bookId) return <Empty>Open a book to take a copy of it with you.</Empty>;
  const start = async () => {
    setError("");
    setStarting(true);
    try {
      const { job_id } = await companionApi.exportBook(bookId, lang, format);
      setJob({ id: job_id, status: "queued" });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setStarting(false);
    }
  };
  const p = job?.progress;
  return (
    <div className="space-y-4">
      <LangPick value={lang} onChange={(v) => (setLang(v), setJob(null))} label="In" />
      <Choice id="export" value={format} onChange={(v) => (setFormat(v), setJob(null))} options={[{ id: "epub", label: "EPUB" }, { id: "pdf", label: "PDF" }]} />
      {!job && <Button tone="wax" disabled={starting} onClick={() => void start()}>Make my copy</Button>}
      {job && !done && !failed && <Ink label={`binding your copy${p ? ` · ${Math.round(p <= 1 ? p * 100 : p)}%` : ""}…`} />}
      {done && (
        <a href={companionApi.exportUrl(job.id)} className="inline-flex items-center gap-2 rounded-full bg-maroon px-4 py-2 text-sm text-ivory">
          <Download size={14} /> Download
        </a>
      )}
      {(failed || error) && <ErrorLine onRetry={() => void start()}>{error || job?.error || job?.detail || "The export did not finish."}</ErrorLine>}
      <p className="text-xs text-ivory-3">For your own private reading.</p>
    </div>
  );
}
