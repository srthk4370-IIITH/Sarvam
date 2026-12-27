import { AnimatePresence, motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { ArrowRight, Feather, Mail, MessageCircle, Pin } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { api, companionApi, type BookContents, type Envelope, type Pin as PinT } from "@/lib/api";
import { readerApi, type ReaderProfile } from "@/lib/api-living";
import { Cover } from "@/ui/Cover";
import { Feed } from "./Feed";
import { youApi, type Stats } from "@/lib/api-you";
import { lastSpot, local } from "@/lib/local";
import { planSitting } from "@/lib/sitting";
import { useShell } from "@/shell/Shell";
import { Count, Scramble } from "@/ui/fx";
import { Ink, cx, softSpring, spring } from "@/ui/kit";

type LastRoom = { scene?: { place?: string; time?: string; mood?: string }; present?: string[]; chapter?: string };

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Still up?" : h < 12 ? "Good morning." : h < 17 ? "Good afternoon." : h < 21 ? "Good evening." : "A quiet night.";
}

const ease = [0.22, 1, 0.36, 1] as const;

/** Letters fall into place out of a blur, one after another. */
function Letters({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const still = useReducedMotion();
  return (
    <span className={className} aria-label={text}>
      {text.split("").map((c, i) => (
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

/** A section that rises in as it scrolls into view. */
function Rise({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 50 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ ...softSpring, delay }}>
      {children}
    </motion.div>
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

/**
 * Today (PRD 6.3): one door back into the book, told rather than tiled. A hero with the book you left
 * floating in the room, then the evening in sentences: how long you have, what you were wondering, what is
 * waiting inside, the day so far; then everything your books did meanwhile.
 */
export function Today() {
  const nav = useNavigate();
  const { books, online } = useShell();
  const [last] = useState(() => lastSpot());
  const [book, setBook] = useState<BookContents | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [mins, setMins] = useState(15);
  const [profile, setProfile] = useState<ReaderProfile | null>(null);
  const [pins, setPins] = useState<PinT[]>([]);
  const [envs, setEnvs] = useState<Envelope[]>([]);
  const room = last ? local.get<LastRoom | null>(`lastRoom:${last.bookId}`, null) : null;
  const thought = last ? local.get<{ question: string; text: string } | null>(`lastThought:${last.bookId}`, null) : null;

  useEffect(() => {
    if (last) {
      api.book(last.bookId).then(setBook).catch(() => {});
      readerApi.profile(last.bookId).then(setProfile).catch(() => {});
      companionApi.pins(last.bookId, last.spot.position).then(setPins).catch(() => {});
      companionApi.envelopes(last.bookId, last.spot.position).then(setEnvs).catch(() => {});
    }
    youApi.stats().then(setStats).catch(() => {});
  }, [last]);

  const plan = useMemo(() => (book && last ? planSitting(book, { chapter: last.spot.chapter, page: last.spot.page }, mins) : null), [book, last, mins]);
  const progress = book && last ? last.spot.position / Math.max(book.total_positions, 1) : 0;

  // hero motion: cursor tilt and scroll-away
  const hero = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const smx = useSpring(mx, { stiffness: 60, damping: 20 });
  const smy = useSpring(my, { stiffness: 60, damping: 20 });
  const { scrollYProgress } = useScroll({ target: hero, offset: ["start start", "end start"] });
  const textY = useTransform(scrollYProgress, [0, 1], [0, -80]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);

  const answered = pins.filter((p) => p.answered);
  const open = pins.filter((p) => !p.answered);
  const sealed = envs.filter((e) => e.status === "sealed");
  const fav = profile?.favourite_people[0];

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
              <Scramble text={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }).toUpperCase()} />
            </div>
            <h1 className="chrome mt-4 font-serif text-6xl leading-[0.95] tracking-tight [perspective:600px] sm:text-8xl">
              <Letters text={greeting()} />
            </h1>

            {!last ? (
              <>
                <Words
                  delay={0.7}
                  className="mt-10 max-w-xl font-serif text-2xl leading-snug text-ivory-2 sm:text-3xl"
                  parts={["Pick a book from the shelf. The room will remember where you stopped, who was there, and what you were wondering."]}
                />
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 1.6 }} className="mt-10 flex items-center gap-4">
                  <Magnetic onClick={() => nav("/library")} className="group inline-flex items-center gap-2 rounded-full bg-maroon px-7 py-3.5 text-base text-ivory shadow-[0_0_40px_-8px_rgba(226,100,120,0.7)] hover:bg-maroon-2">
                    Go to the shelf <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
                  </Magnetic>
                  {books && books.length > 0 && <span className="readout">{books.length} BOOKS WAITING</span>}
                </motion.div>
              </>
            ) : (
              <>
                <Words
                  delay={0.75}
                  className="mt-10 max-w-xl font-serif text-2xl leading-snug text-ivory-3 sm:text-[2rem] sm:leading-tight"
                  parts={[
                    "You left ",
                    { em: book?.title ?? "your book" },
                    ...(room?.scene?.place ? [" in ", { em: room.scene.place }] : []),
                    ...(room?.present?.length ? [", with ", { em: room.present.slice(0, 3).join(", ") }] : []),
                    ".",
                  ]}
                />
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 }} className="readout mt-4">
                  <Count value={Math.round(progress * 100)} className="text-ivory" />% THROUGH{book?.author ? ` · ${book.author.toUpperCase()}` : ""}
                </motion.div>
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 1.7 }} className="mt-10">
                  <Magnetic onClick={() => nav(`/read/${last.bookId}`)} className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full bg-maroon px-8 py-4 text-base text-ivory shadow-[0_0_50px_-8px_rgba(226,100,120,0.8)] hover:bg-maroon-2">
                    <motion.span aria-hidden className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent" initial={{ left: "-40%" }} animate={{ left: "140%" }} transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 2.5, ease: "easeInOut" }} />
                    <span className="relative">Step back in</span> <ArrowRight size={16} className="relative transition-transform group-hover:translate-x-1" />
                  </Magnetic>
                </motion.div>
              </>
            )}
          </motion.div>

          {last ? book ? <FloatingBook book={book} progress={progress} mx={smx} my={smy} scroll={scrollYProgress} /> : <Ink /> : books && books.length > 0 && <DriftingShelf books={books} />}
        </div>

        {/* scroll cue */}
        <motion.div aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.4 }} style={{ opacity: textOpacity }} className="absolute bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
          <span className="readout text-[9px]">THE EVENING</span>
          <motion.span className="h-8 w-px bg-gradient-to-b from-maroon-3 to-transparent" animate={{ scaleY: [0.3, 1, 0.3], originY: 0 }} transition={{ duration: 2, repeat: Infinity }} />
        </motion.div>
      </section>

      {/* ---------- the evening, in sentences ---------- */}
      {last && (
        <section className="relative mx-auto w-full max-w-3xl px-6 sm:px-10">
          {/* a thread runs down the evening */}
          <motion.div aria-hidden className="absolute top-0 bottom-0 left-6 w-px origin-top bg-gradient-to-b from-maroon-3/60 via-maroon/30 to-transparent sm:left-10" initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ duration: 2.2, ease }} />
          <div className="space-y-24 pl-8 sm:pl-12">
            <Rise>
              <div className="readout text-maroon-3">HOW LONG DO YOU HAVE?</div>
              <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-4 font-serif text-3xl leading-snug text-ivory-2 sm:text-4xl">
                <span>I have</span>
                <span className="inline-flex gap-1 rounded-full border border-line-2 p-1 align-middle text-base">
                  {[5, 15, 30].map((m) => (
                    <button key={m} onClick={() => setMins(m)} className={cx("relative rounded-full px-4 py-1.5", mins === m ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                      {mins === m && <motion.span layoutId="mins" className="absolute inset-0 rounded-full bg-maroon shadow-[0_0_20px_-4px_rgba(226,100,120,0.8)]" transition={spring} />}
                      <span className="relative">{m} min</span>
                    </button>
                  ))}
                </span>
              </div>
              <AnimatePresence mode="wait">
                {plan && (
                  <motion.p key={mins} initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -8 }} transition={spring} className="mt-5 font-serif text-2xl leading-snug text-ivory-3">
                    That's about <span className="text-ivory"><Count value={plan.pages} /> pages</span>. {plan.endsAtChapterEnd ? "Just enough to finish the chapter." : `You'll stop in chapter ${plan.stop.chapter}.`}
                  </motion.p>
                )}
              </AnimatePresence>
            </Rise>

            {thought && (
              <Rise>
                <div className="readout inline-flex items-center gap-1.5 text-maroon-3">
                  <motion.span initial={{ rotate: -30, y: -6 }} whileInView={{ rotate: 0, y: 0 }} viewport={{ once: true }} transition={{ ...spring, delay: 0.2 }}>
                    <Feather size={12} />
                  </motion.span>
                  YOU WERE WONDERING
                </div>
                <p className="mt-4 font-serif text-xl text-ivory-3 italic">{thought.question}</p>
                <blockquote className="relative mt-4 font-serif text-4xl leading-tight text-ivory">
                  <motion.span aria-hidden className="absolute -top-8 -left-6 font-serif text-[7rem] leading-none text-maroon-3/20" initial={{ opacity: 0, scale: 0.6 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={softSpring}>
                    “
                  </motion.span>
                  <Words parts={[thought.text]} />
                </blockquote>
                <p className="readout mt-5 text-[10px]">STILL THINK SO? THE BOOK MAY TELL YOU TONIGHT.</p>
              </Rise>
            )}

            {(answered.length > 0 || open.length > 0 || sealed.length > 0 || fav) && (
              <Rise>
                <div className="readout">WAITING FOR YOU IN THERE</div>
                <ul className="mt-5 space-y-5 font-serif text-2xl leading-snug text-ivory-2">
                  {[
                    answered.length > 0 && { icon: <Pin size={16} />, hot: true, body: <>{answered.length} of your pinned questions {answered.length === 1 ? "has" : "have"} been answered.</> },
                    open.length > 0 && { icon: <Pin size={16} />, body: <>Still pinned: <span className="text-ivory italic">“{open[0].question}”</span></> },
                    sealed.length > 0 && { icon: <Mail size={16} />, body: <>{sealed.length} sealed {sealed.length === 1 ? "guess is" : "guesses are"} waiting to open.</> },
                    fav && {
                      icon: <MessageCircle size={16} />,
                      body: (
                        <>
                          You keep coming back to{" "}
                          <button onClick={() => nav(`/read/${last.bookId}?talk=${encodeURIComponent(fav)}`)} className="text-ivory underline decoration-maroon-3/60 underline-offset-[6px] transition hover:text-maroon-3">
                            {fav}
                          </button>
                          . Talk to them?
                        </>
                      ),
                    },
                  ]
                    .filter(Boolean)
                    .map((x, i) => {
                      const it = x as { icon: ReactNode; body: ReactNode; hot?: boolean };
                      return (
                        <motion.li key={i} initial={{ opacity: 0, x: -24 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ ...spring, delay: i * 0.12 }} className="flex gap-4">
                          <span className={cx("mt-1.5 shrink-0", it.hot ? "text-maroon-3" : "text-ivory-3")}>{it.icon}</span>
                          <span>{it.body}</span>
                        </motion.li>
                      );
                    })}
                </ul>
              </Rise>
            )}

            {stats && (
              <Rise>
                <div className="readout">THE DAY SO FAR</div>
                <p className="mt-5 font-serif text-3xl leading-snug text-ivory-3">
                  <span className="text-ivory"><Count value={stats.today.minutes} /> minutes</span> read today,{" "}
                  <span className="text-ivory"><Count value={stats.days_read} /> {stats.days_read === 1 ? "day" : "days"}</span> of reading, and{" "}
                  <span className="text-ivory"><Count value={stats.words_learned} /> {stats.words_learned === 1 ? "word" : "words"}</span> kept.
                </p>
              </Rise>
            )}
          </div>
        </section>
      )}

      <div className="mx-auto w-full max-w-5xl px-6 pb-24 sm:px-10">
        <Feed />
      </div>
    </div>
  );
}
