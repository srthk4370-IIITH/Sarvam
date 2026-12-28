import { Loading } from "@/ui/Slow";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Lock, PenLine } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { forum, type Flair, type Post, type Sort } from "@/lib/api-social";
import { Cover } from "@/ui/Cover";
import { Button, Panel, cx } from "@/ui/kit";
import { NotSent, Oops, socialError, useAct, useBooks, useFetch, useNearEnd, useSend, workIdFor } from "./common";
import { Composer, useWorkToc } from "./Composer";
import { FLAIRS, PostCard } from "./posts";
import { SpoilerButton } from "./Spoilers";

export default function CommunityWorkPage() {
  const { workId = "" } = useParams();
  const nav = useNavigate();
  const act = useAct();
  const community = useFetch(() => forum.work(workId), [workId]);
  const book = useWorkToc(workId);
  const mine = useBooks().find((b) => workIdFor(b) === workId);
  const [allChapters, setAllChapters] = useState(false);
  const [sort, setSort] = useState<Sort>("hot");
  const [flair, setFlair] = useState<Flair | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [next, setNext] = useState<string | number | null>(null);
  const [loading, setLoading] = useState(false);
  const join = useSend();
  const [left, setLeft] = useState<boolean | null>(null); // what this visit changed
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
  const joined = left ?? (!!c?.joined || join.state === "sent");
  const yours = c?.your_chapter ?? null;
  const threads = new Map((c?.chapter_threads ?? []).map((t) => [t.chapter, t]));
  for (let n = 1; n <= (yours ?? 0); n++) if (!threads.has(n)) threads.set(n, { chapter: n, title: book?.toc[n]?.title, comments: 0 });
  // chapter 0 named after the book is its front matter, not a room (improvements 69)
  const flat = (t?: string | null) => (t ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const strip = [...threads.values()].filter((t) => t.chapter > 0 || (flat(t.title) !== "" && !flat(c?.work.title).startsWith(flat(t.title)))).sort((a, b) => a.chapter - b.chapter);

  const here = strip.find((t) => t.chapter === yours);
  const others = strip.filter((t) => t !== here);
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
          <header className="mb-6 flex flex-wrap items-center gap-4">
            <Cover title={c.work.title} author={c.work.author} bookId={mine?.id} small className="h-24 w-16 shrink-0" />
            <div className="min-w-0 flex-1">
              <h1 className="font-serif text-3xl leading-tight text-ivory sm:text-4xl" style={{ overflowWrap: "anywhere" }}>
                {c.work.title}
              </h1>
              {c.members > 0 && (
                <p className="mt-1 text-sm text-ivory-3">
                  {c.members} {c.members === 1 ? "reader" : "readers"}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <SpoilerButton work={{ work_id: c.work.work_id, title: c.work.title }} />
              {join.state === "failed" ? (
                <NotSent onRetry={join.retry} />
              ) : (
                <Button tone="ghost" onClick={() => (setLeft(!joined), join.run(() => (joined ? forum.leave(workId) : forum.join(workId))))}>
                  {joined ? "Leave" : "Join"}
                </Button>
              )}
              <Button tone="wax" onClick={() => setWriting(true)}>
                <PenLine size={14} /> Write
              </Button>
            </div>
          </header>
          {here && (
            <motion.button whileHover={{ y: -2 }} onClick={() => void openThread(here.chapter)} className="mb-3 flex w-full items-center justify-between gap-4 rounded-2xl bg-maroon/15 px-5 py-4 text-left">
              <span className="min-w-0">
                <span className="block text-[12px] text-maroon-3">Your chapter</span>
                <span className="block truncate font-serif text-xl text-ivory">{here.title || `Chapter ${here.chapter}`}</span>
              </span>
              <span className="shrink-0 text-sm text-ivory-2">
                {here.comments > 0 ? `${here.comments} ${here.comments === 1 ? "reply" : "replies"}` : "Open"}
              </span>
            </motion.button>
          )}
          {others.length > 0 && (
            <div className="mb-6">
              <button type="button" aria-expanded={allChapters} onClick={() => setAllChapters((v) => !v)} className="text-sm text-ivory-3 hover:text-ivory">
                All chapters
              </button>
              {allChapters && (
                <ul className="scroll-thin mt-2 max-h-72 divide-y divide-line overflow-y-auto">
                  {others.map((t) => {
                    const ahead = t.chapter > (yours ?? 0);
                    return (
                      <li key={t.chapter}>
                        <button type="button" onClick={() => void openThread(t.chapter)} className={cx("flex w-full items-center gap-3 py-2.5 text-left hover:text-ivory", ahead ? "text-ivory-3" : "text-ivory-2")}>
                          <span className="w-8 shrink-0 text-right text-[12px]">{t.chapter}</span>
                          <span className="min-w-0 flex-1 truncate font-serif text-[16px]">{ahead ? `Chapter ${t.chapter}` : t.title || `Chapter ${t.chapter}`}</span>
                          {ahead && <Lock size={12} aria-label="Ahead of you" />}
                          {t.comments > 0 && <span className="text-[12px]">{t.comments}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </>
      )}
      {/* a room that isn't there has no filters and no posts to show */}
      {!(community.error && !c) && <>
      <div className="scroll-thin mb-5 flex items-center gap-4 overflow-x-auto text-sm">
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort posts" className="rounded-lg bg-room-3 px-2 py-1 text-ivory">
          <option value="hot">Hot</option>
          <option value="new">New</option>
          <option value="top">Top</option>
        </select>
        {FLAIRS.map((f) => (
          <button key={f.id} onClick={() => setFlair(flair === f.id ? null : f.id)} aria-pressed={flair === f.id} className={cx("shrink-0 border-b py-1", flair === f.id ? "border-maroon-3 text-ivory" : "border-transparent text-ivory-3 hover:text-ivory-2")}>
            {f.label}
          </button>
        ))}
      </div>
      <Oops error={error} onRetry={() => setRev((r) => r + 1)} />
      {!posts && !error && <Loading />}
      {posts && !posts.length && (
        <div className="flex flex-col items-center gap-4 py-10 text-center">
          <p className="font-serif text-xl text-ivory-3">{flair ? "Nothing with this label yet." : "No posts yet."}</p>
          {!flair && (
            <Button tone="wax" onClick={() => setWriting(true)}>
              Start it off
            </Button>
          )}
        </div>
      )}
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
        <Composer
          workId={workId}
          yours={yours ?? 0}
          onDone={(p) => {
            setWriting(false);
            nav(`/post/${p.id}`);
          }}
        />
      </Panel>
    </div>
  );
}
