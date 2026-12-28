/** Finding a reader: friends first, then anyone by handle. One component for New, Friends and Community. */
import { MessageCircle, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { social, type UserCard } from "@/lib/api-social";
import { Button, Ink } from "@/ui/kit";
import { NotSent, Oops, PersonRow, SafetyMenu, inputCls, socialError, useAct, useFetch, useSend } from "./common";

export function PeopleSearch({ onSent, onOpened, listFriends }: { onSent?: () => void; onOpened?: () => void; listFriends?: boolean }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; users: UserCard[] } | null>(null);
  const [error, setError] = useState("");
  const friends = useFetch(() => social.friends(), []);
  const term = q.trim().replace(/^@/, "").toLowerCase();
  useEffect(() => {
    setError("");
    if (term.length < 2) return;
    let off = false;
    const t = setTimeout(() => {
      social
        .search(term)
        .then((r) => !off && setFound({ q: term, users: r.users }))
        .catch((e) => !off && setError(socialError(e)));
    }, 250);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [term]);

  const all = friends.data?.friends ?? [];
  const mine = term ? all.filter((u) => u.handle.includes(term) || (u.display_name ?? "").toLowerCase().includes(term)) : listFriends ? all : [];
  const known = new Set(all.map((u) => u.user_id));
  const searched = term.length >= 2 && found?.q === term;
  const others = searched ? found.users.filter((u) => !known.has(u.user_id)) : [];

  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a reader by handle or name" aria-label="Find a reader" className={inputCls} />
      <Oops error={error} />
      {mine.map((u) => (
        <Found key={u.user_id} user={u} friend onOpened={onOpened} />
      ))}
      {others.map((u) => (
        <Found key={u.user_id} user={u} onSent={onSent} />
      ))}
      {term.length >= 2 && !searched && !error && <Ink />}
      {searched && !mine.length && !others.length && <p className="font-serif text-ivory-3 italic">No reader found by that name. Check the handle, or send an invite.</p>}
    </div>
  );
}

function Found({ user, friend, onSent, onOpened }: { user: UserCard; friend?: boolean; onSent?: () => void; onOpened?: () => void }) {
  const act = useAct();
  const nav = useNavigate();
  const ask = useSend();
  return (
    <PersonRow user={user}>
      {friend ? (
        <Button
          onClick={() =>
            act(async () => {
              nav(`/chats/${(await social.dm(user.handle)).id}`);
              onOpened?.();
            })
          }
        >
          <MessageCircle size={13} /> Message
        </Button>
      ) : ask.state === "failed" ? (
        <NotSent onRetry={ask.retry} />
      ) : (
        <Button disabled={ask.state === "sent"} onClick={() => ask.run(() => social.befriend(user.handle).then(onSent))}>
          <UserPlus size={13} /> {ask.state === "sent" ? "Asked" : "Add friend"}
        </Button>
      )}
      <SafetyMenu kind="user" id={user.user_id} user={user} />
    </PersonRow>
  );
}
