import { AnimatePresence } from "motion/react";
import { Copy, Link2, MessageCircle, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { social, subscribe, type UserCard } from "@/lib/api-social";
import { Button, Ink, useNote } from "@/ui/kit";
import { Oops, PersonRow, SafetyMenu, inputCls, socialError, useAct, useFetch } from "./common";

export function Friends() {
  const data = useFetch(() => social.friends(), []);
  const act = useAct();
  const nav = useNavigate();
  useEffect(() => {
    const off = subscribe((ev) => {
      if (ev.type === "friend") data.reload();
    });
    return () => {
      off();
    };
  }, [data.reload]);
  const dm = (handle: string) => act(async () => nav(`/chats/${(await social.dm(handle)).id}`));
  const respond = (handle: string, accept: boolean) =>
    act(async () => {
      await social.respond(handle, accept);
      data.reload();
    });
  const f = data.data;
  return (
    <div className="space-y-6">
      <Invite />
      <Finder onSent={data.reload} />
      <Oops error={data.error} onRetry={data.reload} />
      {!f && !data.error && <Ink />}
      {!!f?.incoming.length && (
        <Group title="Asking to be friends">
          {f.incoming.map((u) => (
            <PersonRow key={u.user_id} user={u}>
              <Button tone="wax" onClick={() => void respond(u.handle, true)}>
                Accept
              </Button>
              <Button tone="quiet" onClick={() => void respond(u.handle, false)}>
                No
              </Button>
              <SafetyMenu kind="user" id={u.user_id} user={u} onBlocked={data.reload} />
            </PersonRow>
          ))}
        </Group>
      )}
      {f && (
        <Group title={`Friends · ${f.friends.length}`}>
          <AnimatePresence initial={false}>
            {f.friends.map((u) => (
              <PersonRow
                key={u.user_id}
                user={u}
                sub={u.shared?.length ? u.shared.map((s) => `${s.title.toUpperCase()} · THEM CH ${s.their_chapter} · YOU CH ${s.your_chapter}`).join("  |  ") : undefined}
              >
                <button onClick={() => void dm(u.handle)} aria-label={`Message ${u.handle}`} className="rounded-full p-2 text-ivory-3 hover:text-ivory">
                  <MessageCircle size={15} />
                </button>
                <button
                  onClick={() =>
                    act(async () => {
                      await social.unfriend(u.handle);
                      data.reload();
                    })
                  }
                  className="readout text-[9px] hover:text-ivory"
                >
                  REMOVE
                </button>
                <SafetyMenu kind="user" id={u.user_id} user={u} onBlocked={data.reload} />
              </PersonRow>
            ))}
          </AnimatePresence>
          {!f.friends.length && <p className="font-serif text-ivory-3 italic">Send the invite link to someone who reads with you.</p>}
        </Group>
      )}
      {!!f?.outgoing.length && (
        <Group title="Waiting on them">
          {f.outgoing.map((u) => (
            <PersonRow key={u.user_id} user={u} />
          ))}
        </Group>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="kicker">{title}</div>
      {children}
    </section>
  );
}

function Invite() {
  const [url, setUrl] = useState("");
  const act = useAct();
  const note = useNote();
  const link = async () => {
    const r = await social.invite();
    const full = new URL(r.url || `/join/${r.code}`, location.origin).href;
    setUrl(full);
    return full;
  };
  const make = () =>
    act(async () => {
      const full = await link();
      // the phone's share sheet where there is one, the clipboard otherwise (closing the sheet is not an error)
      if (navigator.share) await navigator.share({ title: "The Reading Room", text: "Read a book with me", url: full }).catch(() => {});
      else await navigator.clipboard?.writeText(full).then(() => note("Invite link copied.")).catch(() => {});
    });
  // phones that can open the address book: pick people there, and send them the link; nothing is uploaded
  const contacts = (navigator as Navigator & { contacts?: { select: (fields: string[], options: { multiple: boolean }) => Promise<{ tel?: string[] }[]> } }).contacts;
  const fromContacts = () =>
    act(async () => {
      const picked = (await contacts!.select(["name", "tel"], { multiple: true })).flatMap((p) => p.tel?.slice(0, 1) ?? []);
      if (!picked.length) return;
      const text = `Read a book with me in The Reading Room: ${await link()}`;
      location.href = `sms:${picked.join(",")}?body=${encodeURIComponent(text)}`;
    });
  return (
    <div className="space-y-2">
      <Button tone="wax" onClick={() => void make()}>
        <Link2 size={14} /> Invite a friend
      </Button>
      {contacts && <Button onClick={() => void fromContacts()}>From your contacts</Button>}
      {url && (
        <div className="flex items-center gap-2">
          <input readOnly value={url} aria-label="Invite link" onFocus={(e) => e.target.select()} className={inputCls} />
          <button aria-label="Copy link" onClick={() => void navigator.clipboard?.writeText(url).then(() => note("Copied."))} className="p-2 text-ivory-3 hover:text-ivory">
            <Copy size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function Finder({ onSent }: { onSent: () => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<UserCard[] | null>(null);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  const act = useAct();
  useEffect(() => {
    setFound(null);
    setError("");
    if (q.trim().length < 2) return;
    let off = false;
    const t = setTimeout(() => {
      social
        .search(q.trim())
        .then((r) => !off && setFound(r.users))
        .catch((e) => !off && setError(socialError(e)));
    }, 300);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a reader by handle or name" aria-label="Find a reader" className={inputCls} />
      <Oops error={error} />
      {found && !found.length && <p className="font-serif text-ivory-3 italic">No reader by that name.</p>}
      {found?.map((u) => (
        <PersonRow key={u.user_id} user={u}>
          <Button
            disabled={sent.includes(u.handle)}
            onClick={() =>
              act(async () => {
                await social.befriend(u.handle);
                setSent((s) => [...s, u.handle]);
                onSent();
              })
            }
          >
            <UserPlus size={13} /> {sent.includes(u.handle) ? "Asked" : "Add"}
          </Button>
          <SafetyMenu kind="user" id={u.user_id} user={u} />
        </PersonRow>
      ))}
    </div>
  );
}
