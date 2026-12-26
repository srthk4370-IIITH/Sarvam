/**
 * Loose threads: the open loops a reader owns in a book (PRD 4.0 "Pull").
 * - pin: a hmm question the reader pinned (vermilion; gold once the book answers it)
 * - knot: a sealed prediction (envelope)
 * - question: an open question the book itself has raised so far (Brain threads, unresolved)
 * All are cut at the reader's position by the server, so nothing ahead is ever shown.
 */
import { companionApi, type BookContents, type Envelope, type Pin } from "@/lib/api";
import { worldApi } from "@/lib/api-world";

export type LooseThread = {
  id: string;
  kind: "pin" | "knot" | "question";
  text: string;
  /** sentence position where it was raised (if known) */
  position: number | null;
  closed: boolean;
};

export function threadsFrom(pins: Pin[], envelopes: Envelope[], brainThreads: { question: string; chapter: number; position?: number; resolved: boolean }[], book?: BookContents | null): LooseThread[] {
  const out: LooseThread[] = [];
  for (const p of pins)
    out.push({ id: `pin:${p.id}`, kind: "pin", text: p.question, position: p.position ?? null, closed: p.answered });
  for (const e of envelopes)
    out.push({ id: `knot:${e.id}`, kind: "knot", text: e.question, position: e.position ?? null, closed: e.status === "opened" });
  for (const t of brainThreads)
    if (!t.resolved)
      out.push({ id: `q:${t.question}`, kind: "question", text: t.question, position: t.position ?? book?.toc[t.chapter]?.start ?? null, closed: false });
  // the Brain can repeat a question across chapters; keep the first
  const seen = new Set<string>();
  return out.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
}

/** Fetch every loose thread for one book at the reader's position. Failures just drop that kind. */
export async function loadThreads(bookId: string, position: number, book?: BookContents | null): Promise<LooseThread[]> {
  const [pins, envs, brain] = await Promise.all([
    companionApi.pins(bookId, position).catch(() => [] as Pin[]),
    companionApi.envelopes(bookId, position).catch(() => [] as Envelope[]),
    worldApi.brainView(bookId, position).catch(() => null),
  ]);
  return threadsFrom(pins, envs, brain?.threads ?? [], book);
}

/** Where a sentence position falls: chapter and (approximate) page. */
export function locate(book: BookContents, position: number): { chapter: number; page: number } {
  const ch = book.toc.find((c) => position >= c.start && position <= c.end) ?? book.toc[book.toc.length - 1];
  const per = Math.max((ch.end - ch.start + 1) / Math.max(ch.pages, 1), 1);
  return { chapter: ch.index, page: Math.min(ch.pages - 1, Math.max(0, Math.floor((position - ch.start) / per))) };
}
