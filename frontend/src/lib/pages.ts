/** Reader pages held before they are needed: the previous one, the next two, and near a chapter's end the
 *  first of the next. Fetched in one batch that does not count as reading. */
import { api, request, type BookContents, type Page } from "@/lib/api";
import { cached, fresh, peek, put } from "@/lib/cache";

export const pageKey = (id: string, chapter: number, page: number) => `page:${id}:${chapter}:${page}`;
export const heldPage = (id: string, chapter: number, page: number) => peek<Page>(pageKey(id, chapter, page));

/** The kept page if there is one, else the server's. */
export const openPage = (id: string, chapter: number, page: number) => cached(pageKey(id, chapter, page), () => api.page(id, chapter, page));
/** One page from the server (this is what counts as reading it there). */
export const freshPage = (id: string, chapter: number, page: number) => fresh(pageKey(id, chapter, page), () => api.page(id, chapter, page));

const asking = new Set<string>();

export function warmPages(id: string, book: BookContents, chapter: number, page: number) {
  const pages = (c: number) => book.toc[c]?.pages ?? 0;
  const near: [number, number][] = [];
  const nearEnd = page >= pages(chapter) - 2;
  let c = chapter,
    p = page;
  for (let i = 0; i < (nearEnd ? 4 : 2); i++) {
    if (++p >= pages(c)) {
      c++;
      p = 0;
    }
    if (c >= book.toc.length) break;
    near.push([c, p]);
  }
  const before: [number, number] | null = page > 0 ? [chapter, page - 1] : chapter > 0 && pages(chapter - 1) ? [chapter - 1, pages(chapter - 1) - 1] : null;
  const want = [...(before ? [before] : []), [chapter, page] as [number, number], ...near];
  const missing = want.filter(([c, p]) => !heldPage(id, c, p));
  if (!missing.length) return;
  const [fc, fp] = missing[0];
  const last = missing[missing.length - 1];
  const count = want.indexOf(last) - want.findIndex(([c, p]) => c === fc && p === fp) + 1;
  const url = `/books/${id}/pages?from_chapter=${fc}&from_page=${fp}&count=${Math.min(count, 8)}`;
  if (asking.has(url)) return;
  asking.add(url);
  void request<{ pages: Page[] }>(url)
    .then((r) => Promise.all(r.pages.map((x) => put(pageKey(id, x.chapter, x.page), x))))
    .catch(() => {})
    .finally(() => asking.delete(url));
}

