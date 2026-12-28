import { Loading } from "@/ui/Slow";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Play, Plus, Search, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { errorText } from "@/lib/api";
import { CATEGORY_LABELS, LANGUAGE_LABELS, catalogueApi, type CatalogueBook, type Category, type SuggestedReader } from "@/lib/api-catalogue";
import { social } from "@/lib/api-social";
import { Cameo } from "@/reader/People";
import { LitCover } from "@/ui/LitCover";
import { Rail } from "@/shelf/Rail";
import { Button, ErrorLine, Ink, cx, spring } from "@/ui/kit";
import { Reels } from "@/foryou/Reels";
import { demoSession } from "@/social/auth";

// Adding a book takes a while; it carries on if the reader switches tabs or searches again.
type Adding = { busy?: boolean; id?: string; error?: string };
let adding: Record<number, Adding> = {};
const watchers = new Set<() => void>();
const setAdding = (gid: number, st: Adding) => {
  adding = { ...adding, [gid]: st };
  watchers.forEach((f) => f());
};
const useAdding = (gid: number) =>
  useSyncExternalStore(
    (f) => (watchers.add(f), () => void watchers.delete(f)),
    () => adding[gid],
  );

async function addBook(gid: number) {
  setAdding(gid, { busy: true });
  try {
    setAdding(gid, { id: (await catalogueApi.add(gid)).id });
  } catch (e) {
    setAdding(gid, { error: errorText(e, "Couldn't add this book.") });
  }
}

function BookCard({ b, why = true, className = "w-44 shrink-0 snap-start" }: { b: CatalogueBook; why?: boolean; className?: string }) {
  const nav = useNavigate();
  const st = useAdding(b.gutenberg_id);
  const id = st?.id ?? b.book_id;
  return (
    <motion.article layout initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={spring} whileHover={{ y: -6 }} className={cx("flex min-w-0 flex-col", className)}>
      {/* the cover is an object in the room; the photo and the full description live on the book's page */}
      <button type="button" onClick={() => nav(`/book/${b.gutenberg_id}`)} aria-label={`About ${b.title}`} className="block h-64 w-full">
        <LitCover title={b.title} author={b.author} category={b.category} className="h-full w-full" />
      </button>
      {b.category && <span className="readout mt-3 self-start rounded-full border border-maroon-3/40 px-2 py-0.5 text-[8.5px] text-maroon-3 uppercase">{CATEGORY_LABELS[b.category]}</span>}
      <button onClick={() => nav(`/book/${b.gutenberg_id}`)} className="mt-2 text-left"><h4 className="line-clamp-2 font-serif text-[16px] leading-tight text-ivory hover:text-maroon-3" title={b.title}>{b.title}</h4></button>
      {b.author && <p className="truncate text-xs text-ivory-3">{b.author}</p>}
      {why && b.why && <p className="mt-1.5 line-clamp-3 font-serif text-[13px] leading-snug text-ivory-2 italic">{b.why}</p>}
      <div className="mt-auto pt-3">
        {id ? (
          <button onClick={() => nav(`/read/${id}`)} className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-maroon px-3 py-1.5 text-sm text-ivory hover:bg-maroon-2">
            {st?.id && <Check size={13} />} Open <ArrowRight size={13} />
          </button>
        ) : (
          <button onClick={() => void addBook(b.gutenberg_id)} disabled={st?.busy} className="relative inline-flex w-full items-center justify-center gap-1.5 overflow-hidden rounded-full border border-line-2 px-3 py-1.5 text-sm text-ivory hover:border-maroon-3 disabled:text-ivory-2">
            {st?.busy && <motion.span aria-hidden className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-maroon/60 to-transparent" initial={{ left: "-50%" }} animate={{ left: "100%" }} transition={{ duration: 1.3, repeat: Infinity, ease: "linear" }} />}
            <span className="relative inline-flex items-center gap-1.5">{st?.busy ? "Fetching the book…" : <><Plus size={13} /> Add to shelf</>}</span>
          </button>
        )}
        {st?.error && <p role="alert" className="mt-1.5 text-xs text-maroon-3">{st.error}</p>}
      </div>
    </motion.article>
  );
}

const Shelf = ({ books, why = true }: { books: CatalogueBook[]; why?: boolean }) => (
  <Rail className="-mx-1 snap-x gap-5 px-1 pt-1 pb-4 sm:mx-11">
    {books.map((b) => (
      <BookCard key={b.gutenberg_id} b={b} why={why} />
    ))}
  </Rail>
);

type Results = { books: CatalogueBook[]; total: number; next: string | null };

/** One search over the whole catalogue: the box, its filters, and results that load more on scroll.
 * Used at the top of the Library (with the reader's own shelf first) and inside "Worth reading". */
function CatalogueSearch({ label, shelf = [], children }: { label: string; shelf?: { id: string; title: string; author: string | null }[]; children?: ReactNode }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | null>(null);
  const [lang, setLang] = useState("");
  // the answer, tagged with the search it belongs to: an older one is simply not shown
  const [got, setGot] = useState<{ key: string; res?: Results; err?: string } | null>(null);
  const [tries, setTries] = useState(0);
  const active = q.trim().length >= 2 || cat !== null || lang !== "";
  const needle = q.trim().toLowerCase();
  const mine = needle.length >= 2 ? shelf.filter((b) => `${b.title} ${b.author ?? ""}`.toLowerCase().includes(needle)).slice(0, 6) : [];
  const key = JSON.stringify([q.trim(), cat, lang, tries]);
  const now = active && got?.key === key ? got : null;
  const res = now?.res;
  const err = now?.err;
  const busy = active && !now;
  useEffect(() => {
    if (!active) return;
    let stale = false;
    const timer = setTimeout(() => {
      catalogueApi
        .search(q.trim(), cat, lang)
        .then((r) => !stale && setGot({ key, res: { books: r.books, total: r.total, next: r.next_cursor } }))
        .catch((e) => !stale && setGot({ key, err: errorText(e, "The search didn't go through.") }));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [key, active]);
  // the end of the list coming into view fetches the next 24
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || !res?.next) return;
    let asked = false;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || asked) return;
        asked = true;
        catalogueApi
          .search(q.trim(), cat, lang, res.next!)
          .then((r) => setGot((g) => (g?.key === key && g.res ? { key, res: { books: [...g.res.books, ...r.books], total: r.total, next: r.next_cursor } } : g)))
          .catch(() => (asked = false));
      },
      { rootMargin: "400px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [res, key]);
  return (
    <div className="mt-6">
      <div className="flex items-center gap-2 rounded-full border border-line-2 bg-room-2/60 px-4 py-2 focus-within:border-maroon-3">
        <Search size={15} className="text-ivory-3" />
        <input value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder="Find a book by title, author or subject" aria-label={label} className="min-w-0 flex-1 bg-transparent text-sm text-ivory placeholder:text-ivory-3 focus:outline-none" />
        {(q || cat || lang) && (
          <button onClick={() => { setQ(""); setCat(null); setLang(""); }} aria-label="Clear search" className="text-ivory-3 hover:text-ivory">
            <X size={15} />
          </button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
          <button key={c} aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)} className={cx("rounded-full border px-3 py-1 text-xs max-sm:min-h-10", cat === c ? "border-maroon bg-maroon text-ivory" : "border-line text-ivory-3 hover:text-ivory")}>
            {CATEGORY_LABELS[c]}
          </button>
        ))}
        <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language" className={cx("rounded-full border bg-room-2 px-3 py-1 text-xs max-sm:min-h-10", lang ? "border-maroon text-ivory" : "border-line text-ivory-3")}>
          <option value="">Any language</option>
          {Object.entries(LANGUAGE_LABELS).map(([code, name]) => (
            <option key={code} value={code}>{name}</option>
          ))}
        </select>
      </div>
      {mine.length > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ivory-3">
          On the shelf:
          {mine.map((b) => (
            <Link key={b.id} to={`/read/${b.id}`} className="rounded-full border border-line-2 px-3 py-1 text-ivory hover:border-maroon-3">
              {b.title}
            </Link>
          ))}
        </p>
      )}
      {busy && <div className="mt-4"><Ink label="Looking through the catalogue…" /></div>}
      {err && <div className="mt-4"><ErrorLine onRetry={() => setTries((n) => n + 1)}>{err}</ErrorLine></div>}
      {res && (
        <div className="mt-4">
          {res.books.length ? (
            <>
              <p className="readout mb-3 text-[9px]">{res.total} FOUND</p>
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-[repeat(auto-fill,11rem)]">
                {res.books.map((b) => (
                  <BookCard key={b.gutenberg_id} b={b} why={false} className="w-full" />
                ))}
              </div>
              {res.next && <div ref={end} className="mt-6"><Ink /></div>}
            </>
          ) : (
            <div className="space-y-3">
              <p className="font-serif text-lg text-ivory-3 italic">Nothing in the catalogue matches that.</p>
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer rounded-full border border-line-2 px-4 py-1.5 text-sm text-ivory hover:border-maroon-3">
                  Upload your own book
                  <input
                    type="file"
                    accept=".epub,.pdf,.txt"
                    hidden
                    onChange={(e) => e.target.files?.[0] && dispatchEvent(new CustomEvent("bb:upload", { detail: e.target.files[0] }))}
                  />
                </label>
                <button type="button" onClick={() => dispatchEvent(new CustomEvent("bb:open-saathi"))} className="rounded-full border border-line-2 px-4 py-1.5 text-sm text-ivory hover:border-maroon-3">
                  Ask Saathi for something like it
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {!active && children}
    </div>
  );
}

/** Search at the top of the Library: the reader's own shelf first, then the whole catalogue. */
export function FindABook({ shelf = [] }: { shelf?: { id: string; title: string; author: string | null }[] }) {
  return <CatalogueSearch label="Find a book" shelf={shelf} />;
}

function ReadersLikeYou() {
  const [users, setUsers] = useState<SuggestedReader[]>([]);
  const [asked, setAsked] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    setErr("");
    catalogueApi.readers().then((r) => setUsers(r.users)).catch((e) => setErr(errorText(e, "Couldn't look for readers.")));
  }, [tries]);
  if (err && !users.length) return <div className="mt-8"><ErrorLine onRetry={() => setTries((n) => n + 1)}>{err}</ErrorLine></div>;
  if (!users.length) return null;
  const add = async (handle: string) => {
    setBusy(handle);
    setErr("");
    try {
      const { status } = await social.befriend(handle);
      setAsked((a) => ({ ...a, [handle]: status === "friends" ? "Friends" : "Asked" }));
    } catch (e) {
      setErr(errorText(e, "The request didn't send."));
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="mt-8">
      <h3 className="font-serif text-2xl text-ivory">Readers like you</h3>
      <Rail className="-mx-1 mt-3 snap-x gap-4 px-1 pb-3">
        {users.map((u) => {
          const name = u.display_name || `@${u.handle}`;
          return (
            <div key={u.user_id} className="flex w-56 shrink-0 snap-start flex-col rounded-2xl border border-line bg-room-2/70 p-4">
              <div className="flex items-center gap-3">
                <Cameo name={name.replace(/^@/, "")} size={36} />
                <Link to={`/u/${u.handle}`} className="min-w-0 truncate font-serif text-lg text-ivory hover:text-maroon-3">{name}</Link>
                {u.sample && <span className="readout text-[8px] text-ivory-3">SAMPLE</span>}
              </div>
              <p className="mt-2 mb-3 font-serif text-[14px] text-ivory-2 italic">{u.why}</p>
              <button onClick={() => void add(u.handle)} disabled={busy === u.handle || !!asked[u.handle]} className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-full border border-line-2 px-3 py-1.5 text-sm text-ivory hover:border-maroon-3 disabled:opacity-50">
                {asked[u.handle] ? <><Check size={13} /> {asked[u.handle]}</> : <><UserPlus size={13} /> {busy === u.handle ? "Sending…" : "Add friend"}</>}
              </button>
            </div>
          );
        })}
      </Rail>
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}

function Featured({ books }: { books: CatalogueBook[] }) {
  const nav = useNavigate();
  const [i, setI] = useState(0);
  const b = books[i % books.length];
  const st = useAdding(b.gutenberg_id);
  const id = st?.id ?? b.book_id;
  return (
    <div className="relative mt-8 overflow-hidden rounded-3xl border border-line-2 bg-[radial-gradient(120%_120%_at_0%_0%,rgba(90,16,30,0.55),rgba(14,5,8,0.9)_60%)] p-8 sm:p-10">
      <div aria-hidden className="pointer-events-none absolute -right-32 -bottom-40 h-96 w-96 rounded-full bg-maroon/20 blur-3xl" />
      <AnimatePresence mode="wait">
        <motion.div key={b.gutenberg_id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={spring} className="relative grid items-center gap-8 sm:grid-cols-[200px_1fr] sm:gap-12">
          <motion.div initial={{ rotateY: -28, rotateZ: -2 }} animate={{ rotateY: -14, rotateZ: -2 }} whileHover={{ rotateY: 0, rotateZ: 0, y: -6 }} transition={spring} style={{ perspective: 900 }} className="mx-auto w-40 sm:w-full">
            <div className="aspect-[2/3]">
              <LitCover title={b.title} author={b.author} category={b.category} className="h-full w-full" depth={22} />
            </div>
          </motion.div>
          <div className="min-w-0">
            <p className="font-serif text-lg text-maroon-3 italic">{b.why}</p>
            <h3 className="mt-2 font-serif text-4xl leading-tight text-ivory sm:text-5xl">{b.title}</h3>
            {b.author && <p className="mt-1 font-serif text-xl text-ivory-3 italic">{b.author}</p>}
            {b.category && <span className="readout mt-4 inline-block rounded-full border border-maroon-3/40 px-2.5 py-0.5 text-[9px] text-maroon-3 uppercase">{CATEGORY_LABELS[b.category]}</span>}
            {b.description && <p className="mt-4 line-clamp-4 max-w-xl font-serif text-[17px] leading-relaxed text-ivory-2">{b.description}</p>}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {id ? (
                <button onClick={() => nav(`/read/${id}`)} className="inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-sm text-ivory hover:bg-maroon-2">
                  Start reading <ArrowRight size={14} />
                </button>
              ) : (
                <button onClick={() => void addBook(b.gutenberg_id)} disabled={st?.busy} className="inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-sm text-ivory hover:bg-maroon-2 disabled:opacity-60">
                  {st?.busy ? "Fetching the book…" : <><Plus size={14} /> Put it on my shelf</>}
                </button>
              )}
              <button onClick={() => nav(`/book/${b.gutenberg_id}`)} className="rounded-full border border-line-2 px-4 py-2.5 text-sm text-ivory-2 hover:border-maroon-3 hover:text-ivory">
                Reviews and more
              </button>
              {books.length > 1 && (
                <button onClick={() => setI(i + 1)} className="rounded-full px-4 py-2.5 text-sm text-ivory-3 hover:text-ivory">
                  Something else →
                </button>
              )}
            </div>
            {st?.error && <p role="alert" className="mt-2 text-xs text-maroon-3">{st.error}</p>}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** FY3, in the Library: a featured pick, rows grouped by why they were picked, and readers like you. */
export function BooksForYou() {
  const [reels, setReels] = useState(false);
  const [data, setData] = useState<{ books: CatalogueBook[]; personal: boolean; catalogue_size: number } | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    setErr("");
    catalogueApi.recommend(24).then(setData).catch((e) => setErr(errorText(e, "Suggestions didn't load.")));
  }, []);
  useEffect(load, [load]);
  // rows by reason: "Because you're reading Pride and Prejudice", "More from Lewis Carroll…"
  const rows: [string, CatalogueBook[]][] = [];
  for (const b of data?.books.slice(1) ?? []) {
    const key = b.why.replace(/^More from [^,]+, who wrote /, "Because you read ").replace(/^Because you('re reading| finished| loved) /, "Because you read ");
    const row = rows.find(([k]) => k === key);
    if (row) row[1].push(b);
    else rows.push([key, [b]]);
  }
  return (
    <section aria-labelledby="books-for-you" className="mt-24">
      <p className="readout text-maroon-3">{data?.personal ? "PICKED FROM WHAT YOU READ AND STAY WITH" : "POPULAR NOW · OPEN A BOOK AND THESE GET TO KNOW YOU"}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
        <h2 id="books-for-you" className="chrome font-serif text-5xl leading-none">Worth reading</h2>
        {!demoSession() && (
          <Button onClick={() => setReels(true)}>
            <Play size={13} /> Reels
          </Button>
        )}
      </div>
      <AnimatePresence>{reels && <Reels onClose={() => setReels(false)} />}</AnimatePresence>
      <CatalogueSearch label="Search worth reading">
      {err && <div className="mt-6"><ErrorLine onRetry={load}>{err}</ErrorLine></div>}
      {!data && !err && <div className="mt-8"><Loading /></div>}
      {data && data.books.length === 0 && <p className="mt-6 font-serif text-lg text-ivory-3 italic">The catalogue isn't downloaded yet.</p>}
      {data && data.books.length > 0 && <Featured books={data.books.slice(0, 6)} />}
      {rows.map(([why, books]) => (
        <div key={why} className="mt-10">
          <h3 className="font-serif text-2xl text-ivory italic">{why}</h3>
          <div className="mt-4">
            <Shelf books={books} why={false} />
          </div>
        </div>
      ))}
      </CatalogueSearch>
      <ReadersLikeYou />
    </section>
  );
}
