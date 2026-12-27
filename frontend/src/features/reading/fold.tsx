/** 2.18 for the reader: fold labels for a page, and a passage that shows as a stub but always opens. */
import { ChevronRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { readingApi, type FoldPage } from "@/lib/api-reading";

export const FOLD_CHANGED = "bb:fold-changed";

export function useFold(bookId: string, chapter: number, page: number) {
  const [data, setData] = useState<FoldPage | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(FOLD_CHANGED, bump);
    return () => window.removeEventListener(FOLD_CHANGED, bump);
  }, []);
  useEffect(() => {
    let alive = true;
    setData(null);
    readingApi.fold(bookId, chapter, page).then((d) => alive && setData(d)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [bookId, chapter, page, version]);
  return { data, get: (start: number) => (data?.enabled ? data.passages.find((p) => p.start === start) : undefined) };
}

export function FoldablePassage({ fold, children }: { fold?: { fold: boolean; label: string | null; seconds: number }; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!fold?.fold || open) return <>{children}</>;
  return (
    <button onClick={() => setOpen(true)} aria-label={`Folded: ${fold.label}. Tap to read in full`} className="readout my-2 flex w-full items-center gap-2 border-y border-dashed border-line-2 py-2 text-left hover:text-ivory">
      <ChevronRight size={12} /> {fold.label} · {fold.seconds} s
    </button>
  );
}
