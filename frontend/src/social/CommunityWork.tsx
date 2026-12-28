import { Loading } from "@/ui/Slow";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Lock, PenLine } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, type BookContents } from "@/lib/api";
import { forum, type Flair, type Post, type Sort } from "@/lib/api-social";
import { Button, Panel, cx, spring, useNote } from "@/ui/kit";
import { NotSent, Oops, PageHead, inputCls, socialError, useAct, useBooks, useFetch, useNearEnd, useSend, workIdFor } from "./common";
import { FLAIRS, PostCard } from "./posts";
import { SpoilerButton } from "./Spoilers";

/** The chapter list of your own copy of this work, if you have one. */
export function useWorkToc(workId: string | undefined) {
  const books = useBooks();
  const mine = books.find((b) => workIdFor(b) === workId);
  const [book, setBook] = useState<BookContents | null>(null);
  useEffect(() => {
    setBook(null);
    if (mine) api.book(mine.id).then(setBook).catch(() => {});
  }, [mine?.id]);
  return book;
}

export function ChapterPicker({ value, onChange, max, book }: { value: number; onChange: (n: number) => void; max: number; book: BookContents | null }) {
  const n = Math.max(max, value, (book?.toc.length ?? 1) - 1);
  return (
    <label className="block">
      <span className="kicker mb-1 block">Talks about up to</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className={cx(inputCls, "bg-room-3")}>
        <option value={0}>Nothing from the story</option>
        {Array.from({ length: n }, (_, i) => i + 1).map((c) => (
          <option key={c} value={c}>
            Chapter {c}
            {book?.toc[c]?.title ? ` · ${book.toc[c].title}` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function CommunityWorkPage() {
  const { workId = "" } = useParams();
  const nav = useNavigate();
  const act = useAct();
  const community = useFetch(() => forum.work(workId), [workId]);
  const book = useWorkToc(workId);
  const [sort, setSort] = useState<Sort>("hot");
  const [flair, setFlair] = useState<Flair | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [next, setNext] = useState<string | number | null>(null);
  const [loading, setLoading] = useState(false);
  const join = useSend();
  const [error, setError] = useState("");
  const [rev, setRev] = useState(0);
  const [writing, setWriting] = useState(false);

  useEffect(() => {
    let off = false;
    setPosts(null);
    setError("");
    forum
      .posts(workId, { sort, flair })
      .then((r) => {
        if (off) return;
        setPosts(r.posts);
        setNext(r.next ?? null);
      })
      .catch((e) => !off && setError(socialError(e)));
    return () => {
      off = true;
    };
  }, [workId, sort, flair, rev]);
  useEffect(() => {
    const on = () => setRev((r) => r + 1);
    addEventListener("bb:spoilers", on);
    return () => removeEventListener("bb:spoilers", on);
  }, []);

  // the next page is asked for before the end is on screen
  const end = useNearEnd(() => {
    if (loading || !next) return;
    setLoading(true);
    void act(async () => {
      const r = await forum.posts(workId, { sort, flair, cursor: next });
      setPosts((p) => [...(p ?? []), ...r.posts]);
      setNext(r.next ?? null);
    }).finally(() => setLoading(false));
  }, !!next && !loading);

  const c = community.data;
  const joined = !!c?.joined || join.state === "sent";
  const yours = c?.your_chapter ?? null;
  const threads = new Map((c?.chapter_threads ?? []).map((t) => [t.chapter, t]));
  for (let n = 1; n <= (yours ?? 0); n++) if (!threads.has(n)) threads.set(n, { chapter: n, title: book?.toc[n]?.title, comments: 0 });
  // chapter 0 named after the book is its front matter, not a room (improvements 69)
  const flat = (t?: string | null) => (t ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const strip = [...threads.values()].filter((t) => t.chapter > 0 || (flat(t.title) !== "" && !flat(c?.work.title).startsWith(flat(t.title)))).sort((a, b) => a.chapter - b.chapter);

  const openThread = (n: number) =>
    act(async () => {
      const r = await forum.chapterThread(workId, n);
      nav(`/post/${r.thread.id}`);
    });

  return (
    <div className="mx-auto max-w-3xl px-5 pt-6 pb-32 sm:px-8">
      <Link to="/community" className="readout mb-4 inline-flex items-center gap-1.5 hover:text-ivory">
        <ArrowLeft size={12} /> ALL ROOMS
      </Link>
      <Oops error={community.error} onRetry={community.reload} />
      {!c && !community.error && <Loading />}
      {c && (
        <>
          <PageHead
            readout={[c.members > 0 && `${c.members} ${c.members === 1 ? "READER" : "READERS"}`, c.posts > 0 && `${c.posts} ${c.posts === 1 ? "POST" : "POSTS"}`, yours ? `YOU ARE AT CH ${yours}` : yours == null ? "NOT STARTED" : "JUST STARTED"].filter(Boolean).join(" · ")}
            title={c.work.title}
            aside={
              <div className="flex items-center gap-2">
                <SpoilerButton work={{ work_id: c.work.work_id, title: c.work.title }} />
                {join.state === "failed" ? (
                  <NotSent onRetry={join.retry} />
                ) : (
                  <Button tone={joined ? "ghost" : "wax"} disabled={joined} onClick={() => join.run(() => forum.join(workId))}>
                    {joined ? "Joined" : "Join"}
                  </Button>
                )}
                <Button tone="wax" onClick={() => setWriting(true)}>
                  <PenLine size={14} /> Write
                </Button>
              </div>
            }
          />
          {strip.length > 0 && (
            <section className="mb-6">
              <div className="kicker mb-2">Rooms by chapter</div>
              <div className="scroll-thin flex gap-2 overflow-x-auto pb-2">
                {strip.map((t) => {
                  const ahead = t.chapter > (yours ?? 0);
                  return (
                    <motion.button
                      key={t.chapter}
                      whileHover={{ y: -2 }}
                      onClick={() => void openThread(t.chapter)}
                      className={cx("w-28 shrink-0 rounded-xl border px-3 py-2 text-left", t.chapter === yours ? "border-maroon-3/50 bg-maroon/15" : "border-line bg-room-2/60", ahead && "opacity-60")}
                    >
                      <span className="readout flex items-center gap-1 text-[9.5px]">
                        {ahead && <Lock size={9} />} CH {t.chapter}
                      </span>
                      <span className="mt-1 block truncate font-serif text-[14px] text-ivory-2">{ahead ? "ahead of you" : t.title || "Thread"}</span>
                      <span className="readout text-[9px]">{t.comments > 0 ? `${t.comments} ${t.comments === 1 ? "REPLY" : "REPLIES"}` : "BE THE FIRST"}</span>
                    </motion.button>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
      {/* a room that isn't there has no filters and no posts to show */}
      {!(community.error && !c) && <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-full border border-line p-1">
          {(["hot", "new", "top"] as const).map((s) => (
            <button key={s} onClick={() => setSort(s)} aria-pressed={sort === s} className={cx("relative rounded-full px-3 py-1 text-xs capitalize", sort === s ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
              {sort === s && <motion.span layoutId="sort-pill" className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
              <span className="relative">{s}</span>
            </button>
          ))}
        </div>
        {FLAIRS.map((f) => (
          <button key={f.id} onClick={() => setFlair(flair === f.id ? null : f.id)} aria-pressed={flair === f.id} className={cx("rounded-full border px-3 py-1 text-xs", flair === f.id ? "border-maroon-3/60 bg-maroon/15 text-ivory" : "border-line text-ivory-3 hover:text-ivory-2")}>
            {f.label}
          </button>
        ))}
      </div>
      <Oops error={error} onRetry={() => setRev((r) => r + 1)} />
      {!posts && !error && <Loading />}
      {posts && !posts.length && <p className="font-serif text-xl text-ivory-3 italic">No posts yet. Be the first at chapter 1.</p>}
      <div className="space-y-4">
        <AnimatePresence initial={false}>
          {posts?.map((p) => (
            <PostCard key={p.id} post={p} onBlocked={() => setRev((r) => r + 1)} />
          ))}
        </AnimatePresence>
      </div>
      {next && (
        <div ref={end} className="mt-6 flex justify-center">
          <Loading lines={2} />
        </div>
      )}
      </>}
      <Panel open={writing} onClose={() => setWriting(false)} kicker={c?.work.title} title="Write to the room" width="min(520px, 100vw)">
        <Composer workId={workId} yours={yours ?? 0} book={book} />
      </Panel>
    </div>
  );
}

function Composer({ workId, yours, book }: { workId: string; yours: number; book: BookContents | null }) {
  const nav = useNavigate();
  const note = useNote();
  const act = useAct();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [flair, setFlair] = useState<Flair>("discussion");
  const [chapter, setChapter] = useState(yours);
  const [busy, setBusy] = useState(false);
  useEffect(() => setChapter(yours), [yours]);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!busy) return;
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <>
    {/* the post shows at once; if it is refused the form comes back as it was */}
    {busy && (
      <article aria-live="polite" className="rounded-2xl border border-line bg-room-2/60 p-4 opacity-70">
        <span className="readout text-[9px]">{slow ? "STILL THINKING..." : "POSTING · CHECKING FOR SPOILERS"}</span>
        <h3 className="mt-2 font-serif text-xl text-ivory">{title}</h3>
        <p className="mt-1 font-serif text-[16px] whitespace-pre-line text-ivory-2">{body}</p>
      </article>
    )}
    <form
      className={cx("space-y-4", busy && "hidden")}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const p = await act(() => forum.create({ work_id: workId, title: title.trim(), body: body.trim(), flair, chapter }));
        setBusy(false);
        if (!p) return;
        if (p.chapter_raised_from != null) note(`The AI moved this to chapter ${p.chapter}, so no one is spoiled.`, "wax");
        nav(`/post/${p.id}`);
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" aria-label="Title" maxLength={200} className={inputCls} />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="What do you want to say? Quotes from the book are kept to 25 words." aria-label="Body" rows={8} className={cx(inputCls, "resize-none")} />
      <div className="flex flex-wrap gap-1.5">
        {FLAIRS.map((f) => (
          <button type="button" key={f.id} onClick={() => setFlair(f.id)} aria-pressed={flair === f.id} className={cx("rounded-full border px-3 py-1 text-xs", flair === f.id ? "border-maroon-3/60 bg-maroon text-ivory" : "border-line text-ivory-3")}>
            {f.label}
          </button>
        ))}
      </div>
      <ChapterPicker value={chapter} onChange={setChapter} max={yours} book={book} />
      <p className="text-xs text-ivory-3">Readers who haven't reached that chapter see a sealed envelope.</p>
      <Button tone="wax" type="submit" disabled={!title.trim() || !body.trim() || busy}>
        Post
      </Button>
    </form>
    </>
  );
}
