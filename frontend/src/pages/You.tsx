import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { swr } from "@/lib/cache";
import { Link, useLocation, useNavigate } from "react-router";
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
import { t, useT } from "@/i18n";
import { lastSpot, local } from "@/lib/local";
import { spring } from "@/ui/kit";

// the English of the sections on this page, spelled here so the translator knows the app ships it
const FEATURE_TEXT = [
  "Morning line", "A line you kept, back again today",
  "Offline tonight", "Take the next stretch offline",
  "Gift a sealed line", "Give a book with a line that opens when they reach it",
  "Life thread", "See their life and people so far, and what age they are now.",
];
const featureText = (part: "title" | "blurb", id: string, english: string) => (FEATURE_TEXT.includes(english) ? t(`you.${part}.${id}`, english) : english);

/** R17/R18: the numbers of your reading, and the doors to memory and settings. */
function ReadingLife() {
  useT();
  const [s, setS] = useState<Stats | null>(null);
  const [streak, setStreak] = useState<Streak | null>(null);
  useEffect(() => {
    const a = swr("stats", youApi.stats, setS);
    const b = swr("streak", youApi.streak, setStreak);
    return () => {
      a();
      b();
    };
  }, []);
  const days = streak?.opt_in ? streak.current : 0;
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <h1 className="font-serif text-4xl text-ivory">{t("you.title", "Your reading life")}</h1>
        <span className="flex items-center gap-4 py-1">
          <Link to="/you/memory" className="text-sm text-ivory-2 underline hover:text-ivory">{t("you.memory", "What the room remembers")}</Link>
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
              [Math.round(s.minutes), s.minutes === 1 ? t("you.minute", "MINUTE") : t("you.minutes", "MINUTES")],
              [days, days === 0 ? t("streak.chip_start", "STREAK STARTS TODAY") : t("you.day_streak", "DAY STREAK")],
              [s.books_finished, s.books_finished === 1 ? t("you.book_finished", "BOOK FINISHED") : t("you.books_finished", "BOOKS FINISHED")],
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
  useT();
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
      <div className="readout text-maroon-3">{featureText("blurb", def.id, def.blurb).toUpperCase()}</div>
      <h2 className="mt-2 mb-5 font-serif text-4xl text-ivory">{featureText("title", def.id, def.title)}</h2>
      <Mount def={def} props={{ bookId, book: null, position: spot.position, chapter: spot.chapter, page: spot.page, language: "en-IN", onJump: (p) => nav(`/read/${bookId}?at=${p}`), onClose: () => {} }} />
    </section>
  );
}

type KeptBook = { id: string; title: string; why: string | null; rules: string[]; words: string[] };

/** Lines you wrote for later, your rulebook and the words you saved, book by book. */
function Kept() {
  useT();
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
      <div className="readout text-maroon-3">{t("you.kept_kicker", "LINES, WORDS AND RULES")}</div>
      <h2 className="mt-2 font-serif text-4xl text-ivory">{t("you.kept", "Kept for later")}</h2>
      {!books && <Skel className="mt-6" />}
      {books && !books.length && <p className="mt-6 font-serif text-xl text-ivory-3 italic">{t("you.kept_empty", "A line for future you, a saved word or a rule of your own waits here.")}</p>}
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
  useT();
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
            <div className="readout text-maroon-3">{featureText("blurb", d.id, d.blurb).toUpperCase()}</div>
            <h2 className="mt-2 mb-5 font-serif text-4xl text-ivory">{featureText("title", d.id, d.title)}</h2>
            <Mount def={d} props={{ bookId: last?.bookId ?? "", book: null, position: last?.spot.position ?? 0, chapter: last?.spot.chapter ?? 0, page: last?.spot.page ?? 0, language: "en-IN", onJump: (p) => { if (last) nav(`/read/${last.bookId}?at=${p}`); }, onClose: () => {} }} />
          </motion.section>
        ))}
    </div>
  );
}
