import { useEffect, useRef } from "react";
import { readingApi } from "@/lib/api-reading";
import { Empty, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { langName } from "./lib";

/** 1.6: the languages detected on this page, per passage. `onLanguages` hands codes to read-aloud. */
export function LanguageMix({ bookId, chapter, page, quiet, onLanguages }: { bookId: string; chapter: number; page: number; quiet?: boolean; onLanguages?: (byStart: Record<number, string>) => void }) {
  const state = useLoad(() => readingApi.pageLanguages(bookId, chapter, page), [bookId, chapter, page]);
  const cb = useRef(onLanguages);
  cb.current = onLanguages;
  useEffect(() => {
    if (state.data) cb.current?.(Object.fromEntries(state.data.passages.map((p) => [p.start, p.language])));
  }, [state.data]);
  const on = [...new Set(state.data?.passages.map((p) => p.language) ?? [])];
  const chips = on.map((l) => <span key={l} className="readout rounded-full border border-line-2 px-2 py-1 text-[10px]">{langName(l)}</span>);
  if (quiet) return on.length > 1 ? <span className="inline-flex gap-1" title="Languages on this page">{chips}</span> : null;
  return (
    <Loaded state={state} label="listening for languages…">
      {(d) => (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">{chips}</div>
          <p className="readout text-[10px]">WHOLE BOOK: {Object.entries(d.book_mix ?? {}).map(([k, v]) => `${langName(k)} ${Math.round(v * 100)}%`).join(" · ")}</p>
        </div>
      )}
    </Loaded>
  );
}

export default function PageLanguages({ bookId, chapter, page }: FeatureProps) {
  if (!bookId) return <Empty>Open a book to see which languages share its pages.</Empty>;
  return <LanguageMix bookId={bookId} chapter={chapter} page={page} />;
}
