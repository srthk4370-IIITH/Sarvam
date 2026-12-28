import { AnimatePresence } from "motion/react";
import { Copy, Link2, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { social, subscribe, type SharedRead } from "@/lib/api-social";
import { Button, Ink, useNote } from "@/ui/kit";
import { Oops, PersonRow, SafetyMenu, inputCls, useAct, useFetch } from "./common";
import { PeopleSearch } from "./people";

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
      <PeopleSearch onSent={data.reload} />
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
              <PersonRow key={u.user_id} user={u} sub={u.shared?.[0] ? <Together read={u.shared[0]} them={u.display_name || u.handle} /> : undefined}>
                <button onClick={() => void dm(u.handle)} aria-label={`Message ${u.handle}`} className="rounded-full p-2 text-ivory-3 hover:text-ivory">
                  <MessageCircle size={15} />
                </button>
                <SafetyMenu
                  kind="user"
                  id={u.user_id}
                  user={u}
                  onBlocked={data.reload}
                  onRemove={() =>
                    void act(async () => {
                      await social.unfriend(u.handle);
                      data.reload();
                    })
                  }
                />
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

/** Where the two of you are in a book you share: one line, a mark each. */
function Together({ read, them }: { read: SharedRead; them: string }) {
  const last = Math.max(1, read.chapters ? read.chapters - 1 : 0, read.their_chapter, read.your_chapter);
  const at = (n: number) => `${(Math.max(0, n) / last) * 100}%`;
  return (
    <span className="mt-0.5 flex items-center gap-2">
      <span className="truncate">{read.title.toUpperCase()}</span>
      <span role="img" aria-label={`${them} is at chapter ${read.their_chapter}, you are at chapter ${read.your_chapter}`} className="relative h-px min-w-12 flex-1 bg-line-2">
        <span className="absolute -top-[3px] h-[7px] w-[7px] -translate-x-1/2 rounded-full bg-maroon-3" style={{ left: at(read.their_chapter) }} />
        <span className="absolute -top-[5px] h-[11px] w-[2px] -translate-x-1/2 bg-ivory" style={{ left: at(read.your_chapter) }} />
      </span>
    </span>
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

export function Invite() {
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
