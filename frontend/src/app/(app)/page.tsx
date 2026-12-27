"use client";

/**
 * Today = "Your next sitting". One decision (how long do you have? 3 choices, Hick), then the app
 * composes the sitting visibly (labor illusion) as a luminous thread of up to 4 beads:
 *   warm-up (only if away ≥ 2 days) → pull a thread (one meaning recall) → read to a breath mark
 *   that fits the time → end on a knot or a cliff (peak-end).
 * "Just listen" plays the Today audio episode. No streak unless opted in, no badges, no feed.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, BookOpen, Headphones, History, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, companionApi, errorText, todayApi, type BookContents, type TodayItem } from "@/lib/api";
import { local, type ReaderSpot } from "@/lib/local";
import { loadThreads } from "@/lib/threads";
import { planSitting, type SittingPlan } from "@/lib/sitting";
import { useShell } from "@/components/shell/AppShell";
import { readingApi } from "@/lib/api-reading";
import { StreakChip } from "@/components/blocks/you";
import { MorningLine } from "@/components/blocks/study";
import { TodayCard, Recall } from "@/components/TodayCard";
import { CountUp, Dust, GlowDefs, Knot } from "@/components/sutra";
import { Button, ErrorNote, Glass, TickProgress, cx, ease } from "@/components/ui";
import { AmbientRoom } from "@/components/living/AmbientRoom";
import { initial } from "@/components/living/PresenceCard";
import { NEUTRAL_SCENE, type Scene } from "@/lib/api-living";

type Minutes = 5 | 15 | 30;
type LastRoom = { scene: Scene; present: string[]; chapter: string; at: number };
type LastThought = { question: string; text: string };
type Bead = "warm" | "pull" | "read" | "end";
type Composed = {
  awayDays: number;
  /** recap text from the server planner, when away ≥ 2 days */
  recap?: string | null;
  endMessage?: string;
  item: TodayItem | null;
  itemError: string;
  plan: SittingPlan;
  knotDue: { id: string; question: string } | null;
};

const BEAD_LABEL: Record<Bead, string> = {
  warm: "Warm up",
  pull: "Pull a thread",
  read: "Read",
  end: "End on a high",
};

function dayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export default function Today() {
  const router = useRouter();
  const { books } = useShell();
  const [bookId, setBookId] = useState<string | null>(null);
  const [book, setBook] = useState<BookContents | null>(null);
  const [spot, setSpot] = useState<ReaderSpot | null>(null);
  const [slot, setSlot] = useState("");
  const [editingSlot, setEditingSlot] = useState(false);
  const [last, setLast] = useState<Minutes | null>(null);
  const [mode, setMode] = useState<"choose" | "composing" | "sitting" | "listen">("choose");
  const [steps, setSteps] = useState<{ label: string; count: string; done: boolean }[]>([]);
  const [composed, setComposed] = useState<Composed | null>(null);
  const [bead, setBead] = useState<Bead | null>(null);
  const [loose, setLoose] = useState<{ threads: number; books: number } | null>(null);
  const [dateLabel, setDateLabel] = useState("");
  const [composeErr, setComposeErr] = useState("");
  const [room, setRoom] = useState<LastRoom | null>(null);
  const [thought, setThought] = useState<LastThought | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setSlot(local.get("slot", ""));
      setLast(local.get<Minutes | null>("sittingMin", null));
      setDateLabel(new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }));
    });
  }, []);

  const started = useMemo(() => (books ?? []).filter((b) => typeof window !== "undefined" && local.spot(b.id)), [books]);

  // the current book: most recently read
  useEffect(() => {
    if (!books) return;
    let best: { id: string; at: number } | null = null;
    for (const b of books) {
      const s = local.spot(b.id);
      if (s && (!best || s.at > best.at)) best = { id: b.id, at: s.at };
    }
    queueMicrotask(() => setBookId((cur) => cur ?? best?.id ?? null));
    // loose threads across books (one line, links to the library)
    let off = false;
    const startedBooks = books.filter((b) => local.spot(b.id));
    void Promise.all(startedBooks.map((b) => loadThreads(b.id, local.spot(b.id)!.position))).then((all) => {
      if (off) return;
      const open = all.map((l) => l.filter((t) => !t.closed && t.kind !== "question").length);
      setLoose({ threads: open.reduce((a, b) => a + b, 0), books: open.filter((n) => n > 0).length });
    });
    return () => {
      off = true;
    };
  }, [books]);

  useEffect(() => {
    if (!bookId) return;
    let off = false;
    queueMicrotask(() => {
      setSpot(local.spot(bookId));
      setMode("choose");
      setComposed(null);
      // instant: the last copy of the contents, refreshed below
      const cached = local.get<BookContents | null>(`book:${bookId}`, null);
      if (cached) setBook((b) => b ?? cached);
      setRoom(local.get<LastRoom | null>(`lastRoom:${bookId}`, null));
      setThought(local.get<LastThought | null>(`lastThought:${bookId}`, null));
    });
    api
      .book(bookId)
      .then((b) => !off && setBook(b))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [bookId]);

  const compose = useCallback(
    async (min: Minutes) => {
      if (!book || !spot || !bookId) return;
      local.set("sittingMin", min);
      setLast(min);
      setMode("composing");
      setComposeErr("");
      const show: { label: string; count: string; done: boolean }[] = [];
      const push = (label: string, count = "") => {
        show.push({ label, count, done: false });
        setSteps([...show]);
      };
      const done = (count: string) => {
        show[show.length - 1] = { ...show[show.length - 1], count, done: true };
        setSteps([...show]);
      };
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      try {
        push("Checking when you last read");
        const awayDays = Math.floor((Date.now() - spot.at) / 86400000);
        await wait(350);
        done(awayDays < 1 ? "today" : awayDays === 1 ? "yesterday" : `${awayDays} days ago`);

        // Prefer the server planner (real word counts, real breath marks, spaced queue, due knots)
        push("Composing with the Book Brain");
        try {
          const sit = await readingApi.sitting(bookId, spot.position, min, "read", awayDays, book.language);
          done(`${sit.steps.length} steps`);
          const warm = sit.steps.find((x) => x.kind === "warmup");
          const recall = sit.steps.find((x) => x.kind === "recall");
          if (recall?.question) {
            push("Finding one thread worth pulling");
            await wait(250);
            done(recall.chapter ? `chapter ${recall.chapter}` : "ready");
          }
          push("Measuring pages to the next breath mark");
          await wait(250);
          done(`${sit.read.pages} pages`);
          push("Looking for a knot to open");
          await wait(250);
          done(sit.end.kind === "knot" ? "one is ready" : "none yet, end at the cliff");
          await wait(350);
          const endsAt = sit.read.ends_at === "chapter_end" ? "ends at the chapter's end" : sit.read.ends_at === "scene_break" ? "ends at a scene break" : "ends at a paragraph";
          setComposed({
            awayDays: warm ? Math.max(awayDays, 2) : awayDays,
            recap: warm?.recap ?? null,
            endMessage: sit.end.message,
            item: recall?.question && recall.item_id ? { book_id: bookId, id: recall.item_id, question: recall.question, chapter: recall.chapter ?? 0 } : null,
            itemError: "",
            plan: {
              pages: sit.read.pages,
              minutes: Math.max(1, Math.round(sit.read.est_minutes)),
              endsAtChapterEnd: sit.read.ends_at === "chapter_end",
              start: { chapter: sit.read.from_chapter, page: sit.read.from_page },
              stop: { chapter: sit.read.to_chapter, page: sit.read.to_page },
              label: `${sit.read.pages} page${sit.read.pages === 1 ? "" : "s"} · ${endsAt} · ~${Math.max(1, Math.round(sit.read.est_minutes))} min`,
            },
            knotDue: sit.end.kind === "knot" ? { id: "server", question: sit.end.question ?? sit.end.message } : null,
          });
          setBead(warm ? "warm" : recall?.question ? "pull" : "read");
          setMode("sitting");
          return;
        } catch {
          done("planning here instead");
        }

        push("Finding one thread worth pulling");
        const key = `bb:today:${bookId}:${dayKey()}`;
        let item: TodayItem | null = null;
        let itemError = "";
        try {
          const cached = sessionStorage.getItem(key);
          const ep = cached ? JSON.parse(cached) : await todayApi.episode([{ book_id: bookId, position: spot.position }], book.language);
          if (!cached) sessionStorage.setItem(key, JSON.stringify(ep));
          item = ep.items?.[0] ?? null;
        } catch (e) {
          itemError = errorText(e);
        }
        done(item ? `chapter ${item.chapter}` : "none due");

        push("Measuring pages to the next breath mark");
        const plan = planSitting(book, { chapter: spot.chapter, page: spot.page + 1 >= (book.toc[spot.chapter]?.pages ?? 1) ? spot.page : spot.page + 1 }, min - (item ? 1 : 0) - (awayDays >= 2 ? 1 : 0));
        await wait(300);
        done(`${plan.pages} pages`);

        push("Looking for a knot to open");
        let knotDue: Composed["knotDue"] = null;
        try {
          const envs = await companionApi.envelopes(bookId, spot.position);
          const seen = local.get<string[]>(`seen-open:${bookId}`, []);
          const fresh = envs.find((e) => e.status === "opened" && !seen.includes(e.id));
          if (fresh) knotDue = { id: fresh.id, question: fresh.question };
        } catch {}
        done(knotDue ? "one is ready" : "none yet, end at the cliff");
        await wait(400);

        setComposed({ awayDays, item, itemError, plan, knotDue });
        setBead(awayDays >= 2 ? "warm" : item ? "pull" : "read");
        setMode("sitting");
      } catch (e) {
        setComposeErr(errorText(e, "Couldn't compose the sitting."));
      }
    },
    [book, spot, bookId],
  );

  const beads: Bead[] = composed
    ? ([composed.awayDays >= 2 && "warm", composed.item && "pull", "read", "end"].filter(Boolean) as Bead[])
    : [];
  const readHref = composed && bookId ? `/read/${bookId}?stop=${composed.plan.stop.chapter}:${composed.plan.stop.page}` : "#";
  const chapterLeft = book && spot ? Math.max(0, (book.toc[spot.chapter]?.pages ?? 1) - spot.page - 1) : 0;

  return (
    <div className="relative isolate mx-auto flex w-full max-w-3xl flex-col px-4 pt-10 pb-10 sm:px-8">
      <AmbientRoom scene={room?.scene ?? NEUTRAL_SCENE} quiet paper="night" />
      <Dust count={60} />

      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="label">Today · {dateLabel}</span>
        <StreakChip hideWhenOff />
      </div>

      {books && books.length > 0 && !started.length && (
        <Glass className="p-8">
          <h1 className="display text-3xl font-semibold text-text">Your first sitting</h1>
          <p className="mt-2 text-sm text-text-2">Open a book once and Today will plan your next sitting around the time you have.</p>
          <Link href="/library" className="mt-5 inline-flex items-center gap-2 rounded-full bg-glow px-5 py-2.5 text-sm font-medium text-ink">
            <BookOpen size={15} /> Choose a book
          </Link>
        </Glass>
      )}
      {books && books.length === 0 && (
        <Glass className="p-8">
          <h1 className="display text-3xl font-semibold text-text">An empty shelf</h1>
          <p className="mt-2 text-sm text-text-2">Add the book you keep meaning to get back to.</p>
          <Link href="/library?add=1" className="mt-5 inline-flex items-center gap-2 rounded-full bg-glow px-5 py-2.5 text-sm font-medium text-ink">
            <Plus size={15} /> Add a book
          </Link>
        </Glass>
      )}

      {!book && started.length > 0 && (
        <div className="space-y-4 pt-2" aria-label="Finding your place">
          <div className="shimmer h-12 w-2/3 rounded-xl" />
          <div className="shimmer h-4 w-1/3 rounded" />
          <div className="mt-8 grid grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="shimmer h-24 rounded-2xl" />
            ))}
          </div>
        </div>
      )}

      {book && spot && (
        <>
          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease }}
            className="display text-4xl font-semibold text-text sm:text-5xl"
          >
            {slot ? (
              <>
                Your <span className="glow-text">{slot.replace(/^(on|in|at|during)\s+(the\s+)?/i, "")}</span> sitting
              </>
            ) : (
              "Your next sitting"
            )}
          </motion.h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-2">
            {started.length > 1 ? (
              <select
                value={bookId ?? ""}
                onChange={(e) => setBookId(e.target.value)}
                className="rounded-md border border-line-2 bg-ink-2 px-2 py-1 font-serif text-text italic"
                aria-label="Book for this sitting"
              >
                {started.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-serif text-text italic">{book.title}</span>
            )}
            <span className="label normal-case tracking-normal">
              ch {spot.chapter} · {chapterLeft ? `${chapterLeft} page${chapterLeft === 1 ? "" : "s"} to the chapter's end` : "at a chapter's end"}
            </span>
          </div>
          <div className="mt-2 text-xs text-text-3">
            {editingSlot ? (
              <form
                className="inline-flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  local.set("slot", slot.trim());
                  setEditingSlot(false);
                }}
              >
                <span>When do you usually read?</span>
                <input
                  autoFocus
                  value={slot}
                  onChange={(e) => setSlot(e.target.value)}
                  placeholder="on the metro"
                  aria-label="When you usually read"
                  className="w-40 border-b border-line-2 bg-transparent py-0.5 text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
                />
                <button type="submit" className="text-glow">
                  Keep
                </button>
              </form>
            ) : (
              <button onClick={() => setEditingSlot(true)} className="underline-offset-4 hover:text-text-2 hover:underline">
                {slot ? `Usually ${slot}. Change` : "When do you usually read? Name it, and Today will hold you to it."}
              </button>
            )}
          </div>

          {/* where you left them: the scene, the people mid-moment, your last thought */}
          {(room?.present.length || thought) && mode === "choose" && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, delay: 0.3, ease }}
              className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4"
            >
              {room && room.present.length > 0 && (
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-2">
                    {room.present.map((n, i) => (
                      <Link
                        key={n}
                        href={`/read/${bookId}?talk=${encodeURIComponent(n)}`}
                        title={`Talk to ${n}`}
                        className="relative grid h-9 w-9 place-items-center rounded-full font-serif text-sm text-glow-2 ring-1 ring-white/10 transition hover:z-10 hover:scale-110 hover:ring-glow/60"
                        style={{ background: "radial-gradient(circle at 35% 30%, rgba(255,179,158,0.3), rgba(16,16,22,0.95) 70%)", zIndex: 4 - i }}
                      >
                        {initial(n)}
                      </Link>
                    ))}
                  </div>
                  <p className="text-sm text-text-2">
                    You left them{room.scene.place ? <> in <span className="font-serif text-text italic">{room.scene.place}</span></> : null}
                    {room.scene.light.label ? <span className="text-text-3"> · {room.scene.light.label}</span> : null}
                  </p>
                </div>
              )}
              {thought && (
                <p className="max-w-md text-sm text-text-3">
                  You wrote: <span className="font-serif text-text-2 italic">“{thought.text.length > 90 ? thought.text.slice(0, 90) + "…" : thought.text}”</span>
                </p>
              )}
            </motion.div>
          )}

          {/* one decision, three choices */}
          <AnimatePresence mode="wait">
            {(mode === "choose" || mode === "listen") && (
              <motion.section key="choose" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-10">
                <h2 className="mb-4 text-[15px] text-text">How long do you have?</h2>
                <div className="grid grid-cols-3 gap-3">
                  {([5, 15, 30] as Minutes[]).map((m) => (
                    <button
                      key={m}
                      onClick={() => void compose(m)}
                      className={cx(
                        "glass group rounded-2xl px-4 py-6 text-left transition hover:border-glow/50",
                        last === m && "border-glow/40",
                      )}
                    >
                      <div className="display text-3xl font-semibold text-text">
                        {m}
                        <span className="ml-1 text-base font-normal text-text-3">min</span>
                      </div>
                      <div className="label mt-2 normal-case tracking-normal">
                        {m === 5 ? "a page or two" : m === 15 ? "a scene" : "to a chapter's end"}
                        {last === m ? " · last time" : ""}
                      </div>
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setMode(mode === "listen" ? "choose" : "listen")}
                  className="mt-4 inline-flex items-center gap-2 text-xs text-text-3 hover:text-text-2"
                  aria-expanded={mode === "listen"}
                >
                  <Headphones size={13} /> Eyes busy? Just listen
                </button>
                {mode === "listen" && books && (
                  <Glass className="mt-3 pt-4">
                    <TodayCard
                      books={books}
                      positions={Object.fromEntries(started.map((b) => [b.id, local.spot(b.id)!.position]))}
                      language={book.language}
                    />
                  </Glass>
                )}
              </motion.section>
            )}

            {mode === "composing" && (
              <motion.section key="composing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-10">
                <h2 className="mb-4 text-[15px] text-text">Composing your sitting…</h2>
                <TickProgress value={steps.filter((s) => s.done).length / 4} ticks={44} label="Composing" />
                <ol className="mt-5 space-y-2">
                  {steps.map((s) => (
                    <motion.li key={s.label} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3 text-sm">
                      <span className={s.done ? "h-1.5 w-1.5 rounded-full bg-text-2" : "breathe h-1.5 w-1.5 rounded-full bg-glow shadow-[0_0_8px_var(--glow)]"} />
                      <span className="flex-1 text-text">{s.label}</span>
                      <span className="label normal-case tracking-normal">{s.count}</span>
                    </motion.li>
                  ))}
                </ol>
                {composeErr && (
                  <div className="mt-4">
                    <ErrorNote onRetry={() => last && void compose(last)}>{composeErr}</ErrorNote>
                  </div>
                )}
              </motion.section>
            )}

            {mode === "sitting" && composed && (
              <motion.section key="sitting" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-10">
                <div className="mb-2 flex items-baseline justify-between">
                  <h2 className="text-[15px] text-text">
                    Your {last}-minute sitting · {beads.length} steps
                  </h2>
                  <button onClick={() => setMode("choose")} className="text-xs text-text-3 hover:text-text-2">
                    Change time
                  </button>
                </div>
                <SittingLine beads={beads} active={bead} onPick={setBead} knot={Boolean(composed.knotDue)} />

                <AnimatePresence mode="wait">
                  <motion.div key={bead} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease }}>
                    {bead === "warm" && (
                      <Glass className="p-5">
                        <div className="label mb-2">Warm up · 1 min</div>
                        <p className="font-serif text-lg text-text">You&apos;ve been away {composed.awayDays} days. Start with what you remember?</p>
                        {composed.recap && <p className="mt-2 text-sm leading-relaxed text-text-2">{composed.recap}</p>}
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Button variant="primary" onClick={() => router.push(`/read/${bookId}?recap=1&stop=${composed.plan.stop.chapter}:${composed.plan.stop.page}`)}>
                            <History size={14} /> Previously in…
                          </Button>
                          <Button variant="quiet" onClick={() => setBead(composed.item ? "pull" : "read")}>
                            Skip
                          </Button>
                        </div>
                      </Glass>
                    )}
                    {bead === "pull" && composed.item && (
                      <div>
                        <Recall item={composed.item} title={book.title} language={book.language} />
                        <div className="mt-3 flex justify-end">
                          <Button variant="ghost" onClick={() => setBead("read")}>
                            Next: read <ArrowRight size={14} />
                          </Button>
                        </div>
                      </div>
                    )}
                    {bead === "read" && (
                      <Glass className="p-5">
                        <div className="label mb-2">Read · to the next breath mark</div>
                        <p className="display text-2xl font-semibold text-text">
                          <CountUp value={composed.plan.pages} /> pages
                        </p>
                        <p className="mt-1 text-sm text-text-2">{composed.plan.label}</p>
                        <p className="mt-1 text-xs text-text-3">
                          From chapter {composed.plan.start.chapter}, page {composed.plan.start.page + 1} · a soft stop marker waits at the end.
                        </p>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Link href={readHref} className="inline-flex items-center gap-2 rounded-full bg-glow px-5 py-2.5 text-sm font-medium text-ink shadow-[0_0_30px_-8px_var(--glow)] hover:bg-glow-2">
                            <BookOpen size={15} /> Start reading
                          </Link>
                          <Link href={`${readHref}&listen=1`} className="inline-flex items-center gap-2 rounded-full border border-line-2 px-4 py-2.5 text-sm text-text hover:border-glow/50">
                            <Headphones size={15} /> Listen instead
                          </Link>
                        </div>
                      </Glass>
                    )}
                    {bead === "end" && (
                      <Glass className="flex items-center gap-4 p-5">
                        {composed.knotDue ? (
                          <>
                            <Knot size={34} />
                            <div className="flex-1">
                              <div className="label mb-1">End on a knot</div>
                              <p className="font-serif text-lg text-text">One of your predictions is ready to open: “{composed.knotDue.question}”</p>
                              <p className="mt-1 text-xs text-text-3">It opens in the book, after your pages.</p>
                            </div>
                          </>
                        ) : (
                          <div>
                            <div className="label mb-1">End at the cliff</div>
                            <p className="font-serif text-lg text-text">
                              {composed.endMessage ??
                                (composed.plan.endsAtChapterEnd ? "We'll stop you at the chapter's end, with one question to carry." : "We'll stop you mid-scene, at a good place to want more.")}
                            </p>
                            <p className="mt-1 text-xs text-text-3">Stop there, or one more scene. Your call.</p>
                          </div>
                        )}
                      </Glass>
                    )}
                  </motion.div>
                </AnimatePresence>
                {composed.itemError && bead === "pull" && <ErrorNote>{composed.itemError}</ErrorNote>}
              </motion.section>
            )}
          </AnimatePresence>
        </>
      )}

      {started.length > 0 && (
        <div className="mt-12">
          <MorningLine bookIds={started.map((b) => b.id)} language={book?.language ?? "en-IN"} onOpen={(id) => router.push(`/read/${id}`)} />
        </div>
      )}

      {loose && loose.threads > 0 && (
        <Link href="/library" className="mt-12 inline-flex items-center gap-2 self-start text-sm text-text-2 hover:text-text">
          <span className="h-1.5 w-1.5 rounded-full bg-glow shadow-[0_0_8px_var(--glow)]" />
          {loose.threads} loose thread{loose.threads === 1 ? "" : "s"} across {loose.books} book{loose.books === 1 ? "" : "s"}
          <ArrowRight size={13} />
        </Link>
      )}
    </div>
  );
}

/** Today's sitting line: one luminous thread, a bead per step, a knot at the end if one is due. */
function SittingLine({ beads, active, onPick, knot }: { beads: Bead[]; active: Bead | null; onPick: (b: Bead) => void; knot: boolean }) {
  const W = 1000;
  const xs = beads.map((_, i) => 60 + (i * (W - 120)) / Math.max(beads.length - 1, 1));
  const ai = active ? beads.indexOf(active) : 0;
  return (
    <div className="relative my-6">
      <svg viewBox={`0 0 ${W} 70`} className="h-[70px] w-full overflow-visible" aria-hidden>
        <GlowDefs id="sitting-glow" />
        {/* the whole thread, dim; the part up to the current step, lit */}
        <path d={`M20 30 Q ${W / 2} 44 ${W - 20} 30`} stroke="rgba(255,90,54,0.35)" strokeWidth={1.2} fill="none" />
        <motion.path
          d={`M20 30 Q ${W / 2} 44 ${W - 20} 30`}
          stroke="var(--glow)"
          strokeWidth={1.4}
          fill="none"
          filter="url(#sitting-glow)"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: Math.min(1, (xs[ai] ?? 60) / W + 0.02) }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0">
        {beads.map((b, i) => {
          const isEnd = b === "end";
          const on = i <= ai;
          const y = 30 + 14 * (1 - Math.pow((xs[i] - W / 2) / (W / 2), 2)) * 0.5 + 0;
          return (
            <button
              key={b}
              onClick={() => onPick(b)}
              aria-current={active === b ? "step" : undefined}
              className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2"
              style={{ left: `${(xs[i] / W) * 100}%`, top: y }}
            >
              {isEnd && knot ? (
                <Knot size={26} />
              ) : (
                <span
                  className={cx(
                    "block rounded-full transition",
                    active === b ? "h-4 w-4 bg-glow shadow-[0_0_16px_var(--glow)]" : on ? "h-3 w-3 bg-glow/80" : "h-3 w-3 border border-glow/50 bg-ink",
                  )}
                />
              )}
              <span className={cx("label whitespace-nowrap", active === b ? "text-text" : "")}>{BEAD_LABEL[b]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
