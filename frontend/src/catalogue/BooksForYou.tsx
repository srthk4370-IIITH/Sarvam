import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Plus, Search, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Link, useNavigate } from "react-router";
import { errorText } from "@/lib/api";
import { CATEGORY_LABELS, catalogueApi, type CatalogueBook, type Category, type SuggestedReader } from "@/lib/api-catalogue";
import { social } from "@/lib/api-social";
import { Cameo } from "@/reader/People";
import { Cover } from "@/ui/Cover";
import { ErrorLine, Ink, cx, spring } from "@/ui/kit";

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

function BookCard({ b }: { b: CatalogueBook }) {
  const nav = useNavigate();
  const st = useAdding(b.gutenberg_id);
  const [about, setAbout] = useState(false);
  const [noImage, setNoImage] = useState(false);
  const id = st?.id ?? b.book_id;
  return (
    <motion.article layout initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex w-44 shrink-0 snap-start flex-col">
      <div className="relative h-64 overflow-hidden rounded-[6px] shadow-[0_18px_30px_-18px_rgba(0,0,0,0.9)]" onMouseEnter={() => setAbout(true)} onMouseLeave={() => setAbout(false)}>
        <button type="button" onClick={() => setAbout((v) => !v)} aria-expanded={about} aria-label={`About ${b.title}`} className="block h-full w-full">
          {b.cover && !noImage ? (
            <img src={b.cover} alt="" loading="lazy" onError={() => setNoImage(true)} className="h-full w-full object-cover" />
          ) : (
            <Cover title={b.title} author={b.author} className="h-full w-full text-left" />
          )}
        </button>
        <AnimatePresence>
          {about && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setAbout(false)} className="absolute inset-0 overflow-y-auto bg-[rgba(14,5,8,0.94)] p-3 text-left">
              <p className="font-serif text-[14px] leading-snug text-ivory">{b.title}</p>
              <p className="mt-2 font-serif text-[13px] leading-relaxed text-ivory-2">{b.description || "The catalogue has no description for this one."}</p>
              {b.description && <p className="readout mt-2 text-[8px]">{b.description_source === "ai" ? "AI DESCRIPTION" : "PROJECT GUTENBERG'S SUMMARY"}</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {b.category && <span className="readout mt-3 self-start rounded-full border border-maroon-3/40 px-2 py-0.5 text-[8.5px] text-maroon-3 uppercase">{CATEGORY_LABELS[b.category]}</span>}
      <h4 className="mt-2 line-clamp-2 font-serif text-[16px] leading-tight text-ivory" title={b.title}>{b.title}</h4>
      {b.author && <p className="truncate text-xs text-ivory-3">{b.author}</p>}
      {b.why && <p className="mt-1.5 line-clamp-3 font-serif text-[13px] leading-snug text-ivory-2 italic">{b.why}</p>}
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

const Shelf = ({ books }: { books: CatalogueBook[] }) => (
  <div className="-mx-1 flex snap-x gap-5 overflow-x-auto px-1 pt-1 pb-4">
    {books.map((b) => (
      <BookCard key={b.gutenberg_id} b={b} />
    ))}
  </div>
);

function FindABook() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | null>(null);
  const [res, setRes] = useState<{ books: CatalogueBook[]; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  const active = q.trim().length >= 2 || cat !== null;
  useEffect(() => {
    setErr("");
    setRes(null);
    if (!active) return setBusy(false);
    let stale = false;
    setBusy(true);
    const t = setTimeout(() => {
      catalogueApi
        .search(q.trim(), cat)
        .then((r) => !stale && setRes(r))
        .catch((e) => !stale && setErr(errorText(e, "The search didn't go through.")))
        .finally(() => !stale && setBusy(false));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, cat, active, tries]);
  return (
    <div className="mt-6">
      <div className="flex items-center gap-2 rounded-full border border-line-2 bg-room-2/60 px-4 py-2 focus-within:border-maroon-3">
        <Search size={15} className="text-ivory-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a book by title, author or subject" aria-label="Find a book" className="min-w-0 flex-1 bg-transparent text-sm text-ivory placeholder:text-ivory-3 focus:outline-none" />
        {(q || cat) && (
          <button onClick={() => { setQ(""); setCat(null); }} aria-label="Clear search" className="text-ivory-3 hover:text-ivory">
            <X size={15} />
          </button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
          <button key={c} aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)} className={cx("rounded-full border px-3 py-1 text-xs", cat === c ? "border-maroon bg-maroon text-ivory" : "border-line text-ivory-3 hover:text-ivory")}>
            {CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      {busy && <div className="mt-4"><Ink label="Looking through the catalogue…" /></div>}
      {err && <div className="mt-4"><ErrorLine onRetry={() => setTries((n) => n + 1)}>{err}</ErrorLine></div>}
      {res && (
        <div className="mt-4">
          {res.books.length ? (
            <>
              <p className="readout mb-3 text-[9px]">{res.total} FOUND</p>
              <Shelf books={res.books} />
            </>
          ) : (
            <p className="font-serif text-lg text-ivory-3 italic">Nothing in the catalogue matches that.</p>
          )}
        </div>
      )}
    </div>
  );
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
      <div className="-mx-1 mt-3 flex snap-x gap-4 overflow-x-auto px-1 pb-3">
        {users.map((u) => {
          const name = u.display_name || `@${u.handle}`;
          return (
            <div key={u.user_id} className="flex w-56 shrink-0 snap-start flex-col rounded-2xl border border-line bg-room-2/70 p-4">
              <div className="flex items-center gap-3">
                <Cameo name={name.replace(/^@/, "")} size={36} />
                <Link to={`/u/${u.handle}`} className="min-w-0 truncate font-serif text-lg text-ivory hover:text-maroon-3">{name}</Link>
              </div>
              <p className="mt-2 mb-3 font-serif text-[14px] text-ivory-2 italic">{u.why}</p>
              <button onClick={() => void add(u.handle)} disabled={busy === u.handle || !!asked[u.handle]} className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-full border border-line-2 px-3 py-1.5 text-sm text-ivory hover:border-maroon-3 disabled:opacity-50">
                {asked[u.handle] ? <><Check size={13} /> {asked[u.handle]}</> : <><UserPlus size={13} /> {busy === u.handle ? "Sending…" : "Add friend"}</>}
              </button>
            </div>
          );
        })}
      </div>
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}

/** FY3: books from the catalogue picked for this reader, a search over it, and readers with the same books. */
export function BooksForYou() {
  const [data, setData] = useState<{ books: CatalogueBook[]; personal: boolean; catalogue_size: number } | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    setErr("");
    catalogueApi.recommend().then(setData).catch((e) => setErr(errorText(e, "Suggestions didn't load.")));
  }, []);
  useEffect(load, [load]);
  return (
    <section aria-labelledby="books-for-you" className="mt-10">
      <h3 id="books-for-you" className="font-serif text-3xl text-ivory">Books for you</h3>
      <p className="readout mt-1 text-[9px]">{data?.personal ? "FROM WHAT YOU READ AND STAY WITH" : "POPULAR NOW · OPEN A BOOK AND THESE LEARN YOU"}</p>
      <FindABook />
      <div className="mt-6">
        {err && <ErrorLine onRetry={load}>{err}</ErrorLine>}
        {!data && !err && <Ink label="Choosing books for you…" />}
        {data && (data.books.length ? <Shelf books={data.books} /> : <p className="font-serif text-lg text-ivory-3 italic">The catalogue isn't downloaded yet.</p>)}
      </div>
      <ReadersLikeYou />
    </section>
  );
}
