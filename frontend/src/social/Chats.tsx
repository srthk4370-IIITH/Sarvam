import { Loading } from "@/ui/Slow";
import { BookOpen, Link2, MessageCircle, Plus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { errorText, companionApi } from "@/lib/api";
import { social, subscribe, type CharacterChat, type Chat, type Message } from "@/lib/api-social";
import { Button, Ink, Panel, cx } from "@/ui/kit";
import { prefetchChat } from "./chatCache";
import { ChatView } from "./ChatView";
import { NewClub } from "./Club";
import { Avatar, CommunityTabs, Oops, ago, inputCls, useAct, useFetch, useMe, useNearEnd } from "./common";
import { Friends, Invite } from "./Friends";
import { PeopleSearch } from "./people";

const preview = (m?: Message | null) => (!m ? "Say something" : m.sealed ? "A sealed envelope" : m.kind === "voice" ? "Voice note" : m.kind === "line" ? "Sent a line" : (m.text ?? ""));
export const chatName = (c: Chat, myId?: string) => c.title || c.members.filter((m) => m.user_id !== myId).map((m) => m.display_name || `@${m.handle}`).join(", ") || "Chat";

export default function ChatsPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { me } = useMe();
  const data = useFetch(() => social.chats(), [], "chats");
  const [params] = useSearchParams();
  const tab = params.get("tab") === "friends" ? "friends" : "chats";
  const [making, setMaking] = useState<"" | "new" | "message" | "club" | "invite">("");
  const act = useAct();
  const [more, setMore] = useState<{ after: unknown; chats: Chat[]; next?: string | number | null }>({ after: null, chats: [] });
  useEffect(() => {
    const off = subscribe((ev) => (ev.type === "message" || ev.type === "open") && data.reload());
    addEventListener("bb:unread", data.reload);
    return () => {
      off();
      removeEventListener("bb:unread", data.reload);
    };
  }, [data.reload]);
  const extra = more.chats.filter((c) => !data.data?.chats.some((x) => x.id === c.id));
  const chats = [...(data.data?.chats ?? []), ...extra];
  const next = more.after ? more.next : data.data?.next;
  const [loading, setLoading] = useState(false);
  const end = useNearEnd(() => {
    if (loading || !next) return;
    setLoading(true);
    void act(async () => {
      const r = await social.chats(next);
      setMore((m) => ({ after: next, chats: [...m.chats, ...r.chats], next: r.next }));
    }).finally(() => setLoading(false));
  }, !!next && !loading);
  // the ones most likely to be opened are fetched ahead
  const top = data.data?.chats.slice(0, 3).map((c) => c.id).join(" ");
  useEffect(() => {
    top?.split(" ").filter(Boolean).forEach(prefetchChat);
  }, [top]);
  const characters = data.data?.characters ?? [];
  const charId = (c: CharacterChat) => `char~${c.book_id}~${c.character}`;
  const talking = characters.find((c) => charId(c) === id);

  return (
    <div className="mx-auto flex h-[calc(100dvh-8rem)] md:h-[calc(100dvh-5rem)] max-w-6xl gap-4 px-3 pb-4 sm:px-8">
      <aside className={cx("flex w-full flex-col md:w-80 md:shrink-0", id && "hidden md:flex")}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 [&>nav]:mb-0">
          <CommunityTabs at={tab} />
          <span className="flex items-center gap-2">
            <Button onClick={() => setMaking("new")}>
              <Plus size={13} /> New
            </Button>
          </span>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto">
          {tab === "friends" ? (
            <Friends />
          ) : (
            <div className="space-y-1.5">
              <Oops error={data.error} onRetry={data.reload} />
              {!data.data && !data.error && <Loading lines={3} />}
              {data.data?.invites?.map((c) => (
                <div key={c.id} className="flex items-center gap-2 rounded-xl border border-maroon-3/40 bg-maroon/10 px-3 py-2.5">
                  <Link to={`/chats/${c.id}`} className="min-w-0 flex-1">
                    <span className="readout block text-[9px] text-maroon-3">INVITED TO A CLUB</span>
                    <span className="block truncate font-serif text-[17px] text-ivory">{c.title}</span>
                  </Link>
                  <button
                    onClick={() =>
                      act(async () => {
                        await social.leaveClub(c.id);
                        data.reload();
                        if (c.id === id) nav("/chats");
                      })
                    }
                    className="readout text-[9px] hover:text-ivory"
                  >
                    DECLINE
                  </button>
                </div>
              ))}
              {data.data && !chats.length && !characters.length && !data.data.invites?.length && <p className="font-serif text-lg text-ivory-3 italic">No conversations yet. Add a friend, or start a book club.</p>}
              {characters.map((c) => (
                <Link key={charId(c)} to={`/chats/${encodeURIComponent(charId(c))}`} className={cx("block rounded-xl border px-3 py-2.5", charId(c) === id ? "border-maroon-3/40 bg-maroon/10" : "border-line bg-room-2/60 hover:border-line-2")}>
                  {c.texted_at && <span className="readout block text-[9px] text-maroon-3">TEXTED YOU</span>}
                  <span className="block truncate font-serif text-[17px] text-ivory">
                    {c.character} · {c.title}
                  </span>
                  <span className="block truncate text-xs text-ivory-3">{c.messages.at(-1)?.content}</span>
                </Link>
              ))}
              {chats.map((c) => {
                const other = c.members.find((m) => m.user_id !== me?.user?.user_id) ?? c.members[0];
                return (
                  <Link key={c.id} to={`/chats/${c.id}`} onPointerDown={() => prefetchChat(c.id)} onMouseEnter={() => prefetchChat(c.id)} onFocus={() => prefetchChat(c.id)} className={cx("flex items-center gap-3 rounded-xl border px-3 py-2.5", c.id === id ? "border-maroon-3/40 bg-maroon/10" : "border-line bg-room-2/60 hover:border-line-2")}>
                    {c.kind === "club" || !other ? (
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-maroon-3/40 text-maroon-3">
                        <Users size={15} />
                      </span>
                    ) : (
                      <Avatar user={other} link={false} />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-[17px] text-ivory">{chatName(c, me?.user?.user_id)}</span>
                      <span className="block truncate text-xs text-ivory-3">{preview(c.last)}</span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      {c.last && <span className="readout text-[9px]">{ago(c.last.at)}</span>}
                      {!!c.unread && c.id !== id && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-maroon-2 px-1 text-[9px] font-bold text-ivory">{c.unread}</span>}
                    </span>
                  </Link>
                );
              })}
              <div ref={end} />
            </div>
          )}
        </div>
      </aside>
      <section className={cx("min-w-0 flex-1 overflow-hidden rounded-2xl border border-line bg-room-2/50 backdrop-blur-xl", !id && "hidden md:block")}>
        {talking ? (
          <CharacterTalk key={id} chat={talking} onSaid={data.reload} />
        ) : id && !id.startsWith("char~") ? (
          <ChatView key={id} chatId={id} chat={chats.find((c) => c.id === id)} myId={me?.user?.user_id} />
        ) : (
          <div className="grid h-full place-items-center p-8 text-center font-serif text-xl text-ivory-3 italic">Pick a conversation.</div>
        )}
      </section>
      <Panel open={!!making} onClose={() => setMaking("")} title={making === "club" ? "Start a book club" : making === "message" ? "Message" : making === "invite" ? "Invite" : "New"}>
        {making === "new" && (
          <div className="flex flex-col gap-2">
            {(
              [
                ["message", "Message", MessageCircle],
                ["club", "Book club", BookOpen],
                ["invite", "Invite", Link2],
              ] as const
            ).map(([k, label, Icon]) => (
              <button key={k} type="button" onClick={() => setMaking(k)} className="flex items-center gap-3 rounded-xl border border-line bg-room-2/60 px-4 py-3 font-serif text-lg text-ivory hover:border-line-2">
                <Icon size={16} className="text-maroon-3" /> {label}
              </button>
            ))}
          </div>
        )}
        {making === "message" && <PeopleSearch listFriends onOpened={() => setMaking("")} />}
        {making === "invite" && <Invite />}
        {making === "club" && (
          <NewClub
            onDone={(c) => {
              setMaking("");
              data.reload();
              nav(`/chats/${c.id}`);
            }}
          />
        )}
      </Panel>
    </div>
  );
}

/** Answering a book's character. They know only what you have read. */
function CharacterTalk({ chat, onSaid }: { chat: CharacterChat; onSaid: () => void }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState("");
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setSlow(false);
    if (!sending) return;
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [sending]);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const said = text.trim();
    if (!said || sending) return;
    setSending(said);
    setText("");
    setError("");
    try {
      await companionApi.talk(chat.book_id, chat.character, said, chat.position, chat.messages.slice(-8), chat.language);
      onSaid();
    } catch (err) {
      setText(said);
      setError(errorText(err, "Couldn't prepare this. Try again in a moment."));
    } finally {
      setSending("");
    }
  }
  const messages = sending && chat.messages.at(-1)?.content !== sending && chat.messages.at(-2)?.content !== sending ? [...chat.messages, { role: "user" as const, content: sending }] : chat.messages;
  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-line px-4 py-3">
        <Link to="/chats" className="readout mr-3 md:hidden">
          BACK
        </Link>
        <span className="font-serif text-xl text-ivory">{chat.character}</span>
        <span className="ml-2 text-xs text-ivory-3">{chat.title}</span>
      </header>
      <div className="scroll-thin flex-1 space-y-2 overflow-y-auto p-4">
        {messages.map((m, i) => (
          <p key={i} className={cx("max-w-[80%] rounded-2xl px-3.5 py-2 font-serif text-[17px] [overflow-wrap:anywhere]", m.role === "user" ? "ml-auto bg-maroon/40 text-ivory" : "border border-line text-ivory-2")}>
            {m.content}
          </p>
        ))}
        {sending && <Ink label={slow ? "Still thinking..." : `${chat.character} is writing`} />}
      </div>
      {error && <p role="alert" className="px-4 pb-1 text-sm text-maroon-3">{error}</p>}
      <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Reply to ${chat.character}`} aria-label="Your reply" className={inputCls} />
        <Button tone="wax" type="submit" disabled={!text.trim() || !!sending}>
          Send
        </Button>
      </form>
    </div>
  );
}
