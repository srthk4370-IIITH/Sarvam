/** 2.7: rolling translation (this page shown, next page fetched quietly) with tap-to-flip and side by side. */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { errorText } from "@/lib/api";
import { readingApi, type CodeSwitchPage } from "@/lib/api-reading";
import { ErrorLine, Ink, cx } from "../kit";

const cache = new Map<string, Promise<CodeSwitchPage>>();
function load(bookId: string, chapter: number, page: number, language: string) {
  const key = `${bookId}:${chapter}:${page}:${language}`;
  let p = cache.get(key);
  if (!p) {
    p = readingApi.codeswitch(bookId, chapter, page, 100, language);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

export function useTranslation(bookId: string, chapter: number, page: number, language: string, enabled = true) {
  const [state, setState] = useState<{ data: CodeSwitchPage | null; error: string }>({ data: null, error: "" });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    setState({ data: null, error: "" });
    if (!enabled) return;
    let alive = true;
    load(bookId, chapter, page, language)
      .then((data) => {
        if (!alive) return;
        setState({ data, error: "" });
        // roll ahead: cached, never shown before the reader gets there
        load(bookId, chapter, page + 1, language).catch(() => {});
      })
      .catch((e) => alive && setState({ data: null, error: errorText(e) }));
    return () => {
      alive = false;
    };
  }, [bookId, chapter, page, language, enabled, tries]);
  return { ...state, loading: enabled && !state.data && !state.error, retry: () => setTries((t) => t + 1) };
}

export function TranslatedText({ bookId, chapter, page, language, parallel }: { bookId: string; chapter: number; page: number; language: string; parallel?: boolean }) {
  const t = useTranslation(bookId, chapter, page, language);
  const [flipped, setFlipped] = useState<number | null>(null);
  if (t.loading) return <Ink label="translating this page…" />;
  if (t.error) return <ErrorLine onRetry={t.retry}>{t.error}</ErrorLine>;
  return (
    <div className="space-y-4">
      {t.data?.passages.map((p, i) => {
        const translated = p.segments.map((s) => s.text).join(" ");
        const original = p.segments.map((s) => s.original ?? s.text).join(" ");
        const back = flipped === p.start;
        return (
          <motion.div key={p.start} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className={cx(parallel && "grid grid-cols-2 gap-4 border-b border-line pb-4")}>
            {parallel && <p className="font-serif text-[15px] leading-relaxed text-ivory-3">{original}</p>}
            <button type="button" onClick={() => !parallel && setFlipped(back ? null : p.start)} className="block w-full text-left" title={parallel ? undefined : "Tap to flip"}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={back ? "o" : "t"}
                  initial={{ rotateX: -70, opacity: 0 }}
                  animate={{ rotateX: 0, opacity: 1 }}
                  exit={{ rotateX: 70, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className={cx("block font-serif leading-relaxed", parallel ? "text-[15px] text-ivory" : "text-[17px]", back ? "text-ivory-3" : "text-ivory")}
                >
                  {back ? original : translated}
                </motion.span>
              </AnimatePresence>
            </button>
          </motion.div>
        );
      })}
    </div>
  );
}
