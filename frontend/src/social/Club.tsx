import { motion } from "motion/react";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { social, type Chat } from "@/lib/api-social";
import { Avatar, Dialog, Oops, inputCls, useAct, useBooks, useFetch, workIdFor } from "./common";
import { Button, cx, spring, useNote } from "@/ui/kit";

/** Pace bar with everyone's chapter dot, this week's prompt, and the pace setter. */
export function ClubHeader({ chat, myId, onChange }: { chat: Chat; myId?: string; onChange: (c: Chat) => void }) {
  const club = chat.club!;
  const [open, setOpen] = useState<"pace" | "invite" | null>(null);
  const [chapter, setChapter] = useState(club.pace?.chapter ?? 1);
  const [by, setBy] = useState(club.pace?.by ?? "");
  const [handle, setHandle] = useState("");
  const act = useAct();
  const note = useNote();
  const length = useBooks().find((b) => chat.work && workIdFor(b) === chat.work.work_id)?.chapters;
  const max = Math.max(1, length ?? 0, club.pace?.chapter ?? 0, ...club.members_progress.map((p) => p.chapter ?? 0));
  const at = (c: number) => `${Math.min(100, (c / max) * 100)}%`;
  const prompt = typeof club.prompt === "string" ? club.prompt : club.prompt?.text;
  return (
    <div className="space-y-3 border-b border-line px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="readout text-[9.5px]">{club.pace ? <span className="text-maroon-3">PACE · CHAPTER {club.pace.chapter} BY {club.pace.by}</span> : "NO PACE SET"}</span>
        <span className="flex gap-3">
          <button onClick={() => setOpen("pace")} className="readout text-[9.5px] hover:text-ivory">
            SET PACE
          </button>
          <button onClick={() => setOpen("invite")} className="readout inline-flex items-center gap-1 text-[9.5px] hover:text-ivory">
            <UserPlus size={10} /> INVITE
          </button>
        </span>
      </div>
      <div className="relative mx-3 h-7" role="img" aria-label={club.members_progress.map((p) => `${p.user.handle} at chapter ${p.chapter ?? 0}`).join(", ")}>
        <div className="absolute inset-x-0 top-1/2 h-[3px] rounded-full bg-white/[0.07]" />
        {club.pace && <motion.div initial={{ width: 0 }} animate={{ width: at(club.pace.chapter) }} transition={spring} className="absolute top-1/2 left-0 h-[3px] rounded-full bg-gradient-to-r from-maroon to-maroon-3" />}
        {club.members_progress.map((p, i) => (
          <motion.span
            key={p.user.user_id}
            initial={{ left: 0 }}
            animate={{ left: at(p.chapter ?? 0) }}
            transition={{ ...spring, delay: i * 0.05 }}
            title={`@${p.user.handle} · ${p.chapter ? `chapter ${p.chapter}` : "not started"}`}
            className={cx("absolute top-0.5 -ml-3", p.user.user_id === myId && "z-10 rounded-full ring-1 ring-maroon-3")}
            style={{ marginTop: (i % 3) * 2 - 2 }}
          >
            <Avatar user={p.user} size={24} />
          </motion.span>
        ))}
      </div>
      {prompt && (
        <div className="rounded-xl border border-line-2 bg-white/[0.02] px-3.5 py-2.5">
          <div className="readout text-[9px]">THIS WEEK · FROM CHAPTERS EVERYONE HAS PASSED · WRITTEN BY AI</div>
          <p className="mt-1 font-serif text-[16px] text-ivory">{prompt}</p>
        </div>
      )}
      <Dialog open={open === "pace"} onClose={() => setOpen(null)} title="Set the pace">
        <label className="block">
          <span className="kicker mb-1 block">Read up to chapter</span>
          <input type="number" min={1} max={length} value={chapter} onChange={(e) => setChapter(Number(e.target.value))} className={inputCls} />
        </label>
        <label className="block">
          <span className="kicker mb-1 block">By</span>
          <input type="date" value={by} onChange={(e) => setBy(e.target.value)} className={inputCls} />
        </label>
        {!!length && chapter > length && <p className="text-xs text-maroon-3">This book has {length} chapters.</p>}
        <Button
          tone="wax"
          disabled={chapter < 1 || (!!length && chapter > length) || !by}
          onClick={() =>
            act(async () => {
              const c = await social.patchClub(chat.id, { pace: { chapter, by } });
              onChange(c.club ? c : await social.club(chat.id));
              setOpen(null);
            })
          }
        >
          Set pace
        </Button>
      </Dialog>
      <Dialog open={open === "invite"} onClose={() => setOpen(null)} title="Invite to the club">
        <input value={handle} onChange={(e) => setHandle(e.target.value.replace(/^@/, "").toLowerCase())} placeholder="their_handle" aria-label="Handle" className={inputCls} />
        <Button
          tone="wax"
          disabled={!handle}
          onClick={() =>
            act(async () => {
              await social.clubInvite(chat.id, handle);
              note(`@${handle} is invited.`);
              setHandle("");
              setOpen(null);
            })
          }
        >
          Invite
        </Button>
      </Dialog>
    </div>
  );
}

export function NewClub({ onDone }: { onDone: (c: Chat) => void }) {
  const books = useBooks();
  const friends = useFetch(() => social.friends(), []);
  const [bookId, setBookId] = useState("");
  const [name, setName] = useState("");
  const [chapter, setChapter] = useState(1);
  const [by, setBy] = useState("");
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const act = useAct();
  const book = books.find((b) => b.id === bookId) ?? books[0];
  const tooFar = !!book && (chapter < 1 || chapter > book.chapters);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!book) return;
        setBusy(true);
        const c = await act(() => social.createClub({ work_id: workIdFor(book), name: name.trim(), pace: by ? { chapter, by } : undefined, invite }));
        setBusy(false);
        if (c) onDone(c);
      }}
    >
      {!books.length && <p className="font-serif text-ivory-3 italic">Add a book to your shelf first.</p>}
      <label className="block">
        <span className="kicker mb-1 block">Book</span>
        <select value={book?.id ?? ""} onChange={(e) => setBookId(e.target.value)} className={cx(inputCls, "bg-room-3")}>
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
      </label>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Club name" aria-label="Club name" maxLength={60} className={inputCls} />
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="kicker mb-1 block">Chapter</span>
          <input type="number" min={1} max={book?.chapters} value={chapter} onChange={(e) => setChapter(Number(e.target.value))} className={inputCls} />
        </label>
        <label>
          <span className="kicker mb-1 block">By (optional)</span>
          <input type="date" value={by} onChange={(e) => setBy(e.target.value)} className={inputCls} />
        </label>
      </div>
      <p className={cx("text-xs", tooFar ? "text-maroon-3" : "text-ivory-3")}>{tooFar ? `This book has ${book.chapters} chapters.` : "A pace is set only when there is a date too."}</p>
      <Oops error={friends.error} onRetry={friends.reload} />
      <div className="flex flex-wrap gap-1.5">
        {friends.data?.friends.map((f) => {
          const on = invite.includes(f.handle);
          return (
            <button type="button" key={f.user_id} aria-pressed={on} onClick={() => setInvite(on ? invite.filter((h) => h !== f.handle) : [...invite, f.handle])} className={cx("rounded-full border px-3 py-1 text-xs", on ? "border-maroon-3/60 bg-maroon text-ivory" : "border-line-2 text-ivory-3")}>
              @{f.handle}
            </button>
          );
        })}
      </div>
      <Button tone="wax" type="submit" disabled={!book || !name.trim() || (!!by && tooFar) || busy}>
        Start the club
      </Button>
    </form>
  );
}
