import { undoable } from "@/ui/undoable";
import { Loading } from "@/ui/Slow";
import { Copy, MessageCircle, Pencil, Trash2, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { social, type Me, type MePatch, type ProfileView, type PublicLine } from "@/lib/api-social";
import { Button, Ink, Panel, cx, useNote } from "@/ui/kit";
import { firebaseOn, signOutNow } from "./auth";
import { AvatarPicker } from "./AvatarPicker";
import { Avatar, NotSent, Oops, PageHead, SafetyMenu, Sealed, inputCls, useAct, useFetch, useMe, useSend } from "./common";
import { HandleForm } from "./HandleHost";
import { PostCard } from "./posts";
import { SpoilerSettings } from "./Spoilers";

/** /u/:handle, with /u/me meaning your own. */
export default function ProfilePage() {
  const { handle = "" } = useParams();
  const { me, error, reload } = useMe();
  const mine = handle === "me" || (!!me?.user && me.user.handle === handle);
  const target = handle === "me" ? (me?.user?.handle ?? "") : handle;
  const view = useFetch(() => (target ? social.user(target) : Promise.resolve(null)), [target]);
  // "Edit profile" on You lands here with the form already open
  const [editing, setEditing] = useState(!!useLocation().state?.edit);
  const nav = useNavigate();
  useEffect(() => {
    addEventListener("bb:me", view.reload); // a new picture shows at once
    return () => removeEventListener("bb:me", view.reload);
  }, [view.reload]);

  if (handle === "me" && !me)
    return (
      <Wrap>
        <Oops error={error} onRetry={reload} />
        {!error && <Ink />}
      </Wrap>
    );
  if (handle === "me" && me && !me.user)
    return (
      <Wrap>
        <PageHead readout="YOUR PROFILE" title="Pick your handle" />
        <div className="max-w-md">
          <HandleForm onDone={reload} />
        </div>
      </Wrap>
    );

  const v = view.data;
  return (
    <Wrap>
      <Oops error={view.error} onRetry={view.reload} />
      {!v && !view.error && <Loading />}
      {v && (
        <>
          <PageHead
            readout={`@${v.user.handle}${mine && me?.friends_count != null ? ` · ${me.friends_count} FRIENDS` : ""}`}
            title={v.user.display_name || v.user.handle}
            aside={
              mine ? (
                <Button onClick={() => setEditing(true)}>
                  <Pencil size={13} /> Edit
                </Button>
              ) : (
                <FriendButtons view={v} onChange={view.reload} />
              )
            }
          />
          <div className="mb-8 flex items-start gap-4">
            <Avatar user={v.user} size={72} link={false} />
            <div>
              <p className="font-serif text-lg text-ivory-2">{v.bio || (mine ? "Say something about how you read." : "")}</p>
              {v.user.now_reading && (
                <p className="readout mt-2 text-maroon-3">
                  NOW READING {v.user.now_reading.title.toUpperCase()} · CH {v.user.now_reading.chapter}
                </p>
              )}
            </div>
          </div>
          {!!v.shelf?.length && (
            <Section title="Shelf">
              <div className="flex flex-wrap gap-2">
                {v.shelf.map((w) => (
                  <span key={w.work.work_id} className="rounded-xl border border-line bg-room-2/60 px-3 py-2 font-serif text-ivory">
                    {w.work.title}
                    {w.chapter != null && <span className="readout ml-2 text-[9px]">CH {w.chapter}</span>}
                  </span>
                ))}
              </div>
            </Section>
          )}
          {!!v.favourite_lines?.length && (
            <Section title="Lines kept">
              <div className="space-y-3">
                {v.favourite_lines.map((l) => (
                  <figure key={l.id} className="border-l border-maroon-3/40 pl-4">
                    {l.sealed ? <KeptSealed line={l} /> : <blockquote className="font-serif text-xl text-ivory italic">“{l.text}”</blockquote>}
                    <figcaption className="readout mt-1 text-[9.5px]">
                      {l.title?.toUpperCase()}
                      {l.chapter ? ` · CH ${l.chapter}` : ""}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </Section>
          )}
          {mine && <MyLinks />}
          <Section title="Posts">
            <div className="space-y-4">
              {v.posts?.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
              {!v.posts?.length && <p className="font-serif text-ivory-3 italic">Nothing posted yet.</p>}
            </div>
          </Section>
        </>
      )}
      <Panel open={editing} onClose={() => setEditing(false)} title="Your profile">
        {editing && me && (
          <Edit
            me={me}
            onSaved={(h) => {
              setEditing(false);
              dispatchEvent(new Event("bb:me"));
              if (h !== target) nav("/u/me", { replace: true });
              view.reload();
            }}
          />
        )}
      </Panel>
    </Wrap>
  );
}

const Wrap = ({ children }: { children: React.ReactNode }) => <div className="mx-auto max-w-3xl px-5 pt-8 pb-32 sm:px-8">{children}</div>;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <div className="kicker mb-3">{title}</div>
      {children}
    </section>
  );
}

/** Lines you made a public link for. Delete one and the link stops working. */
function MyLinks() {
  const data = useFetch(() => social.links(), []);
  const act = useAct();
  const note = useNote();
  if (data.error) return <Oops error={data.error} onRetry={data.reload} />;
  if (!data.data?.links.length) return null;
  return (
    <Section title="Your links">
      <div className="space-y-2">
        {data.data.links.map((l) => (
          <div key={l.code} className="flex items-center gap-2 rounded-xl border border-line bg-room-2/60 px-3 py-2">
            <a href={l.url} className="min-w-0 flex-1">
              <span className="block truncate font-serif text-ivory italic">“{l.quote}”</span>
              <span className="readout text-[9px]">
                {l.title.toUpperCase()}
                {l.hidden ? " · HIDDEN AFTER REPORTS" : ""}
              </span>
            </a>
            <button type="button" aria-label="Copy link" onClick={() => void navigator.clipboard?.writeText(location.origin + l.url).then(() => note("Copied."))} className="p-2 text-ivory-3 hover:text-ivory">
              <Copy size={15} />
            </button>
            <button
              type="button"
              aria-label="Delete link"
              onClick={() =>
                act(async () => {
                  await social.unlink(l.code);
                  data.reload();
                })
              }
              className="p-2 text-ivory-3 hover:text-ivory"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
    </Section>
  );
}

function KeptSealed({ line }: { line: PublicLine }) {
  const [open, setOpen] = useState<PublicLine | null>(null);
  return open ? <blockquote className="font-serif text-xl text-ivory italic">“{open.text}”</blockquote> : <Sealed<PublicLine> compact kind="favourite_line" id={line.id} chapter={line.chapter} onOpen={setOpen} />;
}

function FriendButtons({ view, onChange }: { view: ProfileView; onChange: () => void }) {
  const act = useAct();
  const nav = useNavigate();
  const h = view.user.handle;
  const ask = useSend();
  const run = (fn: () => Promise<unknown>) =>
    act(async () => {
      await fn();
      onChange();
    });
  return (
    <div className="flex items-center gap-2">
      {view.friend === "friends" ? (
        <>
          <Button tone="wax" onClick={() => act(async () => nav(`/chats/${(await social.dm(h)).id}`))}>
            <MessageCircle size={14} /> Message
          </Button>
        </>
      ) : view.friend === "incoming" ? (
        <>
          <Button tone="wax" onClick={() => void run(() => social.respond(h, true))}>
            Accept friend
          </Button>
          <Button onClick={() => void run(() => social.respond(h, false))}>Decline</Button>
        </>
      ) : ask.state === "failed" ? (
        <NotSent onRetry={ask.retry} />
      ) : (
        <Button tone="wax" disabled={view.friend === "outgoing" || ask.state === "sent"} onClick={() => ask.run(() => social.befriend(h).then(onChange))}>
          <UserPlus size={14} /> {view.friend === "outgoing" || ask.state === "sent" ? "Asked" : "Add friend"}
        </Button>
      )}
      <SafetyMenu kind="user" id={view.user.user_id} user={view.user} onBlocked={() => nav("/chats")} onRemove={view.friend === "friends" ? () => undoable(`Removing @${h}`, () => void run(() => social.unfriend(h))) : undefined} />
    </div>
  );
}

function Edit({ me, onSaved }: { me: Me; onSaved: (handle: string) => void }) {
  const u = me.user!;
  const [handle, setHandle] = useState(u.handle);
  const [name, setName] = useState(u.display_name ?? "");
  const [bio, setBio] = useState(me.bio ?? "");
  const [pub, setPub] = useState({ shelf: !!me.public?.shelf, lines: !!me.public?.lines, progress: !!me.public?.progress });
  const [showReading, setShowReading] = useState(!!me.show_reading);
  const [busy, setBusy] = useState(false);
  const act = useAct();
  const note = useNote();
  useEffect(() => setHandle(u.handle), [u.handle]);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const patch: MePatch = { display_name: name.trim(), bio: bio.trim(), public: pub };
        if (showReading !== !!me.show_reading) patch.show_reading = showReading;
        if (handle !== u.handle) patch.handle = handle;
        const ok = await act(() => social.patchMe(patch));
        setBusy(false);
        if (ok) {
          note("Saved.");
          onSaved(handle);
        }
      }}
    >
      <AvatarPicker user={u} />
      {(
        [
          ["Handle", handle, (s: string) => setHandle(s.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20))],
          ["Name", name, setName],
        ] as const
      ).map(([label, value, set]) => (
        <label key={label} className="block">
          <span className="kicker mb-1 block">{label}</span>
          <input value={value} onChange={(e) => set(e.target.value)} maxLength={label === "Name" ? 40 : undefined} className={inputCls} />
          {label === "Handle" && <span className="mt-1 block text-xs text-ivory-3">3 to 20 letters, numbers or _. Your profile link changes with it.</span>}
        </label>
      ))}
      <label className="block">
        <span className="kicker mb-1 block">Bio</span>
        <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className={cx(inputCls, "resize-none")} />
      </label>
      <fieldset className="space-y-2">
        <legend className="kicker mb-1">Show others</legend>
        {(["shelf", "lines", "progress"] as const).map((k) => (
          <label key={k} className="flex items-center gap-3 text-sm text-ivory">
            <input type="checkbox" checked={pub[k]} onChange={(e) => setPub({ ...pub, [k]: e.target.checked })} className="accent-[#b02a40]" />
            {k === "shelf" ? "My shelf" : k === "lines" ? "My favourite lines" : "How far I've read"}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-3 text-sm text-ivory">
        <input type="checkbox" role="switch" checked={showReading} onChange={(e) => setShowReading(e.target.checked)} className="accent-[#b02a40]" />
        Show friends when I'm reading
      </label>
      <Button tone="wax" type="submit" disabled={busy || handle.length < 3}>
        Save
      </Button>
      <div className="border-t border-line pt-4">
        <div className="kicker mb-2">Spoiler wall</div>
        <SpoilerSettings />
      </div>
      <div className="border-t border-line pt-4">{firebaseOn && me.signed_in ? <Button type="button" onClick={() => void signOutNow().then(() => dispatchEvent(new Event("bb:me")))}>Sign out</Button> : null}</div>
    </form>
  );
}
