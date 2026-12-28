import { AnimatePresence, motion } from "motion/react";
import { ArrowBigDown, ArrowBigUp, MessageSquare } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { forum, type Flair, type Post } from "@/lib/api-social";
import { FavouriteButton } from "@/foryou/FavouriteButton";
import { Count } from "@/ui/fx";
import { bouncy, cx, spring } from "@/ui/kit";
import { Avatar, Byline, NotSent, SafetyMenu, Sealed, VoiceBubble, ago, chapterLabel, useSend } from "./common";

export const FLAIRS: { id: Flair; label: string }[] = [
  { id: "theory", label: "Theory" },
  { id: "question", label: "Question" },
  { id: "discussion", label: "Discussion" },
  { id: "fan_take", label: "Fan take" },
  { id: "meme", label: "Meme" },
  { id: "review", label: "Review" },
];
export const flairLabel = (f?: Flair | null) => FLAIRS.find((x) => x.id === f)?.label ?? "";

export function Votes({ kind, id, score = 0, mine = 0 }: { kind: "post" | "comment"; id: string; score?: number; mine?: -1 | 0 | 1 }) {
  const [v, setV] = useState({ score, mine });
  const [burst, setBurst] = useState(0);
  const vote = useSend();
  function cast(value: 1 | -1) {
    const next = v.mine === value ? 0 : value;
    setV({ score: v.score - v.mine + next, mine: next });
    if (next === 1) setBurst((b) => b + 1);
    vote.run(() => forum.vote(kind, id, next).then((r) => setV({ score: r.score, mine: r.my_vote })));
  }
  return (
    <span className="relative inline-flex items-center gap-0.5 rounded-full border border-line px-1" onClick={(e) => e.stopPropagation()}>
      <motion.button type="button" whileTap={{ y: -5, scale: 1.3 }} transition={bouncy} onClick={() => cast(1)} aria-label="Upvote" aria-pressed={v.mine === 1} className={cx("p-1", v.mine === 1 ? "text-maroon-3" : "text-ivory-3 hover:text-ivory")}>
        <ArrowBigUp size={15} fill={v.mine === 1 ? "currentColor" : "none"} />
      </motion.button>
      <AnimatePresence>
        {burst > 0 && (
          <span key={burst} aria-hidden className="pointer-events-none absolute top-1/2 left-3">
            {Array.from({ length: 6 }, (_, i) => (
              <motion.span
                key={i}
                className="absolute h-1 w-1 rounded-full bg-maroon-3"
                initial={{ x: 0, y: 0, opacity: 1 }}
                animate={{ x: Math.cos((i / 6) * Math.PI * 2) * 18, y: Math.sin((i / 6) * Math.PI * 2) * 18, opacity: 0 }}
                transition={{ duration: 0.6, ease: "easeOut" }}
              />
            ))}
          </span>
        )}
      </AnimatePresence>
      <Count value={v.score} className="min-w-5 text-center font-mono text-[12px] text-ivory" />
      <motion.button type="button" whileTap={{ y: 5, scale: 1.3 }} transition={bouncy} onClick={() => cast(-1)} aria-label="Downvote" aria-pressed={v.mine === -1} className={cx("p-1", v.mine === -1 ? "text-ivory" : "text-ivory-3 hover:text-ivory")}>
        <ArrowBigDown size={15} fill={v.mine === -1 ? "currentColor" : "none"} />
      </motion.button>
      {vote.state === "failed" && <NotSent onRetry={vote.retry} />}
    </span>
  );
}

export function PostCard({ post, full, onBlocked, onUnsealed }: { post: Post; full?: boolean; onBlocked?: () => void; onUnsealed?: (p: Post) => void }) {
  const [opened, setOpened] = useState<Post | null>(null);
  const p = opened ?? post;
  return (
    <motion.article layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="rounded-2xl border border-line bg-room-2/70 p-5 backdrop-blur-xl">
      <div className="mb-3 flex items-center gap-2.5">
        <Avatar user={p.author} size={28} />
        <Byline user={p.author} />
        <span className="readout text-[9.5px]">{ago(p.at)}</span>
        <span className="ml-auto flex items-center gap-2">
          {!p.sealed && p.flair && <span className="readout rounded-full border border-line-2 px-2 py-0.5 text-[9px]">{flairLabel(p.flair).toUpperCase()}</span>}
          <span className="readout text-[9.5px] text-maroon-3">{chapterLabel(p.chapter)}</span>
          {p.author.handle && <SafetyMenu kind="post" id={p.id} user={p.author} onBlocked={onBlocked} />}
        </span>
      </div>
      {p.sealed ? (
        <Sealed<Post>
          kind="post"
          id={p.id}
          chapter={p.chapter}
          from={p.author}
          onOpen={(x) => {
            setOpened(x);
            onUnsealed?.(x);
          }}
        />
      ) : (
        <>
          {full ? (
            <h1 className="font-serif text-3xl leading-tight text-ivory">{p.title}</h1>
          ) : (
            <Link to={`/post/${p.id}`} className="block font-serif text-2xl leading-tight text-ivory hover:text-maroon-3">
              {p.title}
            </Link>
          )}
          {p.body && <p className={cx("mt-2 font-serif text-[17px] leading-relaxed whitespace-pre-wrap text-ivory-2", !full && "line-clamp-3")}>{p.body}</p>}
          {p.audio_url && (
            <div className="mt-3">
              <VoiceBubble url={p.audio_url} />
            </div>
          )}
          <div className="mt-4 flex items-center gap-3 border-t border-line pt-3">
            <Votes key={p.id} kind="post" id={p.id} score={p.score} mine={p.my_vote} />
            <Link to={`/post/${p.id}`} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
              <MessageSquare size={12} /> {p.comments ?? 0}
            </Link>
            <span className="ml-auto">
              <FavouriteButton kind="post" refId={p.id} workId={p.work_id} chapter={p.chapter} title={p.title} text={p.body?.slice(0, 200)} />
            </span>
          </div>
        </>
      )}
    </motion.article>
  );
}
