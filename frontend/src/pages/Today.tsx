import { motion } from "motion/react";
import { ArrowRight, Feather } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { api, companionApi, type BookContents, type Envelope, type Pin } from "@/lib/api";
import { readerApi, type ReaderProfile } from "@/lib/api-living";
import { Cover } from "@/ui/Cover";
import { TodayEpisode, TodayQueue } from "@/features/you";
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

/**
 * Today (PRD 6.3): one door back into the book. Where you were (the room, who was there),
 * the thought you left with, and how long you have: the sitting plan says where you'll stop.
 */
export function Today() {
  const nav = useNavigate();
  const { books, online } = useShell();
  const [last] = useState(() => lastSpot());
  const [book, setBook] = useState<BookContents | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [mins, setMins] = useState(15);
  // both cost Sarvam credits (audio), so they're made on request, not on every visit
  const [episode, setEpisode] = useState(false);
  const [queue, setQueue] = useState(false);
  const [profile, setProfile] = useState<ReaderProfile | null>(null);
  const [pins, setPins] = useState<Pin[]>([]);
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

  return (
    <div className="mx-auto w-full max-w-5xl px-6 pt-10 pb-24 sm:px-10">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={softSpring}>
        <div className="readout flex items-center gap-2">
          <span className={cx("h-1.5 w-1.5 rounded-full", online ? "bg-maroon-3" : "bg-ivory-3/40")} />
          <Scramble text={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }).toUpperCase()} />
        </div>
        <h1 className="chrome chrome-sweep mt-3 font-serif text-6xl leading-[0.95] tracking-tight sm:text-7xl" data-text={greeting()}>
          {greeting()}
        </h1>
      </motion.div>

      {!last ? (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 0.2 }} className="mt-14 max-w-xl">
          <p className="font-serif text-2xl leading-snug text-ivory-2">Pick a book from the shelf. The room will remember where you stopped, who was there, and what you were wondering.</p>
          <button onClick={() => nav("/library")} className="mt-8 inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-sm text-ivory hover:bg-maroon-2">
            Go to the shelf <ArrowRight size={14} />
          </button>
          {books && books.length > 0 && <div className="readout mt-4">{books.length} BOOKS WAITING</div>}
        </motion.div>
      ) : (
        <div className="mt-12 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* the door back in */}
          <motion.button
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...softSpring, delay: 0.15 }}
            whileHover={{ y: -4 }}
            onClick={() => nav(`/read/${last.bookId}`)}
            className="group relative overflow-hidden rounded-2xl border border-line-2 bg-room-2/80 p-7 text-left backdrop-blur-xl"
          >
            <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-maroon/25 blur-3xl transition-opacity group-hover:opacity-150" />
            <div className="readout flex justify-between">
              <span>WHERE YOU LEFT IT</span>
              <span>{Math.round(progress * 100)}% THROUGH</span>
            </div>
            <div className="mt-4 flex items-start gap-5">
              {book && (
                <motion.div initial={{ rotateY: -30, opacity: 0 }} animate={{ rotateY: -12, opacity: 1 }} whileHover={{ rotateY: 0 }} transition={softSpring} style={{ perspective: 800 }} className="hidden shrink-0 sm:block">
                  <Cover bookId={book.id} title={book.title} author={book.author} small className="aspect-[2/3] w-24 shadow-[0_24px_40px_-16px_rgba(0,0,0,1)]" />
                </motion.div>
              )}
              <div className="font-serif text-4xl leading-tight text-ivory">{book?.title ?? <Ink />}</div>
            </div>
            {book?.author && <div className="mt-1 font-serif text-lg text-ivory-3 italic">{book.author}</div>}
            {room?.scene?.place && (
              <div className="mt-6 font-serif text-lg leading-relaxed text-ivory-2">
                You were in <span className="text-ivory">{room.scene.place}</span>
                {room.scene.time && room.scene.time !== "unknown" ? `, ${room.scene.time}` : ""}
                {room.present?.length ? (
                  <>
                    {" "}with <span className="text-ivory">{room.present.slice(0, 3).join(", ")}</span>
                  </>
                ) : null}
                .
              </div>
            )}
            <div className="mt-6 h-px w-full overflow-hidden bg-white/[0.06]">
              <motion.div className="h-full bg-gradient-to-r from-maroon to-maroon-3" initial={{ width: 0 }} animate={{ width: `${progress * 100}%` }} transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1], delay: 0.4 }} />
            </div>
            <div className="mt-5 flex items-center gap-2 text-sm text-maroon-3">
              Step back in <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
            </div>
          </motion.button>

          <div className="space-y-6">
            {/* how long you have */}
            <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 0.25 }} className="rounded-2xl border border-line bg-room-2/70 p-6 backdrop-blur-xl">
              <div className="readout">HOW LONG DO YOU HAVE?</div>
              <div className="mt-3 flex gap-1 rounded-full border border-line p-1">
                {[5, 15, 30].map((m) => (
                  <button key={m} onClick={() => setMins(m)} className={cx("relative flex-1 rounded-full py-1.5 text-sm", mins === m ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                    {mins === m && <motion.span layoutId="mins" className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
                    <span className="relative">{m} min</span>
                  </button>
                ))}
              </div>
              {plan && (
                <motion.p key={mins} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 font-serif text-[17px] leading-snug text-ivory-2">
                  About <span className="text-ivory">{plan.pages} pages</span>. {plan.endsAtChapterEnd ? "Just enough to finish the chapter." : `You'll stop in chapter ${plan.stop.chapter}.`}
                </motion.p>
              )}
            </motion.div>

            {/* the thought you left with */}
            {thought && (
              <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 0.35 }} className="rounded-2xl border border-maroon-3/30 bg-maroon/10 p-6">
                <div className="readout inline-flex items-center gap-1.5 text-maroon-3">
                  <Feather size={11} /> YOU WERE WONDERING
                </div>
                <p className="mt-2 font-serif text-[17px] text-ivory-2 italic">{thought.question}</p>
                <p className="mt-2 font-serif text-lg text-ivory">“{thought.text}”</p>
                <p className="readout mt-3 text-[10px]">STILL THINK SO? THE BOOK MAY TELL YOU TONIGHT.</p>
              </motion.div>
            )}

            {(profile || pins.length > 0 || envs.length > 0) && (
              <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 0.42 }} className="rounded-2xl border border-line bg-room-2/70 p-6 backdrop-blur-xl">
                <div className="readout">WAITING FOR YOU IN THERE</div>
                <ul className="mt-3 space-y-2 font-serif text-[16px] leading-snug text-ivory-2">
                  {pins.filter((p) => p.answered).length > 0 && (
                    <li>
                      <span className="text-maroon-3">●</span> {pins.filter((p) => p.answered).length} of your pinned questions {pins.filter((p) => p.answered).length === 1 ? "has" : "have"} been answered.
                    </li>
                  )}
                  {pins.filter((p) => !p.answered).length > 0 && <li>○ Still pinned: “{pins.filter((p) => !p.answered)[0].question}”</li>}
                  {envs.filter((e) => e.status === "sealed").length > 0 && <li>✉ {envs.filter((e) => e.status === "sealed").length} sealed {envs.filter((e) => e.status === "sealed").length === 1 ? "guess is" : "guesses are"} waiting to open.</li>}
                  {profile?.favourite_people[0] && (
                    <li>
                      You keep coming back to <button onClick={() => nav(`/read/${last.bookId}?talk=${encodeURIComponent(profile.favourite_people[0])}`)} className="text-ivory underline decoration-maroon-3/60 underline-offset-4 hover:text-maroon-3">{profile.favourite_people[0]}</button>. Talk to them?
                    </li>
                  )}
                </ul>
              </motion.div>
            )}

            {stats && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="flex gap-8 px-1">
                {[
                  ["MIN TODAY", stats.today.minutes],
                  ["DAYS READ", stats.days_read],
                  ["WORDS KEPT", stats.words_learned],
                ].map(([k, v]) => (
                  <span key={k as string}>
                    <Count value={v as number} className="block font-mono text-2xl text-ivory" />
                    <span className="readout text-[9px]">{k}</span>
                  </span>
                ))}
              </motion.div>
            )}
          </div>
        </div>
      )}
      <motion.section initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={softSpring} className="mt-14 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-room-2/70 p-6 backdrop-blur-xl">
          <div className="readout mb-3">TODAY'S EPISODE</div>
          {episode ? <TodayEpisode /> : <button onClick={() => setEpisode(true)} className="font-serif text-xl text-ivory-2 hover:text-ivory">Make today's episode <span className="text-maroon-3">→</span><span className="readout mt-1 block">YESTERDAY'S CLIFF · ONE RECALL · ONE REVEAL · 2 MIN</span></button>}
        </div>
        <div className="rounded-2xl border border-line bg-room-2/70 p-6 backdrop-blur-xl">
          <div className="readout mb-3">WORTH REMEMBERING TODAY</div>
          {queue ? <TodayQueue /> : <button onClick={() => setQueue(true)} className="font-serif text-xl text-ivory-2 hover:text-ivory">Gather what's due <span className="text-maroon-3">→</span><span className="readout mt-1 block">SPACED RECALL FROM ALL YOUR BOOKS</span></button>}
        </div>
      </motion.section>
    </div>
  );
}
