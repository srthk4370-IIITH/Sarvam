import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Settings } from "lucide-react";
import Constellation from "@/features/you/Constellation";
import { Skel } from "@/brain/Skel";
import { Count } from "@/ui/fx";
import { youApi, type Stats, type Streak } from "@/lib/api-you";
import { readingApi } from "@/lib/api-reading";
import { nfApi } from "@/lib/api-nonfiction";
import { fictionApi } from "@/lib/api-fiction";
import { api } from "@/lib/api";
import { byId, forSurface } from "@/features/registry";
import { Mount } from "@/features/Host";
import { Favourites } from "@/foryou/Favourites";
import { Notes } from "@/foryou/Notes";
import { ProfileHero } from "@/foryou/ProfileHero";
import { lastSpot, local } from "@/lib/local";
import { spring } from "@/ui/kit";

/** R17/R18: the numbers of your reading, and the doors to memory and settings. */
function ReadingLife() {
  const [s, setS] = useState<Stats | null>(null);
  const [streak, setStreak] = useState<Streak | null>(null);
  useEffect(() => {
    youApi.stats().then(setS).catch(() => {});
    youApi.streak().then(setStreak).catch(() => {});
  }, []);
  const days = streak?.opt_in ? streak.current : 0;
  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-serif text-4xl text-ivory">Your reading life</h1>
        <span className="flex items-center gap-4">
          <Link to="/you/memory" className="text-sm text-ivory-2 underline hover:text-ivory">What the room remembers</Link>
          <button aria-label="Settings" onClick={() => dispatchEvent(new CustomEvent("bb:open-settings"))} className="rounded-full border border-line-2 p-2 text-ivory-2 hover:text-ivory">
            <Settings size={16} />
          </button>
        </span>
      </div>
      {/* the hero: your sky of books, people and ideas */}
      <div className="mt-6">
        <Constellation />
      </div>
      {!s ? (
        <Skel lines={2} className="mt-5" />
      ) : (
        <div className="mt-5 grid grid-cols-3 gap-4">
          {(
            [
              [Math.round(s.minutes), s.minutes === 1 ? "MINUTE" : "MINUTES"],
              [days, days === 0 ? "STREAK STARTS TODAY" : "DAY STREAK"],
              [s.books_finished, s.books_finished === 1 ? "BOOK FINISHED" : "BOOKS FINISHED"],
            ] as const
          ).map(([n, label]) => (
            <div key={label} className="border-l border-maroon-3/40 pl-3">
              <Count value={n} className="block font-mono text-4xl text-ivory" />
              <span className="readout">{label}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** R17: in a biography, their life thread sits right under your sky. */
function LifeThread() {
  const nav = useNavigate();
  const [last] = useState(() => lastSpot());
  const [isLife, setIsLife] = useState(false);
  useEffect(() => {
    if (last) api.book(last.bookId).then((b) => setIsLife(b.genre?.primary === "life_history")).catch(() => {});
  }, [last]);
  const def = byId("life_timeline");
  if (!last || !isLife || !def) return null;
  const { bookId, spot } = last;
  return (
    <section className="mt-14">
      <div className="readout text-maroon-3">{def.blurb.toUpperCase()}</div>
      <h2 className="mt-2 mb-5 font-serif text-4xl text-ivory">{def.title}</h2>
      <Mount def={def} props={{ bookId, book: null, position: spot.position, chapter: spot.chapter, page: spot.page, language: "en-IN", onJump: (p) => nav(`/read/${bookId}?at=${p}`), onClose: () => {} }} />
    </section>
  );
}

type KeptBook = { id: string; title: string; why: string | null; rules: string[]; words: string[] };

/** Lines you wrote for later, your rulebook and the words you saved, book by book. */
function Kept() {
  const [books, setBooks] = useState<KeptBook[] | null>(null);
  useEffect(() => {
    youApi
      .stats()
      .then((s) =>
        Promise.all(
          s.books.slice(0, 6).map(async (b) => {
            const at = local.spot(b.book_id)?.position ?? 0;
            const [why, rules, words] = await Promise.all([
              readingApi.why(b.book_id).then((w) => w.text ?? null).catch(() => null),
              nfApi.rulebook(b.book_id, at).then((r) => [...r.own.map((x) => x.my_words), ...r.rules.map((x) => (x as { my_words?: string }).my_words ?? "")].filter(Boolean)).catch(() => []),
              fictionApi.words(b.book_id).then((r) => r.words.map((w) => w.front)).catch(() => []),
            ]);
            return { id: b.book_id, title: b.title, why, rules, words };
          }),
        ),
      )
      .then((all) => setBooks(all.filter((b) => b.why || b.rules.length || b.words.length)))
      .catch(() => setBooks([]));
  }, []);
  return (
    <section className="mt-14">
      <div className="readout text-maroon-3">LINES, WORDS AND RULES</div>
      <h2 className="mt-2 font-serif text-4xl text-ivory">Kept for later</h2>
      {!books && <Skel className="mt-6" />}
      {books && !books.length && <p className="mt-6 font-serif text-xl text-ivory-3 italic">A line for future you, a saved word or a rule of your own waits here.</p>}
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {books?.map((b) => (
          <Link key={b.id} to={`/read/${b.id}`} className="rounded-2xl border border-line bg-room-2/70 p-5">
            <span className="readout">{b.title.toUpperCase()}</span>
            {b.why && <p className="mt-2 font-serif text-lg text-ivory italic">“{b.why}”</p>}
            {b.rules.slice(0, 3).map((r) => (
              <p key={r} className="mt-2 font-serif text-ivory-2">{r}</p>
            ))}
            {b.words.length > 0 && <p className="mt-2 text-sm text-ivory-3">{b.words.slice(0, 8).join(" · ")}</p>}
          </Link>
        ))}
      </div>
    </section>
  );
}

/** You (PRD 6.3, 7.14): your reading life first, then your public face, what you kept, and what you said. */
export function You() {
  const nav = useNavigate();
  const { hash } = useLocation();
  // /you#reads-you (the "Adapted" chip) opens Settings at "Your data"
  useEffect(() => {
    if (hash !== "#reads-you") return;
    const t = setTimeout(() => {
      dispatchEvent(new CustomEvent("bb:open-settings", { detail: { section: "data" } }));
      nav("/you", { replace: true });
    }, 0);
    return () => clearTimeout(t);
  }, [hash, nav]);

  const last = lastSpot();
  return (
    <div className="mx-auto w-full max-w-5xl px-6 pt-10 pb-24 sm:px-10">
      <ReadingLife />
      <LifeThread />
      <div className="mt-14">
        <ProfileHero />
      </div>
      <Kept />
      <Favourites />
      <Notes />
      {forSurface("you", ["any"])
        .filter((d) => !["onboarding", "today", "streak", "add_book", "page_report", "export_book", "constellation"].includes(d.id))
        .map((d, i) => (
          <motion.section key={d.id} initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ ...spring, delay: i * 0.03 }} className="mt-16">
            <div className="readout text-maroon-3">{d.blurb.toUpperCase()}</div>
            <h2 className="mt-2 mb-5 font-serif text-4xl text-ivory">{d.title}</h2>
            <Mount def={d} props={{ bookId: last?.bookId ?? "", book: null, position: last?.spot.position ?? 0, chapter: last?.spot.chapter ?? 0, page: last?.spot.page ?? 0, language: "en-IN", onJump: (p) => { if (last) nav(`/read/${last.bookId}?at=${p}`); }, onClose: () => {} }} />
          </motion.section>
        ))}
    </div>
  );
}
