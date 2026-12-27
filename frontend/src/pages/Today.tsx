import { AnimatePresence, motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { call, send, youApi, type Profile } from "@/lib/api-you";
import { fictionApi, type MemoryItem } from "@/lib/api-fiction";
import { studyApi, type MorningLine } from "@/lib/api-study";
import { named } from "@/features/registry";
import { countParts, useBrainCount } from "@/brain/useBrainCount";
import { Skel } from "@/brain/Skel";
import { api, type BookContents } from "@/lib/api";
import { Cover } from "@/ui/Cover";
import { Feed } from "./Feed";
import { lastSpot, local } from "@/lib/local";
import { planSitting } from "@/lib/sitting";
import { useShell } from "@/shell/Shell";
import { Count, Scramble } from "@/ui/fx";
import { Button, cx, softSpring, spring } from "@/ui/kit";
import { maybeAsk } from "@/memory/ask";
import { t, useT } from "@/i18n";

type LastRoom = { scene?: { place?: string; time?: string; mood?: string }; present?: string[]; chapter?: string };

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? t("today.late", "Still up?") : h < 12 ? t("today.morning", "Good morning.") : h < 17 ? t("today.afternoon", "Good afternoon.") : h < 21 ? t("today.evening", "Good evening.") : t("today.night", "A quiet night.");
}

const ease = [0.22, 1, 0.36, 1] as const;

/** Letters fall into place out of a blur, one after another. */
function Letters({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const still = useReducedMotion();
  // splitting Indic scripts letter by letter breaks their shaping: those fall in word by word
  const pieces = /[\u0900-\u0DFF\u0600-\u06FF]/.test(text) ? text.split(/(\s+)/) : text.split("");
  return (
    <span className={className} aria-label={text}>
      {pieces.map((c, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="inline-block whitespace-pre"
          initial={still ? false : { opacity: 0, y: "0.4em", filter: "blur(12px)", rotateX: -70 }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)", rotateX: 0 }}
          transition={{ duration: 0.9, ease, delay: delay + i * 0.035 }}
        >
          {c}
        </motion.span>
      ))}
    </span>
  );
}

/** Words of a sentence surface one by one; children can carry emphasis. */
function Words({ parts, delay = 0, className }: { parts: (string | { em: string })[]; delay?: number; className?: string }) {
  const words = parts.flatMap((p) => (typeof p === "string" ? p.split(/(\s+)/).map((w) => ({ w, em: false })) : [{ w: p.em, em: true }]));
  let n = 0;
  return (
    <p className={className}>
      {words.map((x, i) =>
        /^\s+$/.test(x.w) ? (
          x.w
        ) : (
          <motion.span
            key={i}
            className={cx("inline-block", x.em && "text-ivory")}
            initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
            whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            viewport={{ once: true }}
            transition={{ duration: 0.7, ease, delay: delay + n++ * 0.045 }}
          >
            {x.w}
          </motion.span>
        ),
      )}
    </p>
  );
}

/** The button pulls toward the cursor a little, like it wants to be pressed. */
function Magnetic({ children, onClick, className }: { children: ReactNode; onClick: () => void; className?: string }) {
  const x = useSpring(0, { stiffness: 250, damping: 18 });
  const y = useSpring(0, { stiffness: 250, damping: 18 });
  return (
    <motion.button
      onClick={onClick}
      style={{ x, y }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left - r.width / 2) * 0.3);
        y.set((e.clientY - r.top - r.height / 2) * 0.4);
      }}
      onMouseLeave={() => {
        x.set(0);
        y.set(0);
      }}
      whileTap={{ scale: 0.96 }}
      className={className}
    >
      {children}
    </motion.button>
  );
}

/** The book floats in the hero: tilts toward the cursor, sinks back as you scroll away. */
function FloatingBook({ book, progress, mx, my, scroll }: { book: BookContents; progress: number; mx: MotionValue<number>; my: MotionValue<number>; scroll: MotionValue<number> }) {
  const rotY = useTransform(mx, [-1, 1], [-26, 6]);
  const rotX = useTransform(my, [-1, 1], [10, -10]);
  const sy = useTransform(scroll, [0, 1], [0, 160]);
  const sScale = useTransform(scroll, [0, 1], [1, 0.82]);
  const sOpacity = useTransform(scroll, [0, 0.9], [1, 0.2]);
  const R = 46;
  const C = 2 * Math.PI * R;
  return (
    <motion.div style={{ y: sy, scale: sScale, opacity: sOpacity, perspective: 1200 }} className="relative mx-auto w-52 sm:w-64">
      {/* glow and orbiting ring of progress */}
      <motion.div aria-hidden className="absolute -inset-16 rounded-full bg-maroon/30 blur-3xl" animate={{ opacity: [0.5, 0.85, 0.5], scale: [0.95, 1.05, 0.95] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }} />
      <svg aria-hidden viewBox="0 0 100 100" className="absolute -inset-12 h-[calc(100%+6rem)] w-[calc(100%+6rem)] -rotate-90 overflow-visible">
        <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="0.4" />
        <motion.circle cx="50" cy="50" r={R} fill="none" stroke="url(#ring)" strokeWidth="0.8" strokeLinecap="round" strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - progress) }} transition={{ duration: 2.2, ease, delay: 0.8 }} />
        <defs>
          <linearGradient id="ring" x1="0" x2="1">
            <stop offset="0" stopColor="rgb(120,20,40)" />
            <stop offset="1" stopColor="rgb(226,100,120)" />
          </linearGradient>
        </defs>
      </svg>
      <motion.div style={{ rotateY: rotY, rotateX: rotX }} initial={{ y: 80, opacity: 0, rotateZ: -6 }} animate={{ y: [0, -10, 0], opacity: 1, rotateZ: -3 }} transition={{ y: { duration: 6, repeat: Infinity, ease: "easeInOut", delay: 1.2 }, opacity: { duration: 1 }, rotateZ: softSpring }}>
        <Cover bookId={book.id} title={book.title} author={book.author} className="aspect-[2/3] w-full shadow-[0_60px_90px_-30px_rgba(0,0,0,1),0_0_80px_-30px_rgba(226,100,120,0.7)]" />
      </motion.div>
      {/* floor reflection */}
      <div aria-hidden className="mt-3 h-20 overflow-hidden opacity-20 [mask-image:linear-gradient(to_bottom,black,transparent)]">
        <div className="-scale-y-100 blur-[1px]">
          <Cover title={book.title} author={book.author} className="aspect-[2/3] w-full" />
        </div>
      </div>
    </motion.div>
  );
}

/** Covers drift slowly around an empty room until a book is picked. */
function DriftingShelf({ books }: { books: { id: string; title: string; author: string | null }[] }) {
  return (
    <div aria-hidden className="pointer-events-none relative mx-auto h-72 w-full max-w-md">
      {books.slice(0, 5).map((b, i) => (
        <motion.div
          key={b.id}
          className="absolute top-1/2 left-1/2 w-28"
          initial={{ opacity: 0, x: "-50%", y: "-50%", rotate: 0 }}
          animate={{ opacity: 1 - i * 0.12, x: [`${-50 + (i - 2) * 70}%`, `${-50 + (i - 2) * 78}%`, `${-50 + (i - 2) * 70}%`], y: ["-50%", `${-54 - i * 3}%`, "-50%"], rotate: (i - 2) * 9 }}
          transition={{ opacity: { delay: 0.3 + i * 0.12 }, x: { duration: 7 + i, repeat: Infinity, ease: "easeInOut" }, y: { duration: 5 + i, repeat: Infinity, ease: "easeInOut" }, rotate: softSpring }}
          style={{ zIndex: 5 - Math.abs(i - 2) }}
        >
          <Cover bookId={b.id} title={b.title} author={b.author} small className="aspect-[2/3] w-full shadow-[0_30px_50px_-20px_rgba(0,0,0,1)]" />
        </motion.div>
      ))}
    </div>
  );
}

/** R19 and R16: what you carry from the book you're in, and the words due for review. */
function Carrying({ bookId, position }: { bookId: string; position: number }) {
  useT();
  const nav = useNavigate();
  const count = useBrainCount(bookId, position);
  const [words, setWords] = useState<MemoryItem[]>([]);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    fictionApi.words(bookId, true).then((r) => setWords(r.words)).catch(() => {});
  }, [bookId]);
  const Review = named("WordReview");
  const word = words[0];
  const answer = (remembered: boolean) => {
    fictionApi.reviewWord(bookId, word.id, remembered).catch(() => {});
    setShown(false);
    setWords((w) => w.slice(1));
  };
  const parts = count ? countParts(count).filter((p) => p.n > 0) : [];
  return (
    <div className="mx-auto max-w-xl space-y-5">
      {parts.length > 0 && (
        <Link to={`/read/${bookId}/brain`} className="block rounded-3xl border border-maroon-3/25 p-5 hover:border-maroon-3">
          <span className="readout text-maroon-3">{t("today.brain", "YOUR BRAIN SO FAR")}</span>
          <span className="mt-2 block font-serif text-xl text-ivory">{parts.map((p) => `${p.n} ${p.label}`).join(" · ")} →</span>
        </Link>
      )}
      {word && (
        <div className="rounded-3xl border border-line bg-room-2/60 p-5">
          <span className="readout">{t("today.words", "WORDS TO REVIEW")} · {words.length}</span>
          {Review ? (
            <Review bookId={bookId} book={null} position={position} chapter={0} page={0} language="en-IN" onJump={(p) => nav(`/read/${bookId}?at=${p}`)} onClose={() => {}} />
          ) : (
            <>
              <p className="mt-2 font-serif text-2xl text-ivory">{word.front}</p>
              {word.context && <p className="mt-1 font-serif text-ivory-3 italic">{word.context}</p>}
              {shown ? (
                <>
                  <p className="mt-2 font-serif text-ivory-2">{word.back}</p>
                  <div className="mt-3 flex gap-2">
                    <Button tone="wax" onClick={() => answer(true)}>{t("today.knew", "I knew it")}</Button>
                    <Button onClick={() => answer(false)}>{t("today.not_yet", "Not yet")}</Button>
                  </div>
                </>
              ) : (
                <Button className="mt-3" onClick={() => setShown(true)}>{t("today.show_meaning", "Show meaning")}</Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** "You left X in Y, with Z." as one translatable sentence, the names bright. */
function leftOff(title: string, place?: string, people?: string) {
  const text =
    place && people ? t("today.left_place_people", "You left {title} in {place}, with {people}.")
    : place ? t("today.left_place", "You left {title} in {place}.")
    : people ? t("today.left_people", "You left {title}, with {people}.")
    : t("today.left", "You left {title}.");
  const values: Record<string, string> = { title, place: place ?? "", people: people ?? "" };
  return text.split(/(\{\w+\})/).map((part, i) => (i % 2 ? { em: values[part.slice(1, -1)] } : part));
}

/**
 * Today (PRD 6.3): one door back into the book, told rather than tiled. A hero with the book you left
 * floating in the room, then the evening in sentences: how long you have, what you were wondering, what is
 * waiting inside, the day so far; then everything your books did meanwhile.
 */
export function Today() {
  useT(); // re-render when the screen language changes
  const nav = useNavigate();
  const { books, online } = useShell();
  const [last] = useState(() => lastSpot());
  const [book, setBook] = useState<BookContents | null>(null);
  const [mins, setMins] = useState(15);
  const room = last ? local.get<LastRoom | null>(`lastRoom:${last.bookId}`, null) : null;

  useEffect(() => {
    if (last) {
      api.book(last.bookId).then(setBook).catch(() => {});
    }
  }, [last]);

  // what they told us, and how far they have really read (opening a book isn't reading it)
  const [me, setMe] = useState<Profile | null>(null);
  const [read, setRead] = useState<number | null>(null);
  useEffect(() => {
    youApi.profile().then(setMe).catch(() => {});
    youApi.stats().then((s) => setRead(s.books.find((b) => b.book_id === last?.bookId)?.progress ?? 0)).catch(() => {});
    const reminder = local.get<{ on: boolean; time: string } | null>("reminder", null);
    if (reminder?.on) call("/today/push/time", send("POST", { time: reminder.time })).catch(() => {});
    // on the second day, ask what they're reading for
    const day = new Date().toDateString();
    const first = local.get<string>("first-day", "");
    if (!first) local.set("first-day", day);
    else if (first !== day) {
      void maybeAsk("goal");
    }
  }, [last]);

  const plan = useMemo(() => (book && last ? planSitting(book, { chapter: last.spot.chapter, page: last.spot.page }, mins) : null), [book, last, mins]);
  const progress = read ?? 0;
  const goal = me?.onboarded_by === "voice" || me?.onboarded_by === "typed" ? me.daily_goal_minutes : 0; // the default goal isn't something they told us
  const told = goal
    ? (me?.city ? t("today.told_city", "{n} minutes tonight in {city}? Here's a short start.") : t("today.told", "{n} minutes tonight? Here's a short start."))
        .replace("{n}", String(goal))
        .replace("{city}", me?.city ?? "")
    : "";
  const lang = document.documentElement.lang;
  const locale = !lang || lang === "en" ? "en-IN" : `${lang}-IN`;

  // hero motion: cursor tilt and scroll-away
  const hero = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const smx = useSpring(mx, { stiffness: 60, damping: 20 });
  const smy = useSpring(my, { stiffness: 60, damping: 20 });
  const { scrollYProgress } = useScroll({ target: hero, offset: ["start start", "end start"] });
  const textY = useTransform(scrollYProgress, [0, 1], [0, -80]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);


  return (
    <div className="relative">
      {/* ---------- hero ---------- */}
      <section
        ref={hero}
        onMouseMove={(e) => {
          mx.set((e.clientX / innerWidth) * 2 - 1);
          my.set((e.clientY / innerHeight) * 2 - 1);
        }}
        className="relative mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-6xl flex-col justify-center px-6 pt-8 pb-16 sm:px-10"
      >
        <div className={cx("grid items-center gap-12", last && "lg:grid-cols-[1.25fr_1fr]")}>
          <motion.div style={{ y: textY, opacity: textOpacity }}>
            <div className="readout flex items-center gap-2">
              <motion.span className={cx("h-1.5 w-1.5 rounded-full", online ? "bg-maroon-3" : "bg-ivory-3/40")} animate={online ? { scale: [1, 1.8, 1], opacity: [1, 0.4, 1] } : {}} transition={{ duration: 2.4, repeat: Infinity }} />
              <Scramble text={new Date().toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }).toUpperCase()} />
            </div>
            <h1 className="chrome mt-4 font-serif text-6xl leading-[0.95] tracking-tight [perspective:600px] sm:text-8xl">
              <Letters text={greeting()} />
            </h1>

            {!last ? (
              <>
                <Words
                  delay={0.7}
                  className="mt-10 max-w-xl font-serif text-2xl leading-snug text-ivory-2 sm:text-3xl"
                  parts={[told ? `${told} ` : "", t("today.remember", "The room will remember where you stopped, who was there, and what you were wondering.")]}
                />
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 1.6 }} className="mt-10 flex items-center gap-4">
                  <Magnetic onClick={() => nav("/library")} className="group inline-flex items-center gap-2 rounded-full bg-maroon px-7 py-3.5 text-base text-ivory shadow-[0_0_40px_-8px_rgba(226,100,120,0.7)] hover:bg-maroon-2">
                    {t("today.pick_first", "Pick your first book")} <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
                  </Magnetic>
                  {books && books.length > 0 && <span className="readout">{books.length} {t("today.books_waiting", "BOOKS WAITING")}</span>}
                </motion.div>
              </>
            ) : (
              <>
                <Words
                  delay={0.75}
                  className="mt-10 max-w-xl font-serif text-2xl leading-snug text-ivory-3 sm:text-[2rem] sm:leading-tight"
                  parts={leftOff(book?.title ?? t("today.your_book", "your book"), room?.scene?.place, room?.present?.slice(0, 3).join(", "))}
                />
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 }} className="readout mt-4">
                  <Count value={Math.round(progress * 100)} className="text-ivory" />% {t("today.read", "READ")}{book?.author ? ` · ${book.author.toUpperCase()}` : ""}
                </motion.div>
                {told && <p className="mt-2 font-serif text-lg text-ivory-2">{told}</p>}
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 1.7 }} className="mt-10">
                  <Magnetic onClick={() => nav(`/read/${last.bookId}`)} className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full bg-maroon px-8 py-4 text-base text-ivory shadow-[0_0_50px_-8px_rgba(226,100,120,0.8)] hover:bg-maroon-2">
                    <motion.span aria-hidden className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent" initial={{ left: "-40%" }} animate={{ left: "140%" }} transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 2.5, ease: "easeInOut" }} />
                    <span className="relative">{t("common.step_back_in", "Step back in")}</span> <ArrowRight size={16} className="relative transition-transform group-hover:translate-x-1" />
                  </Magnetic>
                </motion.div>
                {/* how far tonight: pick the time, see the pages */}
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 2 }} className="mt-6 flex flex-wrap items-center gap-3">
                  <span className="inline-flex gap-0.5 rounded-full border border-line-2 bg-room-2/50 p-0.5 text-xs backdrop-blur">
                    {[5, 15, 30].map((m) => (
                      <button key={m} onClick={() => setMins(m)} className={cx("relative rounded-full px-3 py-1", mins === m ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                        {mins === m && <motion.span layoutId="mins" className="absolute inset-0 rounded-full bg-maroon/80" transition={spring} />}
                        <span className="relative">{m} {t("today.min", "min")}</span>
                      </button>
                    ))}
                  </span>
                  <AnimatePresence mode="wait">
                    {plan && (
                      <motion.span key={mins} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="font-serif text-[17px] text-ivory-3 italic">
                        ≈ <span className="text-ivory not-italic"><Count value={plan.pages} /> {t("today.pages", "pages")}</span> · {plan.endsAtChapterEnd ? t("today.finish_chapter", "just enough to finish the chapter") : t("today.stop_in", "you'll stop in chapter {n}").replace("{n}", String(plan.stop.chapter))}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.div>
              </>
            )}
          </motion.div>

          {last ? book ? <FloatingBook book={book} progress={progress} mx={smx} my={smy} scroll={scrollYProgress} /> : <Skel lines={6} className="mx-auto w-52" /> : books && books.length > 0 && <DriftingShelf books={books} />}
        </div>

        {/* scroll cue */}
        <motion.div aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.4 }} style={{ opacity: textOpacity }} className="absolute bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
          <span className="readout text-[9px]">{t("today.meanwhile", "MEANWHILE")}</span>
          <motion.span className="h-8 w-px bg-gradient-to-b from-maroon-3 to-transparent" animate={{ scaleY: [0.3, 1, 0.3], originY: 0 }} transition={{ duration: 2, repeat: Infinity }} />
        </motion.div>
      </section>

      <div className="mx-auto w-full max-w-5xl px-6 pb-24 sm:px-10">
        <KeptLine />
        {last && <Carrying bookId={last.bookId} position={last.spot.position} />}
        <Feed />
      </div>
    </div>
  );
}

/** The morning line: a sentence kept on an earlier day, back again today. */
function KeptLine() {
  const [d, setD] = useState<MorningLine | null>(null);
  useEffect(() => {
    studyApi.morningLine().then(setD).catch(() => {}); // optional: Today stands without it
  }, []);
  if (!d?.available || new Date(d.saved_at * 1000).toDateString() === new Date().toDateString()) return null;
  return (
    <figure className="mb-10 border-l-2 border-maroon-3/70 pl-4">
      <span className="readout">Morning line</span>
      <blockquote className="mt-1 font-serif text-2xl leading-snug text-ivory">{d.line}</blockquote>
      <figcaption className="readout mt-2">{d.book_title} · {d.chapter_title}</figcaption>
    </figure>
  );
}
