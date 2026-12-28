/** Friends and forums inside the book: send a line, friends' embers in the margin, paragraph comments. */
import { AnimatePresence, motion } from "motion/react";
import { RANK, useTimeUp, useTurn } from "@/moments/stage";
import { Copy, Link2, MessageSquare, Send, Share2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { demoSession } from "./auth";
import { forum, social, sendReading, subscribe, NEEDS_HANDLE, type Comment, type LineAhead, type LineLink, type MarginLine, type UserCard } from "@/lib/api-social";
import { Button, Ink, Panel, bouncy, cx, spring, useNote } from "@/ui/kit";
import { Avatar, Dialog, HoldToRecord, Oops, ReactButton, ReactionPills, Sealed, VoiceBubble, inputCls, quote25, useAct, useFetch, useMe, useReact } from "./common";
import { HandleForm } from "./HandleHost";
import { CommentLine } from "./PostPage";

export type Spot = { book_id: string; chapter: number; page: number };

/** Friends' lines and paragraph comment counts for the page on screen. Quiet if the server can't say. */
export function usePageSocial(bookId: string, chapter: number | undefined, page: number | undefined) {
  const [lines, setLines] = useState<MarginLine[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [ahead, setAhead] = useState<LineAhead[]>([]);
  const [rev, setRev] = useState(0);
  const reload = useCallback(() => setRev((r) => r + 1), []);
  useEffect(() => {
    addEventListener("bb:spoilers", reload);
    return () => removeEventListener("bb:spoilers", reload);
  }, [reload]);
  useEffect(() => {
    if (demoSession()) return; // no socket without an account
    return subscribe((ev) => {
      if (ev.type === "message" && ev.message.kind === "line") reload(); // a friend's line lands while reading
      else if (ev.type === "line_reaction") setLines((l) => l.map((x) => (x.id === ev.line_id ? { ...x, reactions: ev.reactions } : x)));
    });
  }, []);
  useEffect(() => {
    setLines([]);
    setCounts({});
    setAhead([]);
  }, [bookId, chapter, page]);
  useEffect(() => {
    if (chapter === undefined || page === undefined) return;
    let off = false;
    social
      .lines(bookId, chapter, page)
      .then((r) => !off && (setLines(r.lines), setAhead(r.ahead ?? [])))
      .catch(() => {});
    forum
      .paragraphCounts(bookId, chapter, page)
      .then((r) => !off && setCounts(r.counts))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [bookId, chapter, page, rev]);
  return { lines, ahead, counts, reload };
}

const useFriendTurn = (key: string, want: boolean, end: () => void) => {
  const turn = useTurn(key, RANK.friend, want);
  useTimeUp(turn, 7000, end);
  return turn;
};

const heard = new Set<string>(); // voice notes already announced this visit
const told = new Set<string>(); // lines and hints already mentioned this visit

/** A friend's line is waiting further on: who and which chapter, never the words. Goes by itself. */
export function LinesAhead({ lines }: { lines: LineAhead[] }) {
  const [shown, setShown] = useState<LineAhead | null>(null);
  useEffect(() => {
    const next = lines.find((l) => !told.has(`ahead-${l.id}`));
    if (!next) return;
    told.add(`ahead-${next.id}`);
    setShown(next);
  }, [lines]);
  const turn = useFriendTurn("line-ahead", !!shown, () => setShown(null));
  return createPortal(
    <AnimatePresence>
      {shown && turn && (
        <motion.button type="button" role="status" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={spring} onClick={() => setShown(null)} className="fixed inset-x-4 top-16 z-40 mx-auto flex w-fit max-w-sm items-center gap-2.5 rounded-full border border-maroon-3/40 bg-room-2 py-1.5 pr-4 pl-1.5 text-left">
          <Avatar user={shown.from} size={24} link={false} />
          <span className="text-[13px] text-ivory-2">
            {shown.from.display_name || `@${shown.from.handle}`} left you a line further on, in chapter {shown.chapter}
          </span>
        </motion.button>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Friends who marked a line in this passage: small embers in the left margin. */
export function FriendEmbers({ lines }: { lines: MarginLine[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [unsealed, setUnsealed] = useState<Record<string, MarginLine>>({});
  const { me } = useMe();
  const myId = me?.user?.user_id;
  // a friend's voice waits until you reach its line, then says it is here (R10, R16)
  useEffect(() => {
    if (!myId) return;
    for (const l of lines) {
      if (l.sealed || l.reached || !l.audio_url || l.from.user_id === myId || heard.has(l.id)) continue;
      heard.add(l.id);
      const who = l.from.display_name || `@${l.from.handle}`;
      dispatchEvent(new CustomEvent("bb:moment", { detail: { id: `voice-${l.id}`, type: "interrupt", kind: "friend_voice", who, why: "left a voice note on a line you just reached", title: `${who} has something to say here`, line: l.text ?? undefined, body: "Tap their ember beside the line to hear it.", position: l.position } }));
    }
  }, [lines, myId]);
  // same page: the first time you reach a line a friend sent you (the server says so once)
  const [reached, setReached] = useState<MarginLine | null>(null);
  useEffect(() => {
    const l = lines.find((x) => x.for_you && !x.sealed && !told.has(x.id));
    if (!l) return;
    told.add(l.id);
    setReached(l);
  }, [lines]);
  const turn = useFriendTurn(`line-reached:${reached?.id}`, !!reached, () => setReached(null));
  if (!lines.length) return null;
  const found = lines.find((l) => l.id === open);
  const line = found && (unsealed[found.id] ?? found);
  return (
    <span className="absolute top-[2em] -left-7 z-10 flex flex-col gap-1.5 font-sans not-italic sm:-left-12" style={{ textIndent: 0 }} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      {lines.slice(0, 3).map((l, i) => (
        <motion.button
          key={l.id}
          type="button"
          initial={{ opacity: 0, x: -14, scale: 0.4 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          whileHover={{ scale: 1.2 }}
          transition={{ ...spring, delay: 0.6 + i * 0.12 }}
          onClick={() => setOpen(l.id)}
          aria-label={l.sealed ? `A sealed line from @${l.from.handle}` : `A line from @${l.from.handle}`}
          className={cx("relative grid place-items-center rounded-full shadow-[0_0_14px_2px_rgba(226,100,120,0.55)]", l.for_you && "ring-2 ring-maroon-3")}
        >
          <Avatar user={l.from} size={20} link={false} />
          {l.sealed && <span aria-hidden className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #c4485a, #8e1f2f 60%, #4f0d17)" }} />}
        </motion.button>
      ))}
      {lines.length > 3 && <span className="readout text-center text-[9px]">+{lines.length - 3}</span>}
      <Dialog open={!!line} onClose={() => setOpen(null)} title={line ? `@${line.from.handle} marked this` : ""}>
        {line &&
          (line.sealed ? (
            <Sealed<MarginLine> kind="line" id={line.id} chapter={line.chapter} from={line.from} onOpen={(full) => setUnsealed((u) => ({ ...u, [line.id]: { ...line, ...full } }))} />
          ) : (
            <div className="space-y-3">
              {line.text && <blockquote className="border-l border-maroon-3/50 pl-3 font-serif text-lg text-ivory italic">“{quote25(line.text)}”</blockquote>}
              {line.note && <p className="font-serif text-[17px] text-ivory-2">{line.note}</p>}
              {line.audio_url && <VoiceBubble url={line.audio_url} transcript={line.transcript} />}
              <LineReactions key={line.id} line={line} />
            </div>
          ))}
        <div className="flex justify-end">
          <Button onClick={() => setOpen(null)}>Close</Button>
        </div>
      </Dialog>
      {createPortal(
        <AnimatePresence>
          {reached && turn && (
            <motion.button
              type="button"
              role="status"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={spring}
              onClick={() => (setOpen(reached.id), setReached(null))}
              className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-maroon-3/40 bg-room-2 px-4 py-3 text-left shadow-[0_30px_80px_-30px_rgba(0,0,0,1)]"
            >
              <Avatar user={reached.from} size={32} link={false} />
              <span className="min-w-0">
                <span className="block truncate font-serif text-[17px] text-ivory">{reached.from.display_name || `@${reached.from.handle}`} sent you this line</span>
                {(reached.note || reached.audio_url) && <span className="block truncate text-[13px] text-ivory-3">{reached.note || "Voice note"}</span>}
              </span>
            </motion.button>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </span>
  );
}

function LineReactions({ line }: { line: MarginLine }) {
  const [reactions, setReactions] = useState(line.reactions);
  const [picking, setPicking] = useState(false);
  useEffect(() => setReactions(line.reactions), [line.reactions]);
  const react = useReact((r) => social.reactLine(line.id, r), reactions, setReactions);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ReactButton open={picking} setOpen={setPicking} mine={reactions?.find((r) => r.mine)?.reaction} onPick={react} />
      <ReactionPills reactions={reactions} onPick={react} />
    </div>
  );
}

/** Friends with this same book open right now, small in the reader's top line. Never where they are. */
export function ReadingNow({ bookId }: { bookId: string }) {
  const [friends, setFriends] = useState<UserCard[]>([]);
  const [open, setOpen] = useState<UserCard | null>(null);
  const say = useNote();
  const act = useAct();
  useEffect(() => {
    if (demoSession()) return;
    setFriends([]);
    const off = subscribe((ev) => {
      if (ev.type === "together" && ev.book_id === bookId) setFriends(ev.friends);
      else if (ev.type === "open") sendReading(bookId);
      else if (ev.type === "notify") say(ev.text);
    });
    sendReading(bookId);
    const beat = setInterval(() => sendReading(bookId), 30000);
    const back = () => !document.hidden && sendReading(bookId); // a phone waking up says so at once
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      clearInterval(beat);
      sendReading(null);
      off();
    };
  }, [bookId, say]);
  // said once when a friend turns up: a 24px face alone goes unnoticed
  const told = useRef(new Set<string>());
  useEffect(() => {
    for (const u of friends)
      if (!told.current.has(u.user_id)) {
        told.current.add(u.user_id);
        say(`${u.display_name || `@${u.handle}`} is reading this too.`);
      }
  }, [friends, say]);
  if (!friends.length) return null;
  const name = (u: UserCard) => u.display_name || `@${u.handle}`;
  return (
    <div className="flex items-center -space-x-1.5">
      <span className="mr-3 max-w-32 truncate text-xs text-ivory-2">
        {name(friends[0]).split(" ")[0]}
        {friends.length > 1 ? ` +${friends.length - 1}` : ""} here too
      </span>
      {friends.slice(0, 3).map((u) => (
        <button key={u.user_id} type="button" onClick={() => setOpen(u)} aria-label={`${name(u)} is reading too`} className="rounded-full ring-2 ring-room">
          <Avatar user={u} size={24} link={false} />
        </button>
      ))}
      <Dialog open={!!open} onClose={() => setOpen(null)} title={open ? `${name(open)} is reading too` : ""}>
        <div className="flex justify-end gap-2">
          <Button tone="quiet" onClick={() => setOpen(null)}>
            Close
          </Button>
          <Button
            tone="wax"
            onClick={() => {
              const to = open!;
              setOpen(null);
              void act(async () => {
                await social.wave(to.handle, bookId);
                say(`You waved to ${name(to)}.`);
              });
            }}
          >
            Wave
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

/** Wattpad-style count beside a paragraph; with none yet, a faint mark appears on hover. */
export function ParagraphBubble({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <motion.button
      type="button"
      initial={{ scale: 0.6 }}
      animate={{ scale: 1 }}
      whileHover={{ scale: 1.15 }}
      transition={bouncy}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label={count ? `${count} ${count === 1 ? "reader" : "readers"} stopped here` : "Comment on this paragraph"}
      style={{ textIndent: 0 }}
      className={cx(
        "group/b absolute -right-6 bottom-0 z-10 flex h-5 min-w-5 items-center justify-center rounded-md border px-1 font-mono text-[10px] leading-none not-italic sm:-right-11",
        // always there, so touch screens find it; the ::after widens the thumb target
        "after:absolute after:-inset-2",
        count ? "border-maroon-3/60 bg-maroon/30 text-ivory hover:border-maroon-3" : "border-transparent text-maroon-3 opacity-55 group-hover/p:opacity-90 hover:!opacity-100 focus:opacity-100",
      )}
    >
      {count || <MessageSquare size={11} />}
      {count > 0 && (
        <span aria-hidden className="pointer-events-none absolute right-0 bottom-full mb-1 hidden rounded-md border border-line-2 bg-room px-2 py-1 whitespace-nowrap text-ivory-2 group-hover/b:block group-focus-visible/b:block">
          {count} {count === 1 ? "reader" : "readers"} stopped here
        </span>
      )}
    </motion.button>
  );
}

export function ParagraphPanel({ bookId, start, onClose, onPosted }: { bookId: string; start: number | null; onClose: () => void; onPosted: () => void }) {
  return (
    <Panel open={start != null} onClose={onClose} kicker="this paragraph · only what you're allowed to see" title="Readers said">
      {start != null && <ParagraphComments key={start} bookId={bookId} start={start} onPosted={onPosted} />}
    </Panel>
  );
}

function ParagraphComments({ bookId, start, onPosted }: { bookId: string; start: number; onPosted: () => void }) {
  const data = useFetch(() => forum.paragraph(bookId, start), [bookId, start]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState("");
  const act = useAct();
  return (
    <div className="space-y-5">
      <form
        className="space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const said = body.trim();
          setBusy(true);
          setBody(""); // shown below at once, put back if it is refused
          setPending(said);
          const c = await act(() => forum.paragraphComment(bookId, start, said));
          setBusy(false);
          setPending("");
          if (!c) return setBody(said);
          data.setData({ comments: [...(data.data?.comments ?? []), c] });
          onPosted();
        }}
      >
        <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What did this paragraph do to you?" aria-label="Comment on this paragraph" className={cx(inputCls, "resize-none")} />
        <div className="flex justify-end">
          <Button tone="wax" type="submit" disabled={!body.trim() || busy}>
            {busy ? "Checking…" : "Comment"}
          </Button>
        </div>
      </form>
      {pending && (
        <div className="font-serif text-[17px] text-ivory-2 opacity-60">
          {pending}
          <span className="readout ml-2 text-[9px]">POSTING</span>
        </div>
      )}
      <Oops error={data.error} onRetry={data.reload} />
      {!data.data && !data.error && <Ink />}
      {data.data && !data.data.comments.length && !pending && <p className="font-serif text-ivory-3 italic">No one has said anything here yet.</p>}
      {data.data?.comments.map((c) => (
        <Thread key={c.id} bookId={bookId} start={start} c={c} onChanged={data.reload} />
      ))}
    </div>
  );
}

/** One paragraph comment with its replies. */
function Thread({ bookId, start, c, onChanged }: { bookId: string; start: number; c: Comment; onChanged: () => void }) {
  const [opened, setOpened] = useState<Comment | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const act = useAct();
  return (
    <div>
      <CommentLine c={opened ?? c} onOpen={setOpened} onBlocked={onChanged} onReply={() => setReply((r) => (r === null ? "" : null))} />
      {reply !== null && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act(() => forum.paragraphComment(bookId, start, reply.trim(), c.id))) {
              setReply(null);
              onChanged();
            }
          }}
        >
          <input autoFocus value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply…" aria-label="Reply" className={inputCls} />
          <Button tone="wax" type="submit" disabled={!reply.trim()}>
            Reply
          </Button>
        </form>
      )}
      {!!c.children?.length && (
        <div className="mt-3 space-y-3 border-l border-line pl-4">
          {c.children.map((k) => (
            <Thread key={k.id} bookId={bookId} start={start} c={k} onChanged={onChanged} />
          ))}
        </div>
      )}
    </div>
  );
}

export type LineToSend = { text: string; position: number; chapter: number };

export function SendLineSheet({ bookId, line, onClose, onSent }: { bookId: string; line: LineToSend | null; onClose: () => void; onSent: () => void }) {
  return (
    <Panel open={!!line} onClose={onClose} kicker="send a line" title="Pass it on">
      {line && <SendForm key={line.position + line.text} bookId={bookId} line={line} onClose={onClose} onSent={onSent} />}
    </Panel>
  );
}

/** One sheet: friends get it in their chat, nobody picked makes a link, or it goes to the book's community. */
function SendForm({ bookId, line, onClose, onSent }: { bookId: string; line: LineToSend; onClose: () => void; onSent: () => void }) {
  const friends = useFetch(() => social.friends(), []);
  const [to, setTo] = useState<string[]>([]);
  const [community, setCommunity] = useState(false);
  const [note, setNote] = useState("");
  const [voice, setVoice] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<LineLink | null>(null);
  const say = useNote();
  const act = useAct();
  const quote = quote25(line.text);
  const words = note.trim();
  const sharing = typeof navigator.share === "function";

  async function submit() {
    setBusy(true);
    if (community) {
      const post = await act(() => forum.postLine({ line: quote.replace(/…$/, ""), line_book_id: bookId, line_position: line.position, body: words, chapter: line.chapter }, voice));
      if (post) {
        say("Posted to the community.", "wax");
        onClose();
      }
    } else if (to.length) {
      const r = await act(() => social.sendLine({ book_id: bookId, position: line.position, text: quote, note: words || undefined, to, chapter: line.chapter }, voice));
      if (r) {
        say(`Sent to ${to.map((h) => `@${h}`).join(", ")}.`, "wax");
        onSent();
        onClose();
      }
    } else {
      // the server cuts it to what this book allows
      const made = await act(() => social.link({ book_id: bookId, position: line.position, text: line.text.trim().split(/\s+/).slice(0, 60).join(" "), message: words }, voice));
      if (made) {
        setLink(made);
        if (!sharing) copy(made);
      }
    }
    setBusy(false);
  }
  const full = (l: LineLink) => new URL(l.url, location.origin).href;
  const copy = (l: LineLink) => void navigator.clipboard?.writeText(full(l)).then(() => say("Link copied.")).catch(() => {});

  if (link)
    return (
      <div className="space-y-5">
        <blockquote className="rounded-xl border border-line-2 bg-leaf px-4 py-3 font-serif text-lg text-ivory italic">“{link.quote}”</blockquote>
        <input readOnly value={full(link)} aria-label="Link to this line" onFocus={(e) => e.target.select()} className={inputCls} />
        <div className="flex gap-2">
          {sharing && (
            <Button tone="wax" onClick={() => void navigator.share({ title: link.title, url: full(link) }).catch(() => {})} className="flex-1">
              <Share2 size={14} /> Share
            </Button>
          )}
          <Button tone={sharing ? "ghost" : "wax"} onClick={() => copy(link)} className="flex-1">
            <Copy size={14} /> Copy link
          </Button>
        </div>
      </div>
    );

  return (
    <div className="space-y-5">
      <blockquote className="rounded-xl border border-line-2 bg-leaf px-4 py-3 font-serif text-lg text-ivory italic">“{quote}”</blockquote>
      {!community && (
        <div className="space-y-2">
          <div className="kicker">To</div>
          {friends.error && NEEDS_HANDLE.test(friends.error) ? <HandleForm onDone={friends.reload} /> : <Oops error={friends.error} onRetry={friends.reload} />}
          {!friends.data && !friends.error && <Ink />}
          <div className="flex flex-wrap gap-2">
            {friends.data?.friends.map((f) => {
              const on = to.includes(f.handle);
              return (
                <motion.button
                  type="button"
                  key={f.user_id}
                  whileTap={{ scale: 0.92 }}
                  aria-pressed={on}
                  onClick={() => setTo(on ? to.filter((h) => h !== f.handle) : [...to, f.handle])}
                  className={cx("flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-[13px]", on ? "border-maroon-3 bg-maroon/30 text-ivory" : "border-line-2 text-ivory-2")}
                >
                  <Avatar user={f} size={24} link={false} />@{f.handle}
                </motion.button>
              );
            })}
          </div>
        </div>
      )}
      <textarea rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={community ? "Your own words" : "Message (optional)"} aria-label={community ? "Your own words" : "Message"} className={cx(inputCls, "resize-none")} />
      <div className="flex items-center gap-3">
        <HoldToRecord onVoice={setVoice} disabled={busy} max={59} />
        {voice ? (
          <span className="flex items-center gap-2 text-sm text-ivory-2">
            Voice note attached
            <button type="button" onClick={() => setVoice(null)} aria-label="Remove voice note" className="p-1 text-ivory-3 hover:text-ivory">
              <X size={14} />
            </button>
          </span>
        ) : (
          <span className="text-xs text-ivory-3">Hold to add your voice (optional).</span>
        )}
      </div>
      {(community || !!to.length) && <p className="text-xs text-ivory-3">Readers who haven't reached chapter {line.chapter} get it sealed.</p>}
      <Button tone="wax" disabled={busy} onClick={() => void submit()} className="w-full">
        {community || to.length ? <Send size={14} /> : <Link2 size={14} />}
        {busy ? "Sending…" : community ? "Post" : to.length ? "Send" : sharing ? "Share link" : "Copy link"}
      </Button>
      <Button tone="quiet" disabled={busy} onClick={() => setCommunity(!community)} className="w-full">
        {community ? "Back to friends" : "Post to this book's community"}
      </Button>
    </div>
  );
}
