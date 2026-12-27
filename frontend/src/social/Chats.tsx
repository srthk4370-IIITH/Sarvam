import { motion } from "motion/react";
import { Plus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { social, subscribe, type Chat, type Message } from "@/lib/api-social";
import { Button, Ink, Panel, cx, spring } from "@/ui/kit";
import { ChatView } from "./ChatView";
import { NewClub } from "./Club";
import { Avatar, Oops, ago, useAct, useFetch, useMe } from "./common";
import { Friends } from "./Friends";

const preview = (m?: Message | null) => (!m ? "Say something" : m.sealed ? "A sealed envelope" : m.kind === "voice" ? "Voice note" : m.kind === "line" ? "Sent a line" : (m.text ?? ""));
export const chatName = (c: Chat, myId?: string) => c.title || c.members.filter((m) => m.user_id !== myId).map((m) => m.display_name || `@${m.handle}`).join(", ") || "Chat";

export default function ChatsPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { me } = useMe();
  const data = useFetch(() => social.chats(), []);
  const [tab, setTab] = useState<"chats" | "friends">("chats");
  const [club, setClub] = useState(false);
  const act = useAct();
  useEffect(() => {
    const off = subscribe((ev) => (ev.type === "message" || ev.type === "open") && data.reload());
    addEventListener("bb:unread", data.reload);
    return () => {
      off();
      removeEventListener("bb:unread", data.reload);
    };
  }, [data.reload]);
  const chats = data.data?.chats ?? [];

  return (
    <div className="mx-auto flex h-[calc(100dvh-8rem)] md:h-[calc(100dvh-5rem)] max-w-6xl gap-4 px-3 pb-4 sm:px-8">
      <aside className={cx("flex w-full flex-col md:w-80 md:shrink-0", id && "hidden md:flex")}>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex gap-1 rounded-full border border-line p-1">
            {(["chats", "friends"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={cx("relative rounded-full px-4 py-1 text-xs capitalize", tab === t ? "text-ivory" : "text-ivory-3")}>
                {tab === t && <motion.span layoutId="chat-tab" className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
                <span className="relative">{t}</span>
              </button>
            ))}
          </div>
          <span className="flex items-center gap-2">
            <Link to="/u/me" className="readout hover:text-ivory">
              YOU
            </Link>
            <Button onClick={() => setClub(true)}>
              <Plus size={13} /> Club
            </Button>
          </span>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto">
          {tab === "friends" ? (
            <Friends />
          ) : (
            <div className="space-y-1.5">
              <Oops error={data.error} onRetry={data.reload} />
              {!data.data && !data.error && <Ink label="Opening your letters…" />}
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
              {data.data && !chats.length && !data.data.invites?.length && <p className="font-serif text-lg text-ivory-3 italic">No conversations yet. Add a friend, or start a book club.</p>}
              {chats.map((c) => {
                const other = c.members.find((m) => m.user_id !== me?.user?.user_id) ?? c.members[0];
                return (
                  <Link key={c.id} to={`/chats/${c.id}`} className={cx("flex items-center gap-3 rounded-xl border px-3 py-2.5", c.id === id ? "border-maroon-3/40 bg-maroon/10" : "border-line bg-room-2/60 hover:border-line-2")}>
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
            </div>
          )}
        </div>
      </aside>
      <section className={cx("min-w-0 flex-1 overflow-hidden rounded-2xl border border-line bg-room-2/50 backdrop-blur-xl", !id && "hidden md:block")}>
        {id ? (
          <ChatView key={id} chatId={id} chat={chats.find((c) => c.id === id)} myId={me?.user?.user_id} />
        ) : (
          <div className="grid h-full place-items-center p-8 text-center font-serif text-xl text-ivory-3 italic">Pick a conversation.</div>
        )}
      </section>
      <Panel open={club} onClose={() => setClub(false)} kicker="read together" title="Start a book club">
        {club && (
          <NewClub
            onDone={(c) => {
              setClub(false);
              data.reload();
              nav(`/chats/${c.id}`);
            }}
          />
        )}
      </Panel>
    </div>
  );
}
