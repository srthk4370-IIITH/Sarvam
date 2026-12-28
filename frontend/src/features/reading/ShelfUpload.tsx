import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { readingApi, sha256Hex, type ShelfResult } from "@/lib/api-reading";
import { Button, Card, ErrorLine, Ink, Kicker, Reveal } from "../kit";
import { langName } from "./lib";

/** 1.9: hash first; a book already on the shelf opens instantly. */
export function ShelfUpload({ language = "en-IN", onOpen, onAdded }: { language?: string; onOpen: (bookId: string) => void; onAdded?: (bookId: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<"idle" | "checking" | "reading">("idle");
  const [result, setResult] = useState<ShelfResult | null>(null);
  const [error, setError] = useState("");
  const go = async (f: File) => {
    setError("");
    setResult(null);
    try {
      setStage("checking");
      // hashing needs a secure context; without it, go straight to upload (the server checks again)
      const known = crypto.subtle ? await readingApi.shelfCheck(await sha256Hex(f)) : null;
      if (known?.duplicate && known.book) setResult({ duplicate: true, book: known.book, reason: "same_file", similarity: 1 });
      else {
        setStage("reading");
        const r = await readingApi.smartUpload(f, language);
        setResult(r);
        if (!r.duplicate) onAdded?.(r.book.id);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setStage("idle");
    }
  };
  return (
    <div className="space-y-3">
      <input ref={input} hidden type="file" accept=".pdf,.epub,.txt,.md,image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void go(f); }} />
      {stage === "idle" ? (
        <button onClick={() => input.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line-2 py-6 text-sm text-ivory-2 hover:border-maroon-3/60 hover:text-ivory">
          <FileUp size={17} /> PDF, EPUB, TXT or a page photo
        </button>
      ) : (
        <Ink label={stage === "checking" ? "checking your shelf…" : "reading the book…"} />
      )}
      {result && (
        <Reveal show>
          <Card tone="yours">
            <Kicker>{result.duplicate ? (result.reason === "same_text" ? "ALREADY ON YOUR SHELF · ANOTHER EDITION" : "ALREADY ON YOUR SHELF") : "ADDED"}</Kicker>
            <p className="mt-1 font-serif text-xl text-ivory">{result.book.title}</p>
            {result.book.author && <p className="text-sm text-ivory-2">{result.book.author}</p>}
            {!result.duplicate && result.languages?.mixed && (
              <p className="readout mt-1 text-[10px]">MIXED: {Object.entries(result.languages?.mix ?? {}).map(([k, v]) => `${langName(k)} ${Math.round(v * 100)}%`).join(" · ")}</p>
            )}
            <div className="mt-2">
              <Button tone="wax" onClick={() => onOpen(result.book.id)}>Open it</Button>
            </div>
          </Card>
        </Reveal>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}
