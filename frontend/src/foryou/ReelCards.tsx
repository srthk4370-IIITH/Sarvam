/** One form per kind of reel (PRD 7.15 FY2b): an unopened book's line that lights up as it is read, a
 *  reader's review, a discussion or theory poll from your own rooms, and a wax-sealed one. */
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, BookOpen, Lock, MessagesSquare, Pause, Play, Send } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { forYouApi, nameOf, type Reel, type ReelReply } from "@/lib/api-foryou";
import { forum, social, type Post } from "@/lib/api-social";
import { Avatar, Confirm, NotSent, useAct, useSend } from "@/social/common";
import { Votes, flairLabel } from "@/social/posts";
import { Cover } from "@/ui/Cover";
import { Button, Ink, cx, spring, useNote } from "@/ui/kit";
import { clipProgress } from "./audio";
import { FavouriteButton } from "./FavouriteButton";

export type CardProps = {
  r: Reel;
  active: boolean;
  /** this card's clip is sounding now */
  playing: boolean;
  onPlay?: () => void;
  audioNote?: string;
  onPatch: (patch: Partial<Reel>) => void;
};

const isTalk = (r: Reel) => r.kind === "theory" || r.kind === "discussion";

export function ReelCard(p: CardProps) {
  const { r } = p;
  const label = r.sealed ? "SEALED" : r.poll ? "THEORY POLL" : r.kind === "opening" ? (r.id.endsWith(":0") ? "HOW IT OPENS" : "FROM THE FIRST CHAPTER") : r.kind === "review" ? "A READER SAYS" : r.kind === "theory" ? "A THEORY" : "THE ROOM IS TALKING";
  return (
    <div className="flex h-full flex-col">
      <div className="readout flex justify-between gap-3 text-[9px]">
        <span className="shrink-0 text-maroon-3">{label}</span>
        {isTalk(r) && (
          <span className="flex min-w-0 gap-1 uppercase">
            <span className="truncate">{r.work?.title}</span>
            <span className="shrink-0">· CH {r.chapter}</span>
          </span>
        )}
      </div>
      {r.sealed ? <SealedReel {...p} /> : isTalk(r) ? <Talk {...p} /> : r.kind === "review" ? <Review {...p} /> : <Opening {...p} />}
    </div>
  );
}

/** Card backgrounds: each form is its own room. */
export const cardTone = (r: Reel) =>
  r.sealed
    ? "bg-[radial-gradient(90%_70%_at_50%_35%,rgba(124,20,38,0.55),rgba(10,4,6,0.97)_70%)] border-maroon-3/30"
    : isTalk(r)
      ? "bg-[linear-gradient(170deg,rgba(33,18,22,0.97),rgba(12,7,9,0.98))] border-line-2"
      : r.kind === "review"
        ? "bg-[radial-gradient(110%_70%_at_100%_0%,rgba(138,28,46,0.5),rgba(14,5,8,0.96)_60%)] border-maroon-3/25"
        : "bg-[radial-gradient(120%_80%_at_15%_0%,rgba(110,18,34,0.6),rgba(14,5,8,0.96)_62%)] border-line-2";

// ---------- a line, lit word by word ----------

/** Which word the voice is on: by its place in the clip when there is sound, else at a reading pace. */
function useLit(words: string[], active: boolean, playing: boolean, still: boolean) {
  const [lit, setLit] = useState(words.length);
  useEffect(() => {
    if (still || !active) return setLit(words.length);
    if (playing) {
      const ends: number[] = [];
      words.reduce((sum, w) => (ends.push(sum + w.length + 1), sum + w.length + 1), 0);
      const total = ends[ends.length - 1] || 1;
      let frame = 0;
      const tick = () => {
        const at = clipProgress() * total;
        const i = ends.findIndex((end) => end > at);
        setLit(i < 0 ? words.length : i);
        frame = requestAnimationFrame(tick);
      };
      tick();
      return () => cancelAnimationFrame(frame);
    }
    let i = 0;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      setLit(i);
      if (i >= words.length) return;
      t = setTimeout(step, /[.,;:!?—]$/.test(words[i]) ? 520 : 230);
      i++;
    };
    step();
    return () => clearTimeout(t);
  }, [words.length, active, playing, still]);
  return lit;
}

function Opening({ r, active, playing, onPlay, audioNote, onPatch }: CardProps) {
  const still = !!useReducedMotion();
  const words = (r.text ?? "").replace(/_/g, "").replace(/^["“]+|["”]+$/g, "").split(/\s+/);
  const lit = useLit(words, active, playing, still);
  return (
    <>
      <div className="scroll-thin my-4 flex min-h-0 flex-1 overflow-y-auto">
        <p className={cx("my-auto font-serif leading-snug italic", words.length > 18 ? "text-[1.6rem]" : "text-[2rem]")} aria-label={r.text}>
          {words.map((w, i) => (
            <span
              key={i}
              aria-hidden
              className={cx("transition-[color,text-shadow] duration-300", i > lit ? "text-ivory/25" : "text-ivory")}
              style={i === lit ? { textShadow: "0 0 22px rgba(226,100,120,0.95), 0 0 6px rgba(226,100,120,0.6)" } : undefined}
            >
              {w}{" "}
            </span>
          ))}
        </p>
      </div>
      {onPlay && (
        <button onClick={onPlay} aria-label={playing ? "Pause" : "Play"} className="mb-4 grid h-11 w-11 place-items-center rounded-full bg-maroon text-ivory hover:bg-maroon-2">
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
      )}
      {audioNote && <p className="mb-2 text-xs text-ivory-3">{audioNote}</p>}
      <TheBook r={r} onPatch={onPatch} />
    </>
  );
}

function Review({ r, onPatch }: CardProps) {
  return (
    <>
      <div className="mt-5 flex items-center gap-2.5">
        {r.by && <Avatar user={{ ...r.by, handle: r.by.handle ?? "", user_id: r.by.user_id ?? "" }} size={32} />}
        <span className="min-w-0 flex-1 truncate text-[13px] text-ivory-2">{r.by?.handle ? `@${r.by.handle}` : nameOf(r.by)}</span>
        <span role="img" aria-label={`${r.rating} out of 5`} className="text-maroon-3">
          {"★".repeat(r.rating ?? 0)}
          <span className="text-ivory/20">{"★".repeat(5 - (r.rating ?? 0))}</span>
        </span>
      </div>
      <div className="scroll-thin my-4 flex min-h-0 flex-1 overflow-y-auto">
        <p className={cx("my-auto font-serif leading-relaxed whitespace-pre-wrap text-ivory", (r.text?.length ?? 0) > 240 ? "text-[17px]" : "text-2xl")}>{r.text}</p>
      </div>
      <TheBook r={r} onPatch={onPatch} />
    </>
  );
}

/** The book a card is about: its cover, and the two ways to take it. */
function TheBook({ r, onPatch }: { r: Reel; onPatch: CardProps["onPatch"] }) {
  const later = useSend();
  return (
    <div className="border-t border-line pt-4">
      <div className="flex items-center gap-3">
        <Cover bookId={r.book_id ?? undefined} title={r.title ?? ""} author={r.author} small className="h-20 w-14 shrink-0" />
        <div className="min-w-0">
          <div className="line-clamp-2 font-serif text-xl leading-tight text-ivory">{r.title}</div>
          {r.author && <div className="truncate text-[13px] text-ivory-3">{r.author}</div>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link to={`/read/${r.book_id}`} className="inline-flex items-center gap-1.5 rounded-full bg-maroon px-4 py-2 text-sm text-ivory hover:bg-maroon-2">
          <BookOpen size={14} /> Start reading
        </Link>
        {later.state === "failed" ? (
          <NotSent onRetry={later.retry} />
        ) : (
          <Button disabled={later.state === "sent"} onClick={() => later.run(async () => (await forYouApi.reelLater(r.book_id!), onPatch({})))}>
            {later.state === "sent" ? "On your shelf" : "Later"}
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------- a discussion, or a theory to vote on ----------

function Talk({ r, active, onPatch }: CardProps) {
  const replies = r.replies ?? [];
  return (
    <>
      {r.by && (
        <div className="mt-4 flex items-center gap-2.5">
          <Avatar user={{ ...r.by, handle: r.by.handle ?? "", user_id: r.by.user_id ?? "" }} size={30} />
          <span className="min-w-0 truncate text-[13px] text-ivory-2">{r.by.handle ? `@${r.by.handle}` : nameOf(r.by)}</span>
          {r.flair && <span className="readout ml-auto shrink-0 rounded-full border border-line-2 px-2 py-0.5 text-[9px]">{flairLabel(r.flair as Post["flair"]).toUpperCase()}</span>}
        </div>
      )}
      <div className="scroll-thin my-3 min-h-0 flex-1 overflow-y-auto">
        {r.title && <h3 className="font-serif text-[1.55rem] leading-tight text-ivory">{r.title}</h3>}
        {r.text && <p className="mt-2 font-serif text-[16px] leading-relaxed whitespace-pre-wrap text-ivory-2">{r.text}</p>}
        {r.poll && <Poll r={r} onPatch={onPatch} />}
        <div className="mt-4 space-y-2">
          {replies.map((c, i) => (
            <motion.div
              key={c.id}
              initial={false}
              animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 26 }}
              transition={{ ...spring, delay: active ? 0.5 + i * 0.7 : 0 }}
              className={cx("rounded-2xl border border-line bg-white/[0.04] px-3.5 py-2.5", i % 2 === 1 && "ml-6")}
            >
              <div className="readout text-[9px]">{c.by.handle ? `@${c.by.handle}`.toUpperCase() : "A READER"}</div>
              <p className="mt-0.5 font-serif text-[15px] leading-snug text-ivory">{c.text}</p>
            </motion.div>
          ))}
          {!!r.sealed_replies && (
            <p className="readout inline-flex items-center gap-1.5 text-[9px]">
              <Lock size={10} /> {r.sealed_replies} {r.sealed_replies === 1 ? "REPLY IS" : "REPLIES ARE"} FROM FURTHER AHEAD
            </p>
          )}
          {r.comments === 0 && <p className="font-serif text-[15px] text-ivory-3 italic">Nobody has answered yet. Go first.</p>}
        </div>
      </div>
      <QuickReply r={r} onPatch={onPatch} />
      <Footer>
        {r.post_id && !r.poll && r.score != null && <Votes key={r.post_id} kind="post" id={r.post_id} score={r.score} mine={r.my_vote} />}
        <FavouriteButton kind="post" refId={r.post_id ?? r.id} workId={r.work?.work_id} chapter={r.chapter} title={r.title} text={r.text} size={20} />
        {r.post_id && (
          <Link to={`/post/${r.post_id}`} className="readout ml-auto inline-flex items-center gap-1.5 rounded-full bg-maroon px-3.5 py-2 text-ivory hover:bg-maroon-2">
            <MessagesSquare size={12} /> JOIN THE DISCUSSION{r.comments ? ` · ${r.comments}` : ""} <ArrowRight size={12} />
          </Link>
        )}
      </Footer>
    </>
  );
}

function Poll({ r, onPatch }: { r: Reel; onPatch: CardProps["onPatch"] }) {
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const poll = r.poll!;
  const mine = r.my_vote ?? 0;
  const total = poll.up + poll.down;
  async function vote(value: 1 | -1) {
    const next = mine === value ? 0 : value;
    setBusy(true);
    const done = await act(() => forum.vote("post", r.post_id!, next));
    setBusy(false);
    if (!done) return;
    onPatch({ my_vote: done.my_vote, score: done.score, poll: { up: poll.up - +(mine === 1) + +(next === 1), down: poll.down - +(mine === -1) + +(next === -1) } });
  }
  return (
    <div className="mt-4 space-y-2" role="group" aria-label="Poll">
      {([[1, "I think so", poll.up], [-1, "I don't buy it", poll.down]] as const).map(([value, label, n]) => {
        const share = total ? Math.round((n / total) * 100) : 0;
        return (
          <motion.button key={value} whileTap={{ scale: 0.97 }} disabled={busy} onClick={() => void vote(value)} aria-pressed={mine === value} className={cx("relative flex w-full items-center justify-between overflow-hidden rounded-xl border px-4 py-2.5 text-left", mine === value ? "border-maroon-3" : "border-line-2 hover:border-ivory-3")}>
            <motion.span aria-hidden className="absolute inset-y-0 left-0 bg-maroon/45" initial={false} animate={{ width: mine ? `${share}%` : "0%" }} transition={spring} />
            <span className="relative font-serif text-[17px] text-ivory">{label}</span>
            <span className="relative font-mono text-[12px] text-ivory-2">{mine ? `${share}%` : ""}</span>
          </motion.button>
        );
      })}
      <p className="readout text-[9px]">{mine ? `${total} ${total === 1 ? "READER HAS" : "READERS HAVE"} VOTED` : "VOTE TO SEE WHERE THE ROOM STANDS"}</p>
    </div>
  );
}

function QuickReply({ r, onPatch }: { r: Reel; onPatch: CardProps["onPatch"] }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const act = useAct();
  const note = useNote();
  // marked as talking about everything you have read, as the thread page does
  const chapter = r.your_chapter ?? r.chapter;
  if (!r.post_id) return null;
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!body.trim() || busy) return;
        setBusy(true);
        const c = await act(() => forum.comment(r.post_id!, { body: body.trim(), chapter }));
        setBusy(false);
        if (!c) return;
        setBody("");
        note(c.chapter > chapter ? `Posted. The AI moved it to chapter ${c.chapter}, so no one is spoiled.` : "Posted to the thread.", "wax");
        const mine: ReelReply = { id: c.id, by: c.author, text: c.body ?? "" };
        onPatch({ comments: (r.comments ?? 0) + 1, replies: [...(r.replies ?? []), mine] });
      }}
    >
      <input value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Say what you think…" aria-label={`Quick reply, marked up to chapter ${chapter}`} title={`Marked as talking about up to chapter ${chapter}`} className="min-w-0 flex-1 rounded-full border border-line-2 bg-transparent px-4 py-2 font-serif text-[15px] text-ivory placeholder:text-ivory-3 focus:border-maroon-3/60 focus:outline-none" />
      {busy ? (
        <Ink label="checking" />
      ) : (
        <button type="submit" disabled={!body.trim()} aria-label="Send reply" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-maroon text-ivory disabled:opacity-40">
          <Send size={14} />
        </button>
      )}
    </form>
  );
}

// ---------- sealed ----------

function SealedReel({ r, active, onPatch }: CardProps) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const act = useAct();
  const have = r.your_chapter ?? 0;
  async function open() {
    setBusy(true);
    const full = await act(async () => {
      const post = await social.unseal<Post>("post", r.post_id!);
      // replies from further ahead than you still arrive sealed, and are left out
      const thread = await forum.post(r.post_id!);
      return { post, comments: thread.comments };
    });
    setBusy(false);
    if (!full) return;
    const { post, comments } = full;
    const readable = comments.filter((c) => !c.sealed && c.body);
    onPatch({
      sealed: false,
      kind: post.flair === "theory" ? "theory" : "discussion",
      title: post.title,
      text: post.body,
      flair: post.flair ?? undefined,
      score: post.score,
      my_vote: post.my_vote,
      comments: post.comments,
      replies: readable.slice(0, 2).map((c) => ({ id: c.id, by: c.author, text: c.body! })),
      sealed_replies: comments.length - readable.length,
    });
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <motion.span
        initial={false}
        animate={active ? { scale: 1, rotate: 0 } : { scale: 0.5, rotate: -40 }}
        transition={{ type: "spring", stiffness: 220, damping: 14, delay: active ? 0.15 : 0 }}
        className="grid h-24 w-24 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#c4485a,#8e1f2f_60%,#4f0d17)] text-ivory shadow-[0_18px_50px_-12px_rgba(176,42,64,0.95),inset_0_0_0_6px_rgba(0,0,0,0.18)]"
      >
        <Lock size={30} />
      </motion.span>
      <p className="mt-7 max-w-[17ch] font-serif text-3xl leading-tight text-ivory">You'll unlock this at chapter {r.chapter}</p>
      <p className="mt-3 text-sm text-ivory-2">
        {r.by?.handle ? `@${r.by.handle}` : "A reader"} started a discussion{r.comments ? `, and ${r.comments} ${r.comments === 1 ? "reply is" : "replies are"} waiting` : ""}.
      </p>
      <div className="mt-6 w-44">
        <div className="h-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-maroon-3" style={{ width: `${Math.min(100, (have / Math.max(1, r.chapter)) * 100)}%` }} />
        </div>
        <div className="readout mt-2 text-[9px]">YOU ARE AT CHAPTER {have}</div>
      </div>
      <div className="mt-6">{busy ? <Ink label="breaking the seal…" /> : <Button onClick={() => setAsk(true)}>Open anyway</Button>}</div>
      <Confirm open={ask} onClose={() => setAsk(false)} title="Break the seal?" body={`This talks about chapter ${r.chapter}, which you haven't reached. It may spoil the story.`} yes="Open anyway" onYes={() => void open()} />
    </div>
  );
}

// ---------- shared ----------

function Footer({ children }: { children: ReactNode }) {
  return <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-3">{children}</div>;
}
