/** One form per kind of reel (PRD 7.15 FY2b): a line that lights up as it is read, a character's post,
 *  a live discussion, a theory poll, and a wax-sealed one from further ahead. */
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, BookOpen, Lock, MessageCircle, MessagesSquare, Phone, Send, User } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { nameOf, type Reel, type ReelReply } from "@/lib/api-foryou";
import { forum, social, type Post } from "@/lib/api-social";
import { Cameo } from "@/reader/People";
import { Avatar, Confirm, useAct } from "@/social/common";
import { Votes, flairLabel } from "@/social/posts";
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
  const label = r.sealed ? "SEALED" : r.poll ? "THEORY POLL" : LABEL[r.kind] ?? "FOR YOU";
  return (
    <div className="flex h-full flex-col">
      <div className="readout flex justify-between gap-3 text-[9px]">
        <span className="shrink-0 text-maroon-3">{label}</span>
        <span className="flex min-w-0 gap-1 uppercase">
          <span className="truncate">{r.work?.title}</span>
          <span className="shrink-0">· CH {r.chapter}</span>
        </span>
      </div>
      {r.sealed ? <SealedReel {...p} /> : isTalk(r) ? <Talk {...p} /> : r.kind === "character_post" ? <CharacterPost {...p} /> : <Line {...p} />}
    </div>
  );
}

const LABEL: Record<Reel["kind"], string> = {
  line: "SPOKEN IN THE BOOK",
  quote: "A LINE",
  character_post: "FROM THE BOOK'S PEOPLE",
  theory: "A THEORY",
  discussion: "THE ROOM IS TALKING",
  friend_line: "A FRIEND KEPT THIS",
};

/** Card backgrounds: each form is its own room. */
export const cardTone = (r: Reel) =>
  r.sealed
    ? "bg-[radial-gradient(90%_70%_at_50%_35%,rgba(124,20,38,0.55),rgba(10,4,6,0.97)_70%)] border-maroon-3/30"
    : isTalk(r)
      ? "bg-[linear-gradient(170deg,rgba(33,18,22,0.97),rgba(12,7,9,0.98))] border-line-2"
      : r.kind === "character_post"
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

function Line({ r, active, playing, onPlay, audioNote }: CardProps) {
  const still = !!useReducedMotion();
  const all = (r.text ?? "").replace(/_/g, "").replace(/^["“]+|["”]+$/g, "").split(/\s+/);
  // trimmed to fit the card; the full line is on its page
  const words = all.length > 34 ? [...all.slice(0, 34), "…"] : all;
  const lit = useLit(words, active, playing, still);
  const who = r.by?.character;
  const friend = r.kind === "friend_line";
  // a narration line has no speaker: credit the book (its author), never a character
  const speaker = who ?? (friend ? nameOf(r.by) : r.work?.author ? `From ${r.work.author}` : `From ${r.work?.title ?? "the book"}`);
  const ref = r.line_id ?? (r.book_id && r.position != null ? `${r.book_id}:${r.position}` : r.id);
  return (
    <>
      <div className="scroll-thin relative my-4 flex min-h-0 flex-1 overflow-y-auto">
        <span aria-hidden className="pointer-events-none absolute -top-6 -left-2 font-serif text-[9rem] leading-none text-maroon-3/15">
          “
        </span>
        <p className={cx("relative my-auto font-serif leading-snug italic", words.length > 18 ? "text-[1.75rem]" : "text-[2.25rem]")} aria-label={r.text}>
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
      {r.note && <p className="mb-3 border-l-2 border-maroon-3/60 pl-3 font-serif text-[16px] text-ivory-2">{r.note}</p>}
      <div className="flex items-center gap-3">
        <Cameo name={(who ?? (friend ? nameOf(r.by) : r.work?.title ?? "")).replace(/^@/, "") || "?"} size={40} live={playing && !still} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-serif text-lg text-ivory">{speaker}</div>
          {onPlay && (
            <button onClick={onPlay} className="readout inline-flex items-center gap-2 text-maroon-3">
              <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden>
                {[0, 1, 2, 3].map((b) => (
                  <motion.span key={b} className="w-[2px] rounded-full bg-maroon-3" animate={{ height: playing && !still ? [3, 12, 5, 9, 3] : 3 }} transition={playing ? { duration: 0.9, repeat: Infinity, delay: b * 0.12 } : {}} />
                ))}
              </span>
              {playing ? "PAUSE" : "HEAR IT"}
            </button>
          )}
        </div>
      </div>
      {audioNote && <p className="mt-2 text-xs text-ivory-3">{audioNote}</p>}
      <Footer>
        <FavouriteButton kind="line" refId={ref} bookId={r.book_id ?? undefined} workId={r.work?.work_id} chapter={r.chapter} text={r.text} title={r.work?.title} size={22} />
        {who && r.book_id && <Act to={`/read/${r.book_id}?talk=${encodeURIComponent(who)}`} icon={<MessageCircle size={13} />} label="ASK THEM" />}
        {friend && r.by?.handle && <Act to={`/u/${r.by.handle}`} icon={<User size={13} />} label="THEIR PAGE" />}
        {r.book_id && <Act to={`/read/${r.book_id}${r.position != null ? `?at=${r.position}` : ""}`} icon={<BookOpen size={13} />} label="OPEN IN BOOK" />}
      </Footer>
    </>
  );
}

// ---------- a character's post ----------

const MOODS = ["Felt that", "Not so sure", "Oh, you would"];
const moodKey = (id: string) => `bb:reel-mood:${id}`;

function CharacterPost({ r, active }: CardProps) {
  const name = r.by?.character ?? "Someone";
  const [mood, setMood] = useState(() => localStorage.getItem(moodKey(r.id)));
  const pick = (m: string) => {
    const next = mood === m ? null : m;
    setMood(next);
    if (next) localStorage.setItem(moodKey(r.id), next);
    else localStorage.removeItem(moodKey(r.id));
  };
  return (
    <>
      <div className="mt-6 flex items-center gap-4">
        <Cameo name={name} size={60} live={active} />
        <div className="min-w-0">
          <div className="truncate font-serif text-2xl text-ivory">{name}</div>
          <div className="readout text-[9px]">IN CHARACTER · AS OF CHAPTER {r.chapter}</div>
        </div>
      </div>
      <div className="scroll-thin my-5 min-h-0 flex-1 overflow-y-auto">
        <motion.p
          initial={false}
          animate={active ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.92, y: 16 }}
          transition={{ ...spring, delay: active ? 0.15 : 0 }}
          style={{ transformOrigin: "top left" }}
          className={cx("rounded-3xl rounded-tl-md border border-line-2 bg-white/[0.05] p-5 font-serif leading-snug text-ivory", (r.text?.length ?? 0) > 220 ? "text-xl" : "text-[1.7rem]")}
        >
          {r.text}
        </motion.p>
        <div className="mt-3 flex flex-wrap gap-2">
          {MOODS.map((m) => (
            <motion.button key={m} whileTap={{ scale: 0.9 }} onClick={() => pick(m)} aria-pressed={mood === m} className={cx("rounded-full border px-3 py-1 text-[12px]", mood === m ? "border-maroon-3 bg-maroon text-ivory" : "border-line-2 text-ivory-2 hover:text-ivory")}>
              {m}
            </motion.button>
          ))}
        </div>
      </div>
      <Footer>
        <FavouriteButton kind="post" refId={r.id} bookId={r.book_id ?? undefined} workId={r.work?.work_id} chapter={r.chapter} text={r.text} title={name} size={22} />
        {r.book_id && <Act to={`/read/${r.book_id}?talk=${encodeURIComponent(name)}`} icon={<MessageCircle size={13} />} label="REPLY" />}
        {r.book_id && <Act to={`/read/${r.book_id}?call=${encodeURIComponent(name)}`} icon={<Phone size={13} />} label="CALL" />}
        {r.book_id && <Act to={`/read/${r.book_id}${r.position != null ? `?at=${r.position}` : ""}`} icon={<BookOpen size={13} />} label="OPEN IN BOOK" />}
      </Footer>
    </>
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

function Act({ to, icon, label }: { to: string; icon: ReactNode; label: string }) {
  return (
    <Link to={to} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
      {icon} {label}
    </Link>
  );
}
