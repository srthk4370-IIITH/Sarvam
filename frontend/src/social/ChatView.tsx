import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, SendHorizontal } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { social, sendTyping, subscribe, type Chat, type Message } from "@/lib/api-social";
import { FavouriteButton } from "@/foryou/FavouriteButton";
import { Button, Ink, cx, spring } from "@/ui/kit";
import { ClubHeader } from "./Club";
import { Avatar, HoldToRecord, Oops, QuoteCard, SafetyMenu, Sealed, VoiceBubble, ago, inputCls, socialError, useAct, useBooks } from "./common";

const merge = (list: Message[], more: Message[]) => [...new Map([...list, ...more].map((m) => [m.id, m])).values()].sort((a, b) => a.at - b.at);

export function ChatView({ chatId, chat, myId }: { chatId: string; chat?: Chat; myId?: string }) {
  const [list, setList] = useState<Message[] | null>(null);
  const [error, setError] = useState("");
  const [older, setOlder] = useState(false);
  const [typing, setTyping] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [club, setClub] = useState<Chat | null>(null);
  const books = useBooks();
  const act = useAct();
  const scroller = useRef<HTMLDivElement>(null);
  const lastId = useRef("");
  const typedAt = useRef(0);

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
        setList((l) => merge(l ?? [], r.messages));
        setOlder(r.messages.length >= 50);
        markRead();
      })
      .catch((e) => setError(socialError(e)));
  }, [chatId, markRead]);

  useEffect(() => {
    load();
    let t: ReturnType<typeof setTimeout>;
    const off = subscribe((ev) => {
      if (ev.type === "open") load(); // catch up after a drop
      else if (ev.type === "message" && ev.chat_id === chatId) {
        setList((l) => merge(l ?? [], [ev.message]));
        setTyping("");
        markRead();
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
    if (chat?.kind === "dm") return;
    social
      .club(chatId)
      .then((c) => c.club && setClub(c))
      .catch(() => {});
  }, [chatId, chat?.kind]);

  // stay at the newest message; loading older ones must not yank the view
  useLayoutEffect(() => {
    const last = list?.[list.length - 1]?.id ?? "";
    if (last !== lastId.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    lastId.current = last;
  }, [list]);

  const info = club ?? chat;
  const myChapter = club?.club?.members_progress.find((p) => p.user.user_id === myId)?.chapter;
  const context = isClub && info?.work ? { work_id: info.work.work_id, chapter: myChapter ?? 0 } : undefined;
  const member = !club || !myId || club.members.some((m) => m.user_id === myId);
  const other = chat?.kind === "dm" ? chat.members.find((m) => m.user_id !== myId) : undefined;

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    const m = await act(() => social.sendText(chatId, { text: body, ...context }));
    setBusy(false);
    if (!m) return;
    setText("");
    setList((l) => merge(l ?? [], [m]));
  }
  async function sendVoice(wav: Blob) {
    setBusy(true);
    const m = await act(() => social.sendVoice(chatId, wav, context?.work_id, context?.chapter));
    setBusy(false);
    if (m) setList((l) => merge(l ?? [], [m]));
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
      <div ref={scroller} className="scroll-thin flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {older && (
          <div className="text-center">
            <Button
              tone="quiet"
              onClick={() =>
                act(async () => {
                  const r = await social.messages(chatId, list?.[0]?.id);
                  setList((l) => merge(l ?? [], r.messages));
                  setOlder(r.messages.length >= 50);
                })
              }
            >
              Earlier
            </Button>
          </div>
        )}
        {!member ? <p className="pt-10 text-center font-serif text-lg text-ivory-3 italic">You're invited. Join to see what's being said.</p> : <Oops error={error} onRetry={load} />}
        {member && !list && !error && <Ink />}
        {list && !list.length && <p className="pt-10 text-center font-serif text-lg text-ivory-3 italic">Nothing yet. A line, a voice note, or just hello.</p>}
        {list?.map((m) => (
          <Bubble key={m.id} m={m} mine={m.from?.user_id === myId} club={isClub} books={books} onOpen={(full) => setList((l) => (l ?? []).map((x) => (x.id === m.id ? { ...x, ...full } : x)))} />
        ))}
      </div>
      <AnimatePresence>
        {typing && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="px-4 pb-1" role="status">
            <Ink label={`${typing} is writing`} />
          </motion.div>
        )}
      </AnimatePresence>
      {!member ? (
        <div className="border-t border-line p-4 text-center">
          <Button tone="wax" onClick={() =>
              act(async () => {
                await social.joinClub(chatId);
                setClub(await social.club(chatId));
                load();
                dispatchEvent(new Event("bb:unread"));
              })
            }>
            Join this club
          </Button>
        </div>
      ) : error && !list ? null : (
        <form onSubmit={(e) => void send(e)} className="flex items-center gap-2 border-t border-line p-3">
          <input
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
          {busy && <Ink />}
          <HoldToRecord onVoice={(b) => void sendVoice(b)} disabled={busy} />
          <Button tone="wax" type="submit" aria-label="Send" disabled={!text.trim() || busy} className="h-10 w-10 shrink-0 !p-0">
            <SendHorizontal size={15} />
          </Button>
        </form>
      )}
    </div>
  );
}

function Bubble({ m, mine, club, books, onOpen }: { m: Message; mine: boolean; club: boolean; books: ReturnType<typeof useBooks>; onOpen: (m: Message) => void }) {
  if (m.kind === "system")
    return (
      <p className="readout text-center text-[9.5px]">
        {m.text}
        {m.club_id && (
          <Link to={`/chats/${m.club_id}`} className="ml-2 text-maroon-3 hover:underline">
            OPEN THE CLUB
          </Link>
        )}
      </p>
    );
  return (
    <motion.div initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring} className={cx("group flex items-end gap-2", mine && "flex-row-reverse")}>
      {!mine && club && <Avatar user={m.from} size={26} />}
      <div className={cx("max-w-[80%] min-w-0 space-y-1 [overflow-wrap:anywhere]", mine && "items-end text-right")}>
        {!mine && club && <div className="readout text-[9px]">@{m.from.handle}</div>}
        {m.sealed ? (
          <Sealed<Message> compact kind="message" id={m.id} chapter={m.chapter ?? m.line?.chapter} from={m.from} onOpen={onOpen} />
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
        <div className={cx("flex items-center gap-2 opacity-60 transition group-hover:opacity-100 focus-within:opacity-100", mine && "justify-end")}>
          <span className="readout text-[9px]">{ago(m.at)}</span>
          {!m.sealed && <FavouriteButton kind="message" refId={m.id} bookId={m.line?.book_id} workId={m.line?.work_id ?? m.work_id ?? undefined} chapter={m.line?.chapter ?? m.chapter ?? undefined} text={(m.line?.text ?? m.text ?? m.transcript ?? "").slice(0, 200)} />}
          {!mine && <SafetyMenu kind="message" id={m.id} user={m.from} />}
        </div>
      </div>
    </motion.div>
  );
}
