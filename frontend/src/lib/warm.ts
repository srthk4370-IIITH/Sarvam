/** Start loading a screen when the reader shows they want it: pressing, hovering or focusing its link. */
import { api } from "@/lib/api";
import { local } from "@/lib/local";
import { openPage, warmPages } from "@/lib/pages";

export const screens = {
  today: () => import("@/pages/Today"),
  library: () => import("@/pages/Library"),
  you: () => import("@/pages/You"),
  book: () => import("@/pages/BookPage"),
  reader: () => import("@/reader/ReaderPage"),
  community: () => import("@/social/Community"),
  chats: () => import("@/social/Chats"),
};

/** The contents and the page they would open on. */
export async function warmBook(id: string) {
  const book = await api.book(id);
  const spot = local.spot(id);
  const chapter = spot && spot.chapter < book.toc.length ? spot.chapter : book.toc.length > 1 ? 1 : 0;
  const page = spot ? Math.min(spot.page, Math.max(book.toc[chapter].pages - 1, 0)) : 0;
  await openPage(id, chapter, page);
  warmPages(id, book, chapter, page);
}

const done = new Set<string>();

function warm(path: string) {
  const [, first = "", second] = path.split("/");
  const load =
    first === "read" ? screens.reader : first === "" ? screens.today : first === "library" ? screens.library : first === "you" ? screens.you
    : first === "book" ? screens.book : first === "community" ? screens.community : first === "chats" ? screens.chats : null;
  void load?.().catch(() => {});
  if (first === "read" && second && !done.has(second)) {
    done.add(second);
    setTimeout(() => done.delete(second), 30_000);
    void warmBook(second).catch(() => {});
  }
}

export function warmOnIntent() {
  const on = (e: Event) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (a && a.origin === location.origin) warm(a.pathname);
  };
  for (const type of ["pointerover", "pointerdown", "focusin"]) addEventListener(type, on, { passive: true });
}
