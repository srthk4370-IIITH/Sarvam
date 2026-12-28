/** One shared copy of the reader's favourites: fetched once, updated optimistically. */
import { useEffect, useSyncExternalStore } from "react";
import { forYouApi, loadError, type Favourite, type FavouriteInput, type Work } from "@/lib/api-foryou";
import { studyApi } from "@/lib/api-study";

type State = { items: Favourite[] | null; works: Record<string, Work>; error: string };
let state: State = { items: null, works: {}, error: "" };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const busy = new Set<string>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const same = (a: { kind: string; ref: string }, b: { kind: string; ref: string }) => a.kind === b.kind && a.ref === b.ref;

export function loadFavourites(force = false): Promise<void> {
  if (loading && !force) return loading;
  set({ error: "" });
  loading = forYouApi
    .favourites()
    .then((r) => set({ items: r.favourites ?? [], works: Object.fromEntries((r.by_work ?? []).map((g) => [g.work.work_id, g.work])) }))
    .catch((e) => {
      loading = null;
      set({ error: loadError(e, "Your favourites didn't load.") });
    });
  return loading;
}

export function useFavourites() {
  const s = useSyncExternalStore(subscribe, () => state);
  useEffect(() => void loadFavourites(), []);
  return s;
}

/** A line kept from the page also sits in the book's Morning line list: un-keeping takes it out of both. */
async function dropKeptLine(bookId: string, ref: string) {
  const { lines } = await studyApi.anthology(bookId).catch(() => ({ lines: [] }));
  await Promise.all(lines.filter((l) => `${bookId}:${l.position}` === ref).map((l) => studyApi.deleteLine(bookId, l.id).catch(() => {})));
}

/** Add or remove; the heart moves at once and moves back if the server says no. */
export async function toggleFavourite(input: FavouriteInput): Promise<void> {
  const key = `${input.kind}:${input.ref}`;
  if (busy.has(key)) return;
  busy.add(key);
  try {
    await loadFavourites();
    const before = state.items ?? [];
    const had = before.find((f) => same(f, input));
    if (had) {
      set({ items: before.filter((f) => f !== had) });
      try {
        await forYouApi.removeFavourite(had.id);
        if (had.kind === "line" && had.book_id) void dropKeptLine(had.book_id, had.ref);
      } catch (e) {
        set({ items: [had, ...(state.items ?? [])] });
        throw e;
      }
    } else {
      const temp: Favourite = { ...input, id: `temp:${key}`, at: Date.now() / 1000 };
      set({ items: [temp, ...before] });
      try {
        const saved = await forYouApi.addFavourite(input);
        set({ items: (state.items ?? []).map((f) => (f.id === temp.id ? saved : f)) });
      } catch (e) {
        set({ items: (state.items ?? []).filter((f) => f.id !== temp.id) });
        throw e;
      }
    }
  } finally {
    busy.delete(key);
  }
}
