import { Loading } from "@/ui/Slow";
import { motion } from "motion/react";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { forum, type WorkRow } from "@/lib/api-social";
import { Button, Panel, cx, spring } from "@/ui/kit";
import { NewMenu } from "./NewMenu";
import { PeopleSearch } from "./people";
import { local } from "@/lib/local";
import { CommunityTabs, Oops, PageHead, chapterLabel, inputCls, useBooks, useFetch, workIdFor } from "./common";
import { SpoilerButton } from "./Spoilers";

/** /community: a room for every book; yours first. */
export default function CommunityPage() {
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setAsked(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const works = useFetch(() => forum.works(asked), [asked], `works:${asked}`);
  const books = useBooks();
  const [finding, setFinding] = useState(false);
  const rows = works.data?.works ?? [];
  // "yours" is what you added or opened, as on the Library's shelf; the rest of the room's books are other rooms
  const own = books.filter((b) => (b as { mine?: boolean }).mine || local.spot(b.id));
  const mineIds = new Set(own.map(workIdFor));
  // books on your shelf that no one has opened a room for yet still get a door
  const extra: WorkRow[] = books
    .filter((b) => !rows.some((r) => r.work.work_id === workIdFor(b)) && (!asked || b.title.toLowerCase().includes(asked.toLowerCase())))
    .map((b) => ({ work: { work_id: workIdFor(b), title: b.title, author: b.author }, members: 0, posts: 0, your_chapter: null }));
  const busiest = (a: WorkRow, b: WorkRow) => b.posts - a.posts || b.members - a.members;
  const yours = [...rows.filter((r) => mineIds.has(r.work.work_id) || r.your_chapter != null), ...extra].sort(busiest);
  // a room nobody is in is only there when you search for it
  const others = rows.filter((r) => !yours.includes(r) && (asked || r.posts > 0 || r.members > 0)).sort(busiest);

  return (
    <div className="mx-auto max-w-4xl px-5 pt-8 pb-32 sm:px-8">
      <div className="mb-4 flex items-center justify-between gap-3 [&>nav]:mb-0">
        <CommunityTabs at="rooms" />
        <NewMenu />
      </div>
      <PageHead
        readout="COMMUNITY · NOTHING FROM PAGES YOU HAVEN'T REACHED"
        title="Who else is in your book"
        aside={
          <div className="flex flex-wrap items-center gap-2 [&_button]:whitespace-nowrap">
            <SpoilerButton />
            <Button onClick={() => setFinding(true)}>Find readers</Button>
            <Link to="/u/me">
              <Button><span className="sm:hidden">Profile</span><span className="max-sm:hidden">Your profile</span></Button>
            </Link>
          </div>
        }
      />
      <label className="relative mb-8 block">
        <Search size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ivory-3" />
        <input value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder="Find a book" aria-label="Find a book" className={cx(inputCls, "pl-10")} />
      </label>
      <Oops error={works.error} onRetry={works.reload} />
      {!works.data && !works.error && <Loading />}
      <Shelf title="Your books" rows={yours} />
      <Shelf title="Other rooms" rows={others} />
      <Panel open={finding} onClose={() => setFinding(false)} title="Find readers">
        {finding && <PeopleSearch onOpened={() => setFinding(false)} />}
      </Panel>
      {works.data && !yours.length && !others.length && <p className="font-serif text-xl text-ivory-3 italic">{asked ? "No room by that name yet." : "Open a book and its room appears here."}</p>}
    </div>
  );
}

function Shelf({ title, rows }: { title: string; rows: WorkRow[] }) {
  if (!rows.length) return null;
  return (
    <section className="mb-10">
      <div className="kicker mb-3">{title}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map((r, i) => (
          <motion.div key={r.work.work_id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: Math.min(i, 10) * 0.04 }} whileHover={{ y: -3 }} className="h-full">
            <Link to={`/community/${r.work.work_id}`} className="block h-full rounded-2xl border border-line bg-room-2/70 p-5 hover:border-line-2">
              <div className="font-serif text-2xl leading-tight text-ivory">{r.work.title}</div>
              <div className="mt-1 text-[13px] text-ivory-3">{r.work.author ?? "Unknown author"}</div>
              <div className="readout mt-4 flex gap-4 text-[9.5px]">
                {r.members > 0 && <span>{r.members} {r.members === 1 ? "READER" : "READERS"}</span>}
                {r.posts > 0 && <span>{r.posts} {r.posts === 1 ? "POST" : "POSTS"}</span>}
                {r.your_chapter != null && <span className="text-maroon-3">YOU · {chapterLabel(r.your_chapter)}</span>}
              </div>
              {!r.posts && <p className="mt-1 font-serif text-sm text-ivory-3 italic">No posts yet. Be the first at chapter 1.</p>}
            </Link>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
