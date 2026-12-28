/** What a screen last showed, kept in memory and IndexedDB per account, so it paints at once the next
 *  time and refreshes quietly (stale while revalidate). One request per key at a time. Cleared at
 *  sign-out (social/auth.ts). Nothing here is the source of truth: every use asks the server again. */
import { identityHeaders } from "@/lib/api-you";

const MEMORY_MAX = 300;
const STORED_MAX = 400;
const STORE = "q";

type Row = { v: unknown; at: number };
const memory = new Map<string, unknown>();
const flying = new Map<string, Promise<unknown>>();
let account: string | null = null;
let epoch = 0; // bumped on clear, so a late reply is not written back

/** The signed-in account, or null (then nothing is cached). */
async function who(): Promise<string | null> {
  const auth = (await identityHeaders()).get("Authorization");
  if (!auth) return (account = null);
  if (auth.startsWith("Bearer ")) {
    try {
      account = String(JSON.parse(atob(auth.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub);
      return account;
    } catch {
      return (account = null);
    }
  }
  let h = 0;
  for (const c of auth) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (account = `demo${h}`);
}

let db: Promise<IDBDatabase | null> | null = null;
const open = () =>
  (db ??= new Promise((done) => {
    try {
      const r = indexedDB.open("bb-cache", 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE).createIndex("at", "at");
      r.onsuccess = () => done(r.result);
      r.onerror = () => done(null);
    } catch {
      done(null);
    }
  }));

async function store(mode: IDBTransactionMode) {
  return (await open())?.transaction(STORE, mode).objectStore(STORE) ?? null;
}

function remember(key: string, v: unknown) {
  memory.delete(key);
  memory.set(key, v);
  if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value!);
}

let writes = 0;
async function persist(key: string, v: unknown) {
  const s = await store("readwrite");
  if (!s) return;
  s.put({ v, at: Date.now() } satisfies Row, key);
  if (++writes % 50) return;
  const count = s.count();
  count.onsuccess = () => {
    let extra = count.result - STORED_MAX;
    if (extra <= 0) return;
    const cursor = s.index("at").openCursor(); // oldest first
    cursor.onsuccess = () => {
      if (!cursor.result || extra-- <= 0) return;
      cursor.result.delete();
      cursor.result.continue();
    };
  };
}

/** What memory holds for the current account, at once. */
export function peek<T>(key: string): T | undefined {
  return account ? (memory.get(`${account}|${key}`) as T | undefined) : undefined;
}

async function read<T>(full: string): Promise<T | undefined> {
  if (memory.has(full)) return memory.get(full) as T;
  const s = await store("readonly");
  if (!s) return undefined;
  return new Promise((done) => {
    const r = s.get(full);
    r.onsuccess = () => {
      const v = (r.result as Row | undefined)?.v as T | undefined;
      if (v !== undefined) remember(full, v);
      done(v);
    };
    r.onerror = () => done(undefined);
  });
}

/** The kept copy, from memory or this device. */
export async function stored<T>(key: string): Promise<T | undefined> {
  const uid = await who();
  return uid ? read<T>(`${uid}|${key}`) : undefined;
}

export async function put(key: string, v: unknown) {
  const uid = await who();
  if (!uid) return;
  remember(`${uid}|${key}`, v);
  await persist(`${uid}|${key}`, v);
}

async function drop(full: string) {
  memory.delete(full);
  (await store("readwrite"))?.delete(full);
}

/** Fetch and keep; callers asking while it is on its way share the one request. */
export async function fresh<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const uid = await who();
  if (!uid) return fetcher();
  const full = `${uid}|${key}`;
  const going = flying.get(full);
  if (going) return going as Promise<T>;
  const at = epoch;
  const p = fetcher()
    .then((v) => {
      if (at === epoch) {
        remember(full, v);
        void persist(full, v);
      }
      return v;
    })
    .catch((e) => {
      // gone, or no longer yours: don't show it again
      if ([401, 403, 404].includes((e as { status?: number }).status ?? 0)) void drop(full);
      throw e;
    })
    .finally(() => flying.delete(full));
  flying.set(full, p);
  return p;
}

/** The kept copy if there is one (refreshing behind it), else the server's. */
export async function cached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const uid = await who();
  const held = uid ? await read<T>(`${uid}|${key}`) : undefined;
  if (held === undefined) return fresh(key, fetcher);
  void fresh(key, fetcher).catch(() => {});
  return held;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Hand over the kept copy, then the server's if it differs. An error is reported only when there was
 *  nothing to show. Returns a cancel for effects. */
export function swr<T>(key: string, fetcher: () => Promise<T>, onData: (v: T) => void, onError?: (e: unknown) => void): () => void {
  let off = false;
  void (async () => {
    const uid = await who();
    const held = uid ? await read<T>(`${uid}|${key}`) : undefined;
    if (held !== undefined && !off) onData(held);
    try {
      const v = await fresh(key, fetcher);
      if (!off && (held === undefined || !same(held, v))) onData(v);
    } catch (e) {
      const gone = [401, 403, 404].includes((e as { status?: number }).status ?? 0);
      if (!off && (held === undefined || gone)) onError?.(e);
    }
  })();
  return () => {
    off = true;
  };
}

export function clearCache() {
  epoch++;
  account = null;
  memory.clear();
  flying.clear();
  // the offline packs are the reader's too
  if (typeof caches !== "undefined") void caches.keys().then((ks) => ks.filter((k) => k.startsWith("commute-")).forEach((k) => caches.delete(k)));
  void store("readwrite").then((s) => s?.clear());
}
