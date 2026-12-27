import { motion } from "motion/react";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { forum, type WorkRow } from "@/lib/api-social";
import { Button, Ink, cx, spring } from "@/ui/kit";
import { Oops, PageHead, inputCls, useBooks, useFetch, workIdFor } from "./common";
import { SpoilerButton } from "./Spoilers";

/** /community: a room for every book; yours first. */
export default function CommunityPage() {
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setAsked(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const works = useFetch(() => forum.works(asked), [asked]);
  const books = useBooks();
  const rows = works.data?.works ?? [];
  const mineIds = new Set(books.map(workIdFor));
  // books on your shelf that no one has opened a room for yet still get a door
  const extra: WorkRow[] = books
    .filter((b) => !rows.some((r) => r.work.work_id === workIdFor(b)) && (!asked || b.title.toLowerCase().includes(asked.toLowerCase())))
    .map((b) => ({ work: { work_id: workIdFor(b), title: b.title, author: b.author }, members: 0, posts: 0, your_chapter: null }));
  // one room per title (the shelf can hold the same book twice), busiest rooms first, so it never opens on a row of zeros
  const seen = new Set<string>();
  const once = (r: WorkRow) => {
    const k = r.work.title.trim().toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  };
  const busy = (a: WorkRow, b: WorkRow) => (b.your_chapter != null ? 1 : 0) - (a.your_chapter != null ? 1 : 0) || b.posts + b.members - (a.posts + a.members);
  const yours = [...rows.filter((r) => mineIds.has(r.work.work_id) || r.your_chapter != null), ...extra].sort(busy).filter(once);
  const others = rows.filter((r) => !yours.includes(r)).sort(busy).filter(once);

  return (
    <div className="mx-auto max-w-4xl px-5 pt-8 pb-32 sm:px-8">
      <PageHead
        readout="COMMUNITY · NOTHING FROM PAGES YOU HAVEN'T REACHED"
        title="Who else is in your book"
        aside={
          <div className="flex items-center gap-2">
            <SpoilerButton />
            <Link to="/u/me">
              <Button>Your profile</Button>
            </Link>
          </div>
        }
      />
      <label className="relative mb-8 block">
        <Search size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ivory-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a book" aria-label="Find a book" className={cx(inputCls, "pl-10")} />
      </label>
      <Oops error={works.error} onRetry={works.reload} />
      {!works.data && !works.error && <Ink label="Lighting the rooms…" />}
      <Shelf title="Your books" rows={yours} />
      <Shelf title="Other rooms" rows={others} />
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
          <motion.div key={r.work.work_id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: Math.min(i, 10) * 0.04 }} whileHover={{ y: -3 }}>
            <Link to={`/community/${r.work.work_id}`} className="block rounded-2xl border border-line bg-room-2/70 p-5 hover:border-line-2">
              <div className="font-serif text-2xl leading-tight text-ivory">{r.work.title}</div>
              {r.work.author && !/unknown/i.test(r.work.author) && <div className="mt-1 text-[13px] text-ivory-3">{r.work.author}</div>}
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ivory-3">
                {r.members + r.posts > 0 ? (
                  <>
                    {r.members > 0 && <span>{r.members} {r.members === 1 ? "reader" : "readers"}</span>}
                    {r.posts > 0 && <span>{r.posts} {r.posts === 1 ? "post" : "posts"}</span>}
                  </>
                ) : (
                  <span className="italic">Quiet so far. Start the first thread.</span>
                )}
                {r.your_chapter != null && <span className="text-maroon-3">{r.your_chapter ? `You're at chapter ${r.your_chapter}` : "You're reading this"}</span>}
              </div>
            </Link>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
