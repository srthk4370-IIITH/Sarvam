import { undoable } from "@/ui/undoable";
import { AnimatePresence } from "motion/react";
import { Copy, Link2, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { social, subscribe, type SharedRead, type UserCard } from "@/lib/api-social";
import { Button, Ink, Panel, useNote } from "@/ui/kit";
import { Avatar, Oops, PersonRow, SafetyMenu, inputCls, useAct, useFetch } from "./common";
import { PeopleSearch } from "./people";

/** The list, kept fresh as requests come and go. */
function useFriends() {
  const data = useFetch(() => social.friends(), [], "friends");
  useEffect(() => {
    const off = subscribe((ev) => {
      if (ev.type === "friend") data.reload();
    });
    addEventListener("focus", data.reload);
    addEventListener("bb:friends", data.reload);
    return () => {
      off();
      removeEventListener("focus", data.reload);
      removeEventListener("bb:friends", data.reload);
    };
  }, [data.reload]);
  return data;
}

/** Above the chats: who is asking, then friends' pictures, those reading now first. */
export function FriendsStrip() {
  const data = useFriends();
  const act = useAct();
  const nav = useNavigate();
  const [open, setOpen] = useState<UserCard | null>(null);
  const changed = () => dispatchEvent(new Event("bb:friends"));
  const respond = (handle: string, accept: boolean) =>
    act(async () => {
      await social.respond(handle, accept);
      changed();
    });
  const f = data.data;
  if (!f || (!f.friends.length && !f.incoming.length)) return null;
  return (
    <div className="mb-3 space-y-3">
      {!!f.incoming.length && (
        <div className="space-y-2 rounded-xl border border-maroon-3/40 bg-maroon/10 px-3 py-2.5">
          <span className="readout block text-[9px] text-maroon-3">ASKING TO BE FRIENDS</span>
          {f.incoming.slice(0, 3).map((u) => (
            <div key={u.user_id} className="flex items-center gap-2">
              <Avatar user={u} size={28} />
              <span className="min-w-0 flex-1 truncate font-serif text-[16px] text-ivory">{u.display_name || `@${u.handle}`}</span>
              <button type="button" onClick={() => void respond(u.handle, true)} className="rounded-full bg-maroon px-3 py-1 text-xs text-ivory">
                Accept
              </button>
              <button type="button" onClick={() => void respond(u.handle, false)} className="px-2 py-1 text-xs text-ivory-3 hover:text-ivory">
                No
              </button>
            </div>
          ))}
        </div>
      )}
      {!!f.friends.length && (
        <div className="flex gap-3 overflow-x-auto py-1 [scrollbar-width:none]">
          {f.friends.map((u) => (
            <button key={u.user_id} type="button" onClick={() => setOpen(u)} className="flex w-16 shrink-0 flex-col items-center gap-1 rounded-lg">
              <span className="relative">
                <Avatar user={u} size={44} link={false} />
                {u.reading_now && <span role="img" aria-label="Reading now" className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-room bg-maroon-3" />}
              </span>
              <span className="w-full truncate text-center text-[11px] text-ivory">{u.display_name || u.handle}</span>
              {u.now_reading && <span className="w-full truncate text-center text-[10px] text-ivory-3">{u.now_reading.title}</span>}
            </button>
          ))}
          <Link to="/chats?tab=friends" className="grid h-11 shrink-0 place-items-center rounded-full border border-line-2 px-3 text-xs whitespace-nowrap text-ivory-2 hover:text-ivory">
            All friends
          </Link>
        </div>
      )}
      <Panel open={!!open} onClose={() => setOpen(null)} title={open ? open.display_name || `@${open.handle}` : ""}>
        {open && (
          <div className="flex flex-col gap-2">
            {open.now_reading && <p className="readout text-[9.5px]">READING {open.now_reading.title.toUpperCase()}</p>}
            <Button tone="wax" onClick={() => void act(async () => (nav(`/chats/${(await social.dm(open.handle)).id}`), setOpen(null)))}>
              <MessageCircle size={14} /> Message
            </Button>
            <Button onClick={() => nav(`/u/${open.handle}`)}>See profile</Button>
            <SafetyMenu
              inline
              kind="user"
              id={open.user_id}
              user={open}
              onBlocked={() => (setOpen(null), changed())}
              onRemove={() => {
                const who = open;
                setOpen(null);
                undoable(`Removing @${who.handle}`, () => void act(async () => (await social.unfriend(who.handle), changed())));
              }}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}

export function Friends() {
  const data = useFriends();
  const act = useAct();
  const nav = useNavigate();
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
                    undoable(`Removing @${u.handle}`, () => void act(async () => (await social.unfriend(u.handle), data.reload())))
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
