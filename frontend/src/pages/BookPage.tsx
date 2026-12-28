/** A book's own page (PRD 7.15, FY4): the real cover, what the catalogue says of it, and spoiler-free reviews. */
import { Loading } from "@/ui/Slow";
import { GuidePanel } from "@/guide/Guide";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Pencil, Plus, ShieldCheck, Star, ThumbsUp, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, errorText } from "@/lib/api";
import { bookApi, type BookPageData, type Review, type ReviewList, type ReviewSort } from "@/lib/api-book";
import { CATEGORY_LABELS, catalogueApi } from "@/lib/api-catalogue";
import { useShell } from "@/shell/Shell";
import { HearIt } from "@/shelf/HearIt";
import { Avatar, Byline, Confirm, SafetyMenu, ago, inputCls } from "@/social/common";
import { Cover } from "@/ui/Cover";
import { Button, ErrorLine, Ink, cx, ease, spring } from "@/ui/kit";

const MIN = 20;
const MAX = 2000;
const RATING_WORDS = ["", "Not for me", "It was all right", "Liked it", "Really liked it", "Loved it"];

export function BookPage() {
  const { gid, bookId } = useParams();
  const [book, setBook] = useState<BookPageData | null>(null);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let off = false;
    setError("");
    setMissing(false);
    bookApi
      .page(gid, bookId)
      .then((b) => !off && setBook(b))
      .catch((e) => {
        if (off) return;
        if (e instanceof ApiError && (e.status === 404 || e.status === 422)) setMissing(true);
        else setError(errorText(e, "This book's page didn't load."));
      });
    return () => {
      off = true;
    };
  }, [gid, bookId, tries]);
  useEffect(() => {
    setBook(null);
    scrollTo(0, 0);
  }, [gid, bookId]);

  return (
    <div className="mx-auto max-w-5xl px-5 pt-4 pb-32 sm:px-8">
      <Link to="/library" className="readout mb-4 inline-flex items-center gap-1.5 hover:text-ivory">
        <ArrowLeft size={12} /> BACK TO LIBRARY
      </Link>
      {error && <ErrorLine onRetry={() => setTries((n) => n + 1)}>{error}</ErrorLine>}
      {missing && <p className="font-serif text-xl text-ivory-3 italic">There is no book at this address.</p>}
      {!book && !error && !missing && (
        <div className="grid min-h-[50vh] place-items-center">
          <Loading className="w-full max-w-md" />
        </div>
      )}
      {book && <Loaded key={book.work_id} book={book} reload={() => setTries((n) => n + 1)} />}
    </div>
  );
}

function Loaded({ book, reload }: { book: BookPageData; reload: () => void }) {
  const nav = useNavigate();
  const { refresh } = useShell();
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const [list, setList] = useState<ReviewList | null>(null);
  const [listError, setListError] = useState("");
  const [sort, setSort] = useState<ReviewSort>("newest");
  const [editing, setEditing] = useState(false);
  const asked = useRef(0);
  const composer = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    const n = ++asked.current;
    setListError("");
    bookApi
      .reviews(book.work_id, sort)
      .then((l) => n === asked.current && setList(l))
      .catch((e) => n === asked.current && setListError(errorText(e, "The reviews didn't load.")));
  }, [book.work_id, sort]);
  useEffect(load, [load]);

  const add = async () => {
    setAdding(true);
    setAddError("");
    try {
      await catalogueApi.add(book.gutenberg_id!);
      refresh();
      reload();
    } catch (e) {
      setAddError(errorText(e, "Couldn't add this book."));
    } finally {
      setAdding(false);
    }
  };

  const summary = list ?? book.reviews;
  const source = book.description_source === "gutenberg" ? "Project Gutenberg's summary" : book.description_source === "ai" ? "Summary written by AI" : "From the copy on the shelf";

  return (
    <>
      <section className="grid items-start gap-10 md:grid-cols-[minmax(0,300px)_1fr] md:gap-14">
        <CoverArt book={book} />
        <motion.div initial="hide" animate="show" variants={{ show: { transition: { staggerChildren: 0.07, delayChildren: 0.1 } } }} className="min-w-0">
          {book.category && (
            <Rise>
              <span className="readout inline-block rounded-full border border-maroon-3/40 px-3 py-1 text-[9.5px] text-maroon-3 uppercase">{CATEGORY_LABELS[book.category]}</span>
            </Rise>
          )}
          <Rise>
            <h1 className="chrome mt-4 font-serif text-4xl leading-[1.08] break-words sm:text-6xl">{book.title}</h1>
          </Rise>
          {book.author && (
            <Rise>
              <p className="mt-2 font-serif text-2xl text-ivory-3 italic">{book.author}</p>
            </Rise>
          )}
          <Rise>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Stars value={summary.average ?? 0} size={18} />
              <span className="text-sm text-ivory-2">
                {summary.count ? (
                  <>
                    <b className="font-serif text-xl text-ivory">{summary.average?.toFixed(1)}</b> from {summary.count} {summary.count === 1 ? "reader" : "readers"}
                  </>
                ) : (
                  "No reviews yet"
                )}
              </span>
            </div>
          </Rise>
          <Rise>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {book.book_id ? (
                <Button tone="wax" className="px-6 py-3" onClick={() => nav(`/read/${book.book_id}`)}>
                  Start reading <ArrowRight size={15} />
                </Button>
              ) : (
                <Button tone="wax" className="px-6 py-3" onClick={() => void add()} disabled={adding}>
                  {adding ? <Ink label="Fetching the book…" /> : (<><Plus size={15} /> Put it on my shelf</>)}
                </Button>
              )}
              {(book.book_id || book.gutenberg_id != null) && <HearIt bookId={book.book_id ?? undefined} gid={book.gutenberg_id ?? undefined} />}
              <Button onClick={() => composer.current?.scrollIntoView({ behavior: "smooth", block: "center" })} className="px-5 py-3">
                {list?.mine ? "Your review" : "Write a review"}
              </Button>
            </div>
            {addError && <p role="alert" className="mt-2 text-sm text-maroon-3">{addError}</p>}
          </Rise>
          {book.book_id && (
            <section aria-label="What to read" className="mt-8 max-w-xl">
              <GuidePanel bookId={book.book_id} onOpen={(start) => nav(`/read/${book.book_id}?at=${start}`)} />
            </section>
          )}
          {book.description && (
            <Rise>
              <div className="mt-9 border-t border-line pt-6">
                <p className="kicker">{source}</p>
                <p className="mt-3 max-w-2xl font-serif text-[18px] leading-relaxed whitespace-pre-line text-ivory-2">{book.description}</p>
              </div>
            </Rise>
          )}
        </motion.div>
      </section>

      <section aria-labelledby="reviews" className="mt-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="readout flex items-center gap-1.5 text-maroon-3">
              <ShieldCheck size={12} /> CHECKED FOR SPOILERS BEFORE THEY APPEAR
            </p>
            <h2 id="reviews" className="mt-2 font-serif text-4xl text-ivory">What readers say</h2>
          </div>
          {!!list && list.count > 1 && (
            <div className="flex gap-1 rounded-full border border-line p-1" role="group" aria-label="Sort reviews">
              {(["newest", "helpful"] as const).map((s) => (
                <button key={s} aria-pressed={sort === s} onClick={() => setSort(s)} className={cx("relative rounded-full px-4 py-1.5 text-[13px]", sort === s ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                  {sort === s && <motion.span layoutId="review-sort" className="absolute inset-0 rounded-full bg-maroon/50" transition={spring} />}
                  <span className="relative">{s === "newest" ? "Newest" : "Most helpful"}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div ref={composer} className="mt-6">
          {list && (!list.mine || editing) && (
            <Composer
              key={list.mine?.id ?? "new"}
              workId={book.work_id}
              mine={list.mine}
              onCancel={list.mine ? () => setEditing(false) : undefined}
              onSaved={() => {
                setEditing(false);
                load();
              }}
            />
          )}
        </div>

        {listError && <div className="mt-6"><ErrorLine onRetry={load}>{listError}</ErrorLine></div>}
        {!list && !listError && <div className="mt-6"><Loading lines={3} /></div>}
        {list && !list.reviews.length && <p className="mt-8 font-serif text-xl text-ivory-3 italic">Nobody has written about this one yet. Yours can be the first.</p>}
        <div className="mt-6 space-y-4">
          <AnimatePresence initial={false}>
            {list?.reviews.map((r) => (
              <ReviewCard
                key={r.id}
                r={r}
                workId={book.work_id}
                onEdit={() => {
                  setEditing(true);
                  composer.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
                onChanged={() => {
                  setEditing(false);
                  load();
                }}
              />
            ))}
          </AnimatePresence>
        </div>
      </section>
    </>
  );
}

const Rise = ({ children }: { children: React.ReactNode }) => (
  <motion.div variants={{ hide: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease } } }}>{children}</motion.div>
);

/** The book itself, standing under the lamp. Gutenberg's generated 200×300 covers give way to ours. */
function CoverArt({ book }: { book: BookPageData }) {
  const [noImage, setNoImage] = useState(false);
  const image = book.cover && !noImage;
  return (
    <div className="relative mx-auto w-56 md:sticky md:top-24 md:w-full" style={{ perspective: 1100 }}>
      <motion.div aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.4 }} className="pointer-events-none absolute -inset-16 bg-[radial-gradient(closest-side,rgba(226,100,120,0.22),transparent)]" />
      <motion.div initial={{ opacity: 0, rotateY: -30, y: 26 }} animate={{ opacity: 1, rotateY: -9, y: 0 }} whileHover={{ rotateY: 0, y: -6 }} transition={spring} className="relative">
        <div className="relative aspect-[2/3] overflow-hidden rounded-[8px] shadow-[18px_40px_60px_-22px_rgba(0,0,0,0.95),0_0_60px_-24px_rgba(255,240,232,0.35)]">
          {image ? (
            <img
              src={book.cover!}
              alt={`Cover of ${book.title}`}
              onError={() => setNoImage(true)}
              onLoad={(e) => e.currentTarget.naturalWidth === 200 && e.currentTarget.naturalHeight === 300 && setNoImage(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <Cover title={book.title} author={book.author} bookId={book.book_id ?? undefined} className="h-full w-full" />
          )}
          <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,247,240,0.16),transparent_38%,transparent_70%,rgba(0,0,0,0.28))]" />
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-[5%] w-px bg-black/35" />
        </div>
      </motion.div>
      <div aria-hidden className="mx-auto mt-4 h-4 w-4/5 rounded-[50%] bg-black/70 blur-md" />
    </div>
  );
}

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={value ? `${value} out of 5 stars` : "Not rated"}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
          <Star size={size} className="absolute inset-0 text-ivory-3/50" />
          <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${Math.max(0, Math.min(1, value - i + 1)) * 100}%` }}>
            <Star size={size} className="fill-maroon-3 text-maroon-3" />
          </span>
        </span>
      ))}
    </span>
  );
}

function StarPicker({ value, onPick }: { value: number; onPick: (n: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="radiogroup" aria-label="Your rating" className="flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <motion.button
            key={i}
            type="button"
            role="radio"
            aria-checked={value === i}
            aria-label={`${i} ${i === 1 ? "star" : "stars"}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(0)}
            onClick={() => onPick(i)}
            whileHover={{ scale: 1.25, rotate: -8 }}
            whileTap={{ scale: 0.85 }}
            transition={spring}
            className="p-1"
          >
            <Star size={26} className={cx("transition-colors", i <= shown ? "fill-maroon-3 text-maroon-3 drop-shadow-[0_0_8px_rgba(226,100,120,0.7)]" : "text-ivory-3")} />
          </motion.button>
        ))}
      </div>
      <span className="font-serif text-ivory-2 italic" aria-live="polite">{RATING_WORDS[shown]}</span>
    </div>
  );
}

function Composer({ workId, mine, onSaved, onCancel }: { workId: string; mine: Review | null; onSaved: () => void; onCancel?: () => void }) {
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [text, setText] = useState(mine?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const length = text.trim().length;
  const ready = rating > 0 && length >= MIN && length <= MAX;
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setRefused("");
    try {
      await bookApi.write(workId, rating, text.trim());
      onSaved();
    } catch (e) {
      setRefused(errorText(e, "Your review didn't post."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <motion.form layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring} onSubmit={submit} className="space-y-3 rounded-2xl border border-line-2 bg-room-2/70 p-5 backdrop-blur">
      <StarPicker value={rating} onPick={setRating} />
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setRefused("");
        }}
        rows={4}
        maxLength={MAX}
        aria-label="Your review"
        aria-invalid={!!refused}
        placeholder="How did it read? Say how it felt, not what happens."
        className={cx(inputCls, "resize-y", refused && "border-maroon-3")}
      />
      <AnimatePresence>
        {refused && (
          <motion.div role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="rounded-xl border border-maroon-2/50 bg-maroon/20 px-4 py-3 text-sm text-ivory-2">
              <b className="text-ivory">Not posted.</b> {refused} Your words are still here to edit.
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <p className="text-xs text-ivory-3">You'll pick a handle to post, if you haven't yet.</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="readout text-[9.5px]">{length < MIN ? `${MIN - length} MORE CHARACTERS` : `${length} / ${MAX}`}</span>
        <div className="flex items-center gap-2">
          {busy && <Ink label="Checking for spoilers…" />}
          {onCancel && (
            <Button type="button" tone="quiet" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
          )}
          <Button type="submit" tone="wax" disabled={!ready || busy}>
            {mine ? "Save changes" : "Post review"}
          </Button>
        </div>
      </div>
    </motion.form>
  );
}

function ReviewCard({ r, workId, onEdit, onChanged }: { r: Review; workId: string; onEdit: () => void; onChanged: () => void }) {
  const [vote, setVote] = useState({ helpful: r.helpful, my_helpful: r.my_helpful });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  useEffect(() => setVote({ helpful: r.helpful, my_helpful: r.my_helpful }), [r.helpful, r.my_helpful]);
  const run = async (fn: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e, fallback));
    } finally {
      setBusy(false);
    }
  };
  const small = "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] disabled:opacity-60";
  return (
    <motion.article layout initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} exit={{ opacity: 0, scale: 0.97 }} transition={spring} className={cx("rounded-2xl border p-5", r.mine ? "border-maroon-3/40 bg-maroon/10" : "border-line bg-room-2/60")}>
      <header className="flex items-center gap-3">
        <Avatar user={r.user} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Byline user={r.user} />
            {r.mine && <span className="readout text-[8.5px] text-maroon-3">YOURS</span>}
            {r.read_all && <span className="readout rounded-full border border-maroon-3/40 px-1.5 text-[8.5px] text-maroon-3">READ IT ALL</span>}
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <Stars value={r.rating} size={12} />
            <span className="readout text-[9px]">
              {ago(r.at)}
              {r.edited_at ? " · EDITED" : ""}
            </span>
          </div>
        </div>
        {!r.mine && <SafetyMenu kind="review" id={r.id} user={r.user} onBlocked={onChanged} />}
      </header>
      <p className="mt-3 font-serif text-[17px] leading-relaxed break-words whitespace-pre-line text-ivory">{r.text}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {r.mine ? (
          <>
            <button onClick={onEdit} className={cx(small, "border-line-2 text-ivory-2 hover:text-ivory")}>
              <Pencil size={12} /> Edit
            </button>
            <button onClick={() => setAsking(true)} disabled={busy} className={cx(small, "border-line-2 text-ivory-2 hover:text-ivory")}>
              <Trash2 size={12} /> {busy ? "Deleting…" : "Delete"}
            </button>
            {vote.helpful > 0 && <span className="text-[12px] text-ivory-3">{vote.helpful} found this helpful</span>}
          </>
        ) : (
          <motion.button whileTap={{ scale: 0.92 }} aria-pressed={vote.my_helpful} disabled={busy} onClick={() => {
            const before = vote; // shown at once, put back if it doesn't save
            setVote({ my_helpful: !before.my_helpful, helpful: before.helpful + (before.my_helpful ? -1 : 1) });
            void run(async () => {
              try {
                setVote(await bookApi.helpful(r.id));
              } catch (e) {
                setVote(before);
                throw e;
              }
            }, "That didn't save.");
          }} className={cx(small, vote.my_helpful ? "border-maroon-3 bg-maroon/30 text-ivory" : "border-line-2 text-ivory-3 hover:text-ivory")}>
            <ThumbsUp size={12} className={cx(vote.my_helpful && "fill-current")} /> Helpful{vote.helpful ? ` · ${vote.helpful}` : ""}
          </motion.button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-maroon-3">{error}</p>}
      <Confirm
        open={asking}
        onClose={() => setAsking(false)}
        title="Delete your review?"
        body="Its stars and words go. You can write a new one any time."
        yes="Delete"
        no="Keep it"
        onYes={() =>
          void run(async () => {
            await bookApi.remove(workId);
            onChanged();
          }, "Couldn't delete it.")
        }
      />
    </motion.article>
  );
}
