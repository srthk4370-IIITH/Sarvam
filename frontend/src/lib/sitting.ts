/**
 * Compose "your next sitting" (Today): pages to the nearest breath mark that fits the time.
 * Page length is estimated from the table of contents (sentences per page) at ~18 words per
 * sentence and ~230 words per minute reading (listening ~150 wpm).
 */
import type { BookContents } from "@/lib/api";

export type SittingPlan = {
  pages: number;
  minutes: number;
  endsAtChapterEnd: boolean;
  stop: { chapter: number; page: number };
  start: { chapter: number; page: number };
  label: string;
};

const WORDS_PER_SENTENCE = 18;

export function pageMinutes(book: BookContents, chapter: number, wpm: number) {
  const c = book.toc[chapter];
  if (!c) return 1;
  const sentencesPerPage = (c.end - c.start + 1) / Math.max(c.pages, 1);
  return (sentencesPerPage * WORDS_PER_SENTENCE) / wpm;
}

export function planSitting(
  book: BookContents,
  from: { chapter: number; page: number },
  budgetMin: number,
  mode: "read" | "listen" = "read",
): SittingPlan {
  const wpm = mode === "listen" ? 150 : 230;
  // resting on a chapter's last page means that chapter is done: plan from the next one
  const done = from.page > 0 && from.page >= (book.toc[from.chapter]?.pages ?? 0) - 1 && from.chapter + 1 < book.toc.length;
  const first = done ? from.chapter + 1 : from.chapter;
  let ch = first;
  let pg = done ? 0 : from.page;
  let used = 0;
  let pages = 0;
  let lastFit: { chapter: number; page: number; minutes: number; pages: number } | null = null;
  // walk page by page; remember the last chapter end that still fits (the preferred breath mark)
  while (ch < book.toc.length) {
    const m = pageMinutes(book, ch, wpm);
    if (used + m > budgetMin * 1.1 && pages > 0) break;
    used += m;
    pages++;
    const isEnd = pg >= book.toc[ch].pages - 1;
    if (isEnd) lastFit = { chapter: ch, page: pg, minutes: used, pages };
    if (isEnd) {
      ch++;
      pg = 0;
    } else pg++;
    if (pages > 400) break;
  }
  if (lastFit && lastFit.minutes >= budgetMin * 0.45) {
    return {
      pages: lastFit.pages,
      minutes: Math.max(1, Math.round(lastFit.minutes)),
      endsAtChapterEnd: true,
      start: from,
      stop: { chapter: lastFit.chapter, page: lastFit.page },
      label: `${lastFit.pages} page${lastFit.pages === 1 ? "" : "s"} · ends at the chapter's end · ~${Math.max(1, Math.round(lastFit.minutes))} min`,
    };
  }
  // no chapter end fits: stop where the time runs out
  const stopPage = Math.max(pg - 1, 0);
  const stop = pg === 0 && ch > first ? { chapter: ch - 1, page: book.toc[ch - 1].pages - 1 } : { chapter: ch, page: stopPage };
  return {
    pages,
    minutes: Math.max(1, Math.round(used)),
    endsAtChapterEnd: false,
    start: from,
    stop,
    label: `${pages} page${pages === 1 ? "" : "s"} · stops mid-chapter · ~${Math.max(1, Math.round(used))} min`,
  };
}
