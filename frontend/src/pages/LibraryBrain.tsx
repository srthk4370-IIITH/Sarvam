import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { brainApi, type BookSummary, type BrainView } from "@/lib/api";
import { readerApi, type ReaderProfile } from "@/lib/api-living";
import { local } from "@/lib/local";
import { Count, Scramble } from "@/ui/fx";
import { spring } from "@/ui/kit";

type Shelf = { book: BookSummary; position: number; view: BrainView | null; profile: ReaderProfile | null };

const STOP = new Set("what when where which that this with from will would could should does have they them their there about into after before being been more most such than then very also just over only does doesn into does what who why how is are was were the and for not but his her him she he it its of to in on a an as by at be do or so if no".split(" "));
const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)));

/**
 * G5 library brain: the Brains of every book you've started, side by side. Each only as far as you've
 * read it. Threads from different books that ask about the same thing are tied together.
 */
export function LibraryBrain({ books }: { books: BookSummary[] }) {
  const nav = useNavigate();
  const [shelf, setShelf] = useState<Shelf[]>([]);
  useEffect(() => {
    const started = books.map((b) => ({ b, spot: local.spot(b.id) })).filter((x) => x.spot && x.spot.position > 0);
    Promise.all(
      started.map(async ({ b, spot }) => ({
        book: b,
        position: spot!.position,
        view: await brainApi.view(b.id, spot!.position).catch(() => null),
        profile: await readerApi.profile(b.id).catch(() => null),
      })),
    ).then(setShelf);
  }, [books]);
  if (shelf.length === 0) return null;

  // threads across books that share at least two content words
  const open = shelf.flatMap((s) => (s.view?.threads ?? []).filter((t) => !t.resolved).map((t) => ({ ...t, book: s.book, w: words(t.question) })));
  const ties: { a: (typeof open)[number]; b: (typeof open)[number]; shared: string[] }[] = [];
  for (let i = 0; i < open.length; i++)
    for (let j = i + 1; j < open.length; j++) {
      if (open[i].book.id === open[j].book.id) continue;
      const shared = [...open[i].w].filter((x) => open[j].w.has(x));
      if (shared.length >= 2) ties.push({ a: open[i], b: open[j], shared });
    }
  ties.sort((x, y) => y.shared.length - x.shared.length);

  return (
    <motion.section initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={spring} className="mx-auto mt-16 max-w-6xl px-6 sm:px-10">
      <div className="readout text-maroon-3">
        <Scramble text="THE LIBRARY STORY MAP · EVERY BOOK, ONLY AS FAR AS YOU'VE READ" />
      </div>
      <h2 className="chrome chrome-sweep mt-2 font-serif text-5xl leading-none" data-text="What you're carrying">
        What you're carrying
      </h2>
      <p className="mt-3 font-serif text-lg text-ivory-2">
        {(() => {
          const people = shelf.reduce((n, s) => n + (s.view?.people.length ?? 0), 0);
          const asked = open.length;
          return `${people} ${people === 1 ? "person" : "people"} met and ${asked} ${asked === 1 ? "question" : "questions"} still open, across ${shelf.length} ${shelf.length === 1 ? "book" : "books"}.`;
        })()}
      </p>
      <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {shelf.map((s, i) => {
          const threads = (s.view?.threads ?? []).filter((t) => !t.resolved);
          return (
            <motion.button
              key={s.book.id}
              initial={{ opacity: 0, y: 30, rotateX: 15 }}
              whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
              viewport={{ once: true }}
              transition={{ ...spring, delay: i * 0.08 }}
              whileHover={{ y: -4 }}
              onClick={() => nav(`/read/${s.book.id}/brain`)}
              className="relative overflow-hidden rounded-2xl border border-maroon-3/20 bg-[radial-gradient(120%_100%_at_0%_0%,rgba(var(--glow-deep),0.5),rgba(var(--wash),0.06)_65%)] p-5 text-left"
            >
              <div className="font-serif text-2xl text-ivory">{s.book.title}</div>
              <div className="mt-3 grid grid-cols-3 gap-3">
                {[
                  ["PEOPLE", s.view?.people.length ?? 0],
                  ["PLACES", s.view?.places.length ?? 0],
                  ["OPEN", threads.length],
                ].map(([k, v]) => (
                  <span key={k as string}>
                    <Count value={v as number} className="block font-mono text-2xl text-ivory" />
                    <span className="readout text-[9px]">{k}</span>
                  </span>
                ))}
              </div>
              {!!s.profile?.favourite_people.length && (
                <div className="mt-3 text-sm text-ivory-2">
                  <span className="readout mr-2 text-maroon-3">YOU FOLLOW</span>
                  {s.profile.favourite_people.slice(0, 3).join(" · ")}
                </div>
              )}
              {threads[0] && <p className="mt-3 line-clamp-2 border-l-2 border-[var(--maroon-3)]/70 pl-3 font-serif text-[15px] text-ivory-2 italic">{threads[0].question}</p>}
              <span className="readout mt-4 block text-[9px]">OPEN ITS STORY MAP →</span>
            </motion.button>
          );
        })}
      </div>
      {ties.length > 0 && (
        <div className="mt-10">
          <div className="readout mb-4">THREADS THAT ECHO ACROSS YOUR BOOKS</div>
          <div className="space-y-4">
            {ties.slice(0, 4).map((t, i) => (
              <motion.div key={i} initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ ...spring, delay: i * 0.1 }} className="grid items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
                <div className="rounded-xl border border-line-2 p-3">
                  <div className="readout text-[9px]">{t.a.book.title.toUpperCase()} · CH {t.a.chapter}</div>
                  <div className="mt-1 font-serif text-[15px] text-ivory italic">{t.a.question}</div>
                </div>
                <svg width="90" height="24" className="mx-auto overflow-visible">
                  <motion.path d="M0 12 C 30 0, 60 24, 90 12" fill="none" stroke="var(--maroon-3)" strokeWidth="1.6" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1.2 }} />
                  <text x="45" y="-2" textAnchor="middle" className="fill-maroon-3 font-mono text-[9px] uppercase">
                    {t.shared.slice(0, 2).join(" · ")}
                  </text>
                </svg>
                <div className="rounded-xl border border-line-2 p-3">
                  <div className="readout text-[9px]">{t.b.book.title.toUpperCase()} · CH {t.b.chapter}</div>
                  <div className="mt-1 font-serif text-[15px] text-ivory italic">{t.b.question}</div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </motion.section>
  );
}
