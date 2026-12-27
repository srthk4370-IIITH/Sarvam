import { useEffect, useState } from "react";
import { readingApi } from "@/lib/api-reading";

/** 1.12: minutes to the chapter's end for the footer: the same number This sitting shows. */
export function BiteMeter({ bookId, position }: { bookId: string; position: number }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => readingApi.progress(bookId, position).then((r) => alive && setLeft(r.chapter.minutes_left)).catch(() => {}), 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [bookId, position]);
  if (left === null || left <= 0.3) return null;
  return <span className="readout text-[10px]">{Math.max(1, Math.round(left))} MIN TO THE CHAPTER'S END</span>;
}
