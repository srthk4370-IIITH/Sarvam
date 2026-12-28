import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Reply, SendHorizontal, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { social, sendTyping, subscribe, type Chat, type Message } from "@/lib/api-social";
import { FavouriteButton } from "@/foryou/FavouriteButton";
import { Button, Ink, cx, spring } from "@/ui/kit";
import { cachedChat, keepChat } from "./chatCache";
import { ClubHeader } from "./Club";
import { Avatar, HoldToRecord, NotSent, Oops, QuoteCard, ReactButton, ReactionPills, SafetyMenu, Sealed, VoiceBubble, ago, inputCls, socialError, useAct, useBooks, useHold, useReact, useSend } from "./common";

const merge = (list: Message[], more: Message[]) => [...new Map([...list, ...more].map((m) => [m.id, m])).values()].sort((a, b) => a.at - b.at);

/** Mine, on screen before the server has it. */
type Pending = { key: string; text?: string; voice?: Blob; replyTo?: Message; failed?: boolean };

const day = (at: number) => new Date(at * 1000).toDateString();
function dayLabel(at: number) {
  const d = new Date(at * 1000);
  const before = new Date();
  before.setDate(before.getDate() - 1);
  if (d.toDateString() === new Date().toDateString()) return "Today";
  if (d.toDateString() === before.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
/** One person, moments apart: shown as one run. */
const sameRun = (a?: Message, b?: Message) => !!a && !!b && a.kind !== "system" && b.kind !== "system" && a.from.user_id === b.from.user_id && b.at - a.at < 300 && day(a.at) === day(b.at);

const snippet = (m: Message) => (m.sealed ? `From chapter ${m.chapter ?? m.line?.chapter ?? "?"}` : m.kind === "voice" ? m.transcript || "Voice note" : m.kind === "line" ? `“${m.line?.text ?? ""}”` : (m.text ?? ""));

export function ChatView({ chatId, chat, myId }: { chatId: string; chat?: Chat; myId?: string }) {
  const [list, setList] = useState<Message[] | null>(() => cachedChat(chatId)?.messages ?? null);
  const [error, setError] = useState("");
  const [next, setNext] = useState<string | number | null | undefined>(() => cachedChat(chatId)?.next);
  const [typing, setTyping] = useState("");
  const [text, setText] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [club, setClub] = useState<Chat | null>(null);
  const books = useBooks();
  const act = useAct();
  const join = useSend();
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const lastId = useRef("");
  const typedAt = useRef(0);
  const loadingOlder = useRef(false);
  const heightBefore = useRef(0);
  const wentBack = useRef(false);

  const markRead = useCallback(() => {
    social
      .read(chatId)
      .then(() => dispatchEvent(new Event("bb:unread")))
      .catch(() => {});
  }, [chatId]);

  const load = useCallback(() => {
    social
      .messages(chatId)
      .then((r) => {
        setError("");
        keepChat(chatId, r);
        setList((l) => merge(l ?? [], r.messages));
        if (!wentBack.current) setNext(r.next); // a refresh must not rewind the older pages already shown
        markRead();
      })
      .catch((e) => setError(socialError(e)));
  }, [chatId, markRead]);

  const older = useCallback(() => {
    const el = scroller.current;
    if (!el || !next || loadingOlder.current || el.scrollTop > 600) return;
    loadingOlder.current = true;
    wentBack.current = true;
    social
      .messages(chatId, next)
      .then((r) => {
        heightBefore.current = el.scrollHeight - el.scrollTop;
        setList((l) => merge(l ?? [], r.messages));
        setNext(r.next);
      })
      .catch((e) => setError(socialError(e)))
      .finally(() => (loadingOlder.current = false));
  }, [chatId, next]);

  useEffect(() => {
    load();
    let t: ReturnType<typeof setTimeout>;
    const off = subscribe((ev) => {
      if (ev.type === "open") load(); // catch up after a drop
      else if (ev.type === "message" && ev.chat_id === chatId) {
        setList((l) => merge(l ?? [], [ev.message]));
        setPending((p) => p.filter((x) => !(x.text && x.text === ev.message.text)));
        setTyping("");
        markRead();
      } else if (ev.type === "reaction" && ev.chat_id === chatId) {
        setList((l) => l && l.map((x) => (x.id === ev.message_id ? { ...x, reactions: ev.reactions } : x)));
      } else if (ev.type === "typing" && ev.chat_id === chatId) {
        const who = typeof ev.user === "string" ? ev.user : ev.user?.handle;
        setTyping(who || "someone");
        clearTimeout(t);
        t = setTimeout(() => setTyping(""), 3000);
      }
    });
    addEventListener("bb:spoilers", load);
    return () => {
      off();
      clearTimeout(t);
      removeEventListener("bb:spoilers", load);
    };
  }, [chatId, load, markRead]);

  const isClub = chat?.kind === "club" || !!club;
  useEffect(() => {
    if (chat?.kind === "dm" || chatId.startsWith("dm")) return;
    social
      .club(chatId)
      .then((c) => c.club && setClub(c))
      .catch(() => {});
  }, [chatId, chat?.kind]);

  // stay at the newest message; loading older ones must not yank the view
  useLayoutEffect(() => {
    const el = scroller.current;
    const last = pending.at(-1)?.key ?? list?.at(-1)?.id ?? "";
    if (el && heightBefore.current) el.scrollTop = el.scrollHeight - heightBefore.current;
    else if (el && last !== lastId.current) el.scrollTop = el.scrollHeight;
    heightBefore.current = 0;
    lastId.current = last;
    older(); // a short page doesn't fill the screen: there'd be nothing to scroll
  }, [list, pending, older]);

  const info = club ?? chat;
  const myChapter = club?.club?.members_progress.find((p) => p.user.user_id === myId)?.chapter;
  const context = isClub && info?.work ? { work_id: info.work.work_id, chapter: myChapter ?? 0 } : undefined;
  const member = !club || !myId || club.members.some((m) => m.user_id === myId);
  const joined = member || join.state === "sent";
  const other = chat?.kind === "dm" ? chat.members.find((m) => m.user_id !== myId) : undefined;

  function deliver(p: Pending) {
    setPending((all) => [...all.filter((x) => x.key !== p.key), { ...p, failed: false }]);
    (p.voice ? social.sendVoice(chatId, p.voice, context?.work_id, context?.chapter, p.replyTo?.id) : social.sendText(chatId, { text: p.text!, ...context, reply_to: p.replyTo?.id }))
      .then((m) => {
        setPending((all) => all.filter((x) => x.key !== p.key));
        setList((l) => merge(l ?? [], [m]));
      })
      .catch((e) => {
        setPending((all) => all.map((x) => (x.key === p.key ? { ...x, failed: true } : x)));
        void act(() => Promise.reject(e)); // say why
      });
  }
  function post(what: { text?: string; voice?: Blob }) {
    deliver({ key: `${Date.now()}-${Math.random()}`, replyTo: replyTo ?? undefined, ...what });
    setReplyTo(null);
  }
  function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    post({ text: body });
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Link to="/chats" aria-label="All chats" className="p-1 text-ivory-3 md:hidden">
          <ArrowLeft size={16} />
        </Link>
        {other && <Avatar user={other} size={30} />}
        <div className="min-w-0 flex-1">
          <div className="truncate font-serif text-xl text-ivory">{info?.title || (other ? other.display_name || `@${other.handle}` : "Chat")}</div>
          {isClub && info?.work && <div className="readout truncate text-[9.5px]">{info.work.title.toUpperCase()} · {info.members.length} {info.members.length === 1 ? "READER" : "READERS"}</div>}
        </div>
        {other && <SafetyMenu kind="user" id={other.user_id} user={other} />}
      </header>
      {club?.club && <ClubHeader chat={club} myId={myId} onChange={setClub} />}
      <div ref={scroller} onScroll={older} className="scroll-thin flex-1 overflow-y-auto px-4 py-4">
        {next && list && <Ink />}
        {!joined ? <p className="pt-10 text-center font-serif text-lg text-ivory-3 italic">You're invited. Join to see what's being said.</p> : <Oops error={error} onRetry={load} />}
        {joined && !list && !error && <Ink />}
        {list && !list.length && <p className="pt-10 text-center font-serif text-lg text-ivory-3 italic">Nothing yet. A line, a voice note, or just hello.</p>}
        {list?.map((m, i) => (
          <Fragment key={m.id}>
            {(!list[i - 1] || day(list[i - 1].at) !== day(m.at)) && <div className="readout py-3 text-center text-[9.5px]">{dayLabel(m.at).toUpperCase()}</div>}
            <Bubble
              m={m}
              mine={m.from?.user_id === myId}
              club={isClub}
              books={books}
              first={!sameRun(list[i - 1], m)}
              last={!sameRun(m, list[i + 1])}
              onReply={() => {
                setReplyTo(m);
                input.current?.focus();
              }}
              onOpen={(full) => setList((l) => (l ?? []).map((x) => (x.id === m.id ? { ...x, ...full } : x)))}
            />
          </Fragment>
        ))}
        {pending.map((p) => (
          <div key={p.key} className="mt-2 flex flex-col items-end gap-1">
            <div className="max-w-[80%] rounded-2xl border border-maroon-3/30 bg-maroon/25 px-3.5 py-2 [overflow-wrap:anywhere]">
              {p.replyTo && <Quoted m={p.replyTo} />}
              {p.voice ? <OwnVoice blob={p.voice} sending={!p.failed} /> : <p className={cx("font-serif text-[16px] leading-snug whitespace-pre-wrap text-ivory", !p.failed && "opacity-60")}>{p.text}</p>}
            </div>
            {p.failed && <NotSent onRetry={() => deliver(p)} />}
          </div>
        ))}
      </div>
      <AnimatePresence>
        {typing && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="px-4 pb-1" role="status">
            <Ink label={`${typing} is writing`} />
          </motion.div>
        )}
      </AnimatePresence>
      {!joined ? (
        <div className="border-t border-line p-4 text-center">
          {join.state === "failed" ? (
            <NotSent onRetry={join.retry} />
          ) : (
            <Button
              tone="wax"
              onClick={() =>
                join.run(async () => {
                  await social.joinClub(chatId);
                  setClub(await social.club(chatId));
                  load();
                  dispatchEvent(new Event("bb:unread"));
                })
              }
            >
              Join this club
            </Button>
          )}
        </div>
      ) : error && !list ? null : (
        <div className="border-t border-line p-3">
        {replyTo && (
          <div className="mb-2 flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <Quoted m={replyTo} />
            </div>
            <button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)} className="p-1 text-ivory-3 hover:text-ivory">
              <X size={14} />
            </button>
          </div>
        )}
        <form onSubmit={send} className="flex items-center gap-2">
          <input
            ref={input}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (Date.now() - typedAt.current > 2000) {
                typedAt.current = Date.now();
                sendTyping(chatId);
              }
            }}
            placeholder="Write…"
            aria-label="Message"
            className={inputCls}
          />
          <HoldToRecord onVoice={(b) => post({ voice: b })} />
          <Button tone="wax" type="submit" aria-label="Send" disabled={!text.trim()} className="h-10 w-10 shrink-0 !p-0">
            <SendHorizontal size={15} />
          </Button>
        </form>
        </div>
      )}
    </div>
  );
}

/** A voice note of mine that the server doesn't have yet: playable from the recording itself. */
function OwnVoice({ blob, sending }: { blob: Blob; sending: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return (
    <div className="space-y-1">
      <audio controls src={url || undefined} className="h-9 max-w-full" aria-label="Your voice note" />
      {sending && <p className="readout text-[9px]">SENDING…</p>}
    </div>
  );
}

function Quoted({ m }: { m: Message }) {
  return (
    <button type="button" onClick={() => document.getElementById(`m-${m.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })} className="mb-1 block w-full border-l-2 border-maroon-3/50 pl-2 text-left">
      <span className="readout block text-[9px]">@{m.from.handle}</span>
      <span className="line-clamp-2 font-serif text-[14px] leading-snug text-ivory-3">{snippet(m)}</span>
    </button>
  );
}

function Bubble({ m, mine, club, books, first, last, onReply, onOpen }: { m: Message; mine: boolean; club: boolean; books: ReturnType<typeof useBooks>; first: boolean; last: boolean; onReply: () => void; onOpen: (m: Message) => void }) {
  const [picking, setPicking] = useState(false);
  const react = useReact((r) => social.reactMessage(m.id, r), m.reactions, (reactions) => onOpen({ ...m, reactions }));
  const hold = useHold(() => !m.sealed && setPicking(true));
  if (m.kind === "system")
    return (
      <p className="readout mt-3 text-center text-[9.5px]">
        {m.text}
        {m.club_id && (
          <Link to={`/chats/${m.club_id}`} className="ml-2 text-maroon-3 hover:underline">
            OPEN THE CLUB
          </Link>
        )}
      </p>
    );
  return (
    <motion.div initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring} id={`m-${m.id}`} tabIndex={0} className={cx("group flex items-end gap-2 outline-none", first ? "mt-3" : "mt-0.5", mine && "flex-row-reverse")}>
      {!mine && club && (last ? <Avatar user={m.from} size={26} /> : <span className="w-[26px] shrink-0" />)}
      <div className={cx("max-w-[80%] min-w-0 space-y-1 [overflow-wrap:anywhere]", mine && "items-end text-right")}>
        {!mine && club && first && <div className="readout text-[9px]">@{m.from.handle}</div>}
        {m.reply_to && <Quoted m={m.reply_to} />}
        <div {...hold}>
        {m.sealed ? (
          <Sealed<Message> compact what={m.kind === "line" ? "A line for you" : undefined} kind="message" id={m.id} chapter={m.chapter ?? m.line?.chapter} from={m.from} onOpen={onOpen} />
        ) : m.kind === "line" && m.line ? (
          <div className="space-y-1.5">
            <QuoteCard line={m.line} books={books} />
            {m.audio_url && <VoiceBubble url={m.audio_url} transcript={m.transcript} messageId={m.id} translated={m.translated} />}
          </div>
        ) : (
          <div className={cx("inline-block rounded-2xl border px-3.5 py-2 text-left", mine ? "border-maroon-3/30 bg-maroon/25" : "border-line-2 bg-white/[0.03]")}>
            {m.kind === "voice" && m.audio_url ? (
              <VoiceBubble url={m.audio_url} transcript={m.transcript} messageId={m.id} translated={m.translated} />
            ) : (
              <p className="font-serif text-[16px] leading-snug whitespace-pre-wrap text-ivory">{m.text}</p>
            )}
          </div>
        )}
        </div>
        {!m.sealed && !!m.reactions?.length && (
          <div className={cx("flex", mine && "justify-end")}>
            <ReactionPills reactions={m.reactions} onPick={react} />
          </div>
        )}
        <div className={cx("items-center gap-2 opacity-60 transition group-hover:opacity-100 focus-within:opacity-100", last || picking ? "flex" : "hidden group-focus-within:flex group-hover:flex", mine && "justify-end")}>
          <span className="readout text-[9px]">{ago(m.at)}</span>
          <button type="button" onClick={onReply} aria-label="Reply" className="rounded-full p-1 text-ivory-3 hover:text-ivory">
            <Reply size={13} />
          </button>
          {!m.sealed && <ReactButton open={picking} setOpen={setPicking} mine={m.reactions?.find((r) => r.mine)?.reaction} onPick={react} right={mine} />}
          {!m.sealed && <FavouriteButton kind="message" refId={m.id} bookId={m.line?.book_id} workId={m.line?.work_id ?? m.work_id ?? undefined} chapter={m.line?.chapter ?? m.chapter ?? undefined} text={(m.line?.text ?? m.text ?? m.transcript ?? "").slice(0, 200)} />}
          {!mine && <SafetyMenu kind="message" id={m.id} user={m.from} />}
        </div>
      </div>
    </motion.div>
  );
}
