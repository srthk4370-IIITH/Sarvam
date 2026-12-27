import { Loading } from "@/ui/Slow";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, CornerDownRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { forum, type Comment, type Post } from "@/lib/api-social";
import { FavouriteButton } from "@/foryou/FavouriteButton";
import { Button, cx, spring, useNote } from "@/ui/kit";
import { Avatar, Oops, SafetyMenu, Sealed, ago, chapterLabel, inputCls, useAct, useFetch } from "./common";
import { useWorkToc } from "./CommunityWork";
import { PostCard, Votes } from "./posts";

export default function PostPage() {
  const { id = "" } = useParams();
  const data = useFetch(() => forum.post(id), [id]);
  const post = data.data?.post;
  const work = useFetch(() => (post ? forum.work(post.work_id) : Promise.resolve(null)), [post?.work_id]);
  const yours = work.data?.your_chapter ?? 0;
  const [opened, setOpened] = useState<Post | null>(null);
  useEffect(() => {
    setOpened(null);
    const on = () => data.reload();
    addEventListener("bb:spoilers", on);
    return () => removeEventListener("bb:spoilers", on);
  }, [id, data.reload]);
  const added = (c: Comment) => {
    if (!data.data) return;
    const tree = c.parent_id ? insert(data.data.comments, c) : [...data.data.comments, c];
    data.setData({ ...data.data, comments: tree });
  };
  const shown = opened ?? post;

  return (
    <div className="mx-auto max-w-3xl px-5 pt-6 pb-32 sm:px-8">
      <Link to={post ? `/community/${post.work_id}` : "/community"} className="readout mb-4 inline-flex items-center gap-1.5 hover:text-ivory">
        <ArrowLeft size={12} /> {work.data?.work.title.toUpperCase() ?? "THE ROOM"}
      </Link>
      <Oops error={data.error} onRetry={data.reload} />
      {!data.data && !data.error && <Loading />}
      {shown && <PostCard key={shown.id + String(shown.sealed)} post={shown} full onUnsealed={setOpened} />}
      {shown && !shown.sealed && (
        <section className="mt-6">
          <Reply postId={shown.id} workId={shown.work_id} yours={yours} onDone={added} />
          <div className="mt-6 space-y-4">
            {data.data!.comments.map((c) => (
              <CommentNode key={c.id} c={c} workId={shown.work_id} postId={shown.id} yours={yours} onAdded={added} depth={0} />
            ))}
            {!data.data!.comments.length && <p className="font-serif text-lg text-ivory-3 italic">No replies yet.</p>}
          </div>
        </section>
      )}
    </div>
  );
}

function insert(list: Comment[], c: Comment): Comment[] {
  return list.map((x) => (x.id === c.parent_id ? { ...x, children: [...(x.children ?? []), c] } : x.children ? { ...x, children: insert(x.children, c) } : x));
}

function Reply({ postId, workId, parentId, yours, onDone, autoFocus }: { postId: string; workId: string; parentId?: string; yours: number; onDone: (c: Comment) => void; autoFocus?: boolean }) {
  const [body, setBody] = useState("");
  const [chapter, setChapter] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const act = useAct();
  const note = useNote();
  const book = useWorkToc(workId);
  const ch = chapter ?? yours;
  const max = Math.max(yours, ch, (book?.toc.length ?? 1) - 1);
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const c = await act(() => forum.comment(postId, { body: body.trim(), parent_id: parentId, chapter: ch }));
        setBusy(false);
        if (!c) return;
        if (c.chapter > ch) note(`The AI moved this to chapter ${c.chapter}, so no one is spoiled.`, "wax");
        setBody("");
        onDone({ ...c, parent_id: c.parent_id ?? parentId });
      }}
    >
      <textarea autoFocus={autoFocus} rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder={parentId ? "Reply…" : "Add to the thread…"} aria-label="Your reply" className={cx(inputCls, "resize-none")} />
      <div className="flex items-center justify-between gap-3">
        <label className="readout flex items-center gap-2 text-[9.5px]">
          TALKS ABOUT UP TO
          <select value={ch} onChange={(e) => setChapter(Number(e.target.value))} className="rounded bg-room-3 px-1.5 py-1 text-ivory">
            {Array.from({ length: max + 1 }, (_, i) => (
              <option key={i} value={i}>
                {i ? `CH ${i}` : "NOTHING"}
              </option>
            ))}
          </select>
        </label>
        <Button tone="wax" type="submit" disabled={!body.trim() || busy}>
          {busy ? "Checking…" : "Reply"}
        </Button>
      </div>
    </form>
  );
}

function CommentNode({ c, postId, workId, yours, onAdded, depth }: { c: Comment; postId: string; workId: string; yours: number; onAdded: (c: Comment) => void; depth: number }) {
  const [opened, setOpened] = useState<Comment | null>(null);
  const [replying, setReplying] = useState(false);
  const [gone, setGone] = useState(false);
  const x = opened ? { ...opened, children: c.children } : c;
  if (gone) return null;
  return (
    <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={spring} className={cx(depth > 0 && "border-l border-line pl-4")}>
      <CommentLine
        c={x}
        onOpen={setOpened}
        onBlocked={() => setGone(true)}
        onReply={() => setReplying((r) => !r)}
        workId={workId}
      />
      <AnimatePresence>
        {replying && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="pt-2">
              <Reply
                autoFocus
                postId={postId}
                workId={workId}
                parentId={c.id}
                yours={yours}
                onDone={(n) => {
                  setReplying(false);
                  onAdded(n);
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {x.children?.length ? (
        <div className="mt-3 space-y-3">
          {x.children.map((k) => (
            <CommentNode key={k.id} c={k} postId={postId} workId={workId} yours={yours} onAdded={onAdded} depth={Math.min(depth + 1, 6)} />
          ))}
        </div>
      ) : null}
    </motion.div>
  );
}

/** One comment, sealed or open. Also used by the reader's paragraph comments. */
export function CommentLine({ c, workId, onOpen, onReply, onBlocked }: { c: Comment; workId?: string; onOpen: (c: Comment) => void; onReply?: () => void; onBlocked?: () => void }) {
  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <Avatar user={c.author} size={22} />
        <Link to={`/u/${c.author.handle}`} className="text-[12.5px] text-ivory-2 hover:text-ivory">
          @{c.author.handle}
        </Link>
        <span className="readout text-[9px]">
          {ago(c.at)} · {chapterLabel(c.chapter)}
        </span>
        <span className="ml-auto">
          <SafetyMenu kind="comment" id={c.id} user={c.author} onBlocked={onBlocked} />
        </span>
      </div>
      {c.sealed ? (
        <Sealed<Comment> compact kind="comment" id={c.id} chapter={c.chapter} from={c.author} onOpen={onOpen} />
      ) : (
        <>
          <p className="font-serif text-[16px] leading-relaxed whitespace-pre-wrap text-ivory">{c.body}</p>
          <div className="mt-1.5 flex items-center gap-3">
            <Votes kind="comment" id={c.id} score={c.score} mine={c.my_vote} />
            {onReply && (
              <button type="button" onClick={onReply} className="readout inline-flex items-center gap-1 hover:text-ivory">
                <CornerDownRight size={11} /> REPLY
              </button>
            )}
            <span className="ml-auto">
              <FavouriteButton kind="comment" refId={c.id} workId={workId} chapter={c.chapter} text={c.body?.slice(0, 200)} />
            </span>
          </div>
        </>
      )}
    </div>
  );
}
