"use client";

/**
 * Session blocks (PRD 5.4, 6.2): your next sitting (Today), bite meter (1.12), pick up where you
 * stopped (1.14), head-start progress (2.3), wrap-up (2.21), stop or one more (2.22), heartbeat (2.23)
 * and the dynamic moment host (D4) that shows at most one moment per breath mark (4.2a).
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Bell, BookOpen, Headphones, Mail, MailOpen, Pause, Play, SkipForward, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  readingApi,
  type Bites,
  type DepthRecap,
  type Heartbeat as HeartbeatData,
  type MomentEvent,
  type MomentResponse,
  type Progress,
  type RecapDepth,
  type Sitting,
  type StopOrMore,
  type Wrapup,
} from "@/lib/api-reading";
import { Btn, Chip, CountUp, Err, FadeIn, Kicker, Panel, Stat, Working, cn, easeOut, errorText, useCall, usePlayer } from "./kit";

// ---------- Today: your next sitting ----------

const ENDS_AT: Record<string, string> = { chapter_end: "the chapter's end", scene_break: "a scene break", paragraph: "a pause" };

/**
 * Today as "your next sitting": pick 5 / 15 / 30 minutes (3 choices, Hick), read or listen; the plan
 * runs warm-up (only after 2+ days away) → one recall → pages to the nearest breath mark → a designed
 * end (a knot you tied opens, or the cliff). Mount as the Today screen's main card.
 */
export function NextSitting({
  bookId,
  bookTitle,
  position,
  language = "en-IN",
  daysAway = 0,
  onStart,
}: {
  bookId: string;
  bookTitle?: string;
  position: number;
  language?: string;
  daysAway?: number;
  onStart: (plan: Sitting) => void;
}) {
  const [minutes, setMinutes] = useState<5 | 15 | 30>(15);
  const [mode, setMode] = useState<"read" | "listen">("read");
  const call = useCall<Sitting>();
  const { run } = call;

  useEffect(() => {
    void run(() => readingApi.sitting(bookId, position, minutes, mode, daysAway, language));
  }, [bookId, position, minutes, mode, daysAway, language, run]);

  const plan = call.data;
  return (
    <Panel kicker="Your next sitting" title={bookTitle}>
      <div className="flex flex-wrap items-center gap-2">
        {([5, 15, 30] as const).map((m) => (
          <Chip key={m} active={minutes === m} onClick={() => setMinutes(m)}>
            {m} min
          </Chip>
        ))}
        <span className="mx-1 h-4 w-px bg-white/10" />
        <Chip active={mode === "read"} onClick={() => setMode("read")}>
          <span className="inline-flex items-center gap-1">
            <BookOpen size={11} /> read
          </span>
        </Chip>
        <Chip active={mode === "listen"} onClick={() => setMode("listen")}>
          <span className="inline-flex items-center gap-1">
            <Headphones size={11} /> listen
          </span>
        </Chip>
      </div>
      <div className="mt-5 min-h-[120px]">
        {call.busy && !plan && <Working label="Finding a good place to stop…" />}
        {call.error && <Err>{call.error}</Err>}
        {plan && (
          <ol className={cn("relative flex flex-col gap-3 border-l border-white/10 pl-5 transition-opacity", call.busy && "opacity-50")}>
            {plan.steps.map((s, i) => (
              <li key={i} className="relative">
                <span className={cn("absolute top-1.5 -left-[24px] h-[7px] w-[7px] rotate-45 border bg-black", s.kind === "end" ? "border-glow" : "border-white/40")} />
                {s.kind === "warmup" && (
                  <>
                    <Kicker>Warm-up · 30 s</Kicker>
                    <p className="mt-1 text-sm text-text-2">{s.why}</p>
                  </>
                )}
                {s.kind === "recall" && (
                  <>
                    <Kicker>One thing to recall</Kicker>
                    <p className="mt-1 font-serif text-[15px] text-text italic">{s.question}</p>
                  </>
                )}
                {s.kind === "read" && (
                  <>
                    <Kicker>{plan.mode === "listen" ? "Listen" : "Read"}</Kicker>
                    <p className="mt-1 text-sm text-text">
                      <CountUp value={s.pages ?? 0} /> pages to {ENDS_AT[s.ends_at ?? "paragraph"]} · about {Math.max(1, Math.round(s.est_minutes ?? 0))} min
                    </p>
                  </>
                )}
                {s.kind === "end" && (
                  <>
                    <Kicker className="text-glow">{s.end === "knot" ? "Ends on a knot you tied" : "Ends here"}</Kicker>
                    <p className="mt-1 text-sm text-text-2">{s.message}</p>
                  </>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      {plan && (
        <div className="mt-5">
          <Btn variant="primary" onClick={() => onStart(plan)}>
            <Play size={14} /> Start the sitting
          </Btn>
        </div>
      )}
    </Panel>
  );
}

// ---------- 1.12 Bite meter (goal gradient to the next breath mark) ----------

/** "4 min to the chapter's end": progress toward the next natural break. Mount in the reader's footer. */
export function BiteMeter({ bookId, position, minutes = 15 }: { bookId: string; position: number; minutes?: number }) {
  const [b, setB] = useState<Bites | null>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      readingApi
        .bites(bookId, position, minutes)
        .then((r) => alive && setB(r))
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [bookId, position, minutes]);
  const nb = b?.next_break;
  if (!nb) return null;
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[11px] text-text-3" title={`Ends at ${nb.end_chapter_title}`}>
      <span className="h-1 w-1 rounded-full bg-glow" />
      {Math.max(1, Math.round(nb.minutes))} min to {ENDS_AT[nb.ends_at]}
    </span>
  );
}

// ---------- 1.14 Pick up where you stopped ----------

/**
 * On return: choose the recap depth (short / medium / full); recaps cover only what you read and
 * end on your last line. Mount inside the "Previously in" sheet as the "Just recap" branch.
 */
export function PickUpRecap({
  bookId,
  position,
  language = "en-IN",
  onContinue,
}: {
  bookId: string;
  position: number;
  language?: string;
  onContinue?: () => void;
}) {
  const [depth, setDepth] = useState<RecapDepth | null>(null);
  const call = useCall<DepthRecap>();
  const player = usePlayer();

  async function pick(d: RecapDepth) {
    setDepth(d);
    player.stop();
    const r = await call.run(() => readingApi.recapDepth(bookId, position, d, language, d !== "full"));
    if (r?.audios.length) player.play(r.audios);
  }

  return (
    <Panel kicker="Pick up where you stopped" title="How much do you need?">
      <div className="flex gap-2">
        {(["short", "medium", "full"] as const).map((d) => (
          <Chip key={d} active={depth === d} onClick={() => void pick(d)}>
            {d === "short" ? "30 s" : d === "medium" ? "1 min" : "everything"}
          </Chip>
        ))}
      </div>
      <div className="mt-4 min-h-[60px]">
        {call.busy && <Working label="Remembering what you read…" />}
        {call.error && <Err onRetry={() => depth && void pick(depth)}>{call.error}</Err>}
        {call.data && !call.busy && (
          <FadeIn className="flex flex-col gap-3">
            {call.data.chapters.length > 0 ? (
              call.data.chapters.map((c) => (
                <div key={c.title}>
                  <Kicker>{c.title}</Kicker>
                  <p className="mt-1 font-serif text-[15px] leading-relaxed text-text">{c.recap}</p>
                </div>
              ))
            ) : (
              <p className="font-serif text-[15px] leading-relaxed text-text">{call.data.recap}</p>
            )}
            {call.data.last_line && (
              <blockquote className="border-l border-glow/60 pl-3 font-serif text-sm text-text-2 italic">Where you stopped: “{call.data.last_line}”</blockquote>
            )}
            <div className="flex items-center gap-2">
              {call.data.audios.length > 0 && (
                <Btn variant="ghost" onClick={() => (player.playing ? player.stop() : player.play(call.data!.audios))}>
                  {player.playing ? <Pause size={14} /> : <Play size={14} />} {player.playing ? "Pause" : "Listen"}
                </Btn>
              )}
              {onContinue && (
                <Btn variant="primary" onClick={onContinue}>
                  Continue reading
                </Btn>
              )}
            </div>
          </FadeIn>
        )}
      </div>
    </Panel>
  );
}

// ---------- 2.3 Head-start progress ----------

/**
 * Never 0%, chapter-sized goals: the book bar includes a head start, and the next goal is the
 * chapter you're in. Mount on the book card (Library / Today) and in the reader's chapter menu.
 */
export function HeadStartProgress({ bookId, position, compact = false }: { bookId: string; position: number; compact?: boolean }) {
  const [p, setP] = useState<Progress | null>(null);
  useEffect(() => {
    let alive = true;
    readingApi
      .progress(bookId, position)
      .then((r) => alive && setP(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [bookId, position]);
  if (!p) return null;
  const bar = (
    <div className="h-px w-full bg-white/[0.08]">
      <motion.div className="h-full bg-glow" style={{ boxShadow: "0 0 6px var(--glow)" }} initial={{ width: 0 }} animate={{ width: `${p.chapter.percent}%` }} transition={{ duration: 0.8, ease: easeOut }} />
    </div>
  );
  if (compact)
    return (
      <div className="flex flex-col gap-1.5">
        {bar}
        <span className="font-mono text-[11px] text-text-3">{p.next_goal}</span>
      </div>
    );
  return (
    <Panel kicker="Progress" title={p.next_goal}>
      {bar}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
        <Stat value={`${Math.round(p.book_percent)}%`} label="of the book" />
        <Stat value={p.endowed.people_met} label="people met" color="var(--people)" />
        <Stat value={p.endowed.questions_open} label="open questions" color="var(--threads)" />
        <Stat value={`${p.daily.done_today}/${p.daily.chapters_per_day}`} label="chapters today" />
      </div>
      {p.goals.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1.5">
          {p.goals.map((g) => (
            <li key={g.chapter} className="flex justify-between font-mono text-[11px] text-text-3">
              <span>{g.title}</span>
              <span>{Math.max(1, Math.round(g.minutes))} min</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ---------- 2.22 Stop at a cliff / one more scene ----------

/** Both choices always shown; one is suggested (never pushes bingeing). Mount at a breath mark after a sitting. */
export function StopOrMoreCard({
  data,
  bookId,
  position,
  onStop,
  onOneMore,
}: {
  data?: StopOrMore;
  bookId?: string;
  position?: number;
  onStop: () => void;
  onOneMore: (endPosition: number | null) => void;
}) {
  const [d, setD] = useState<StopOrMore | null>(data ?? null);
  useEffect(() => {
    if (data || !bookId || position === undefined) return;
    readingApi.cliff(bookId, position).then(setD).catch(() => {});
  }, [data, bookId, position]);
  if (!d) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text-2">{d.message}</p>
      <div className="flex flex-wrap gap-2">
        <Btn variant={d.suggest === "stop" ? "primary" : "ghost"} onClick={onStop}>
          Stop here
        </Btn>
        <Btn variant={d.suggest === "one_more" ? "primary" : "ghost"} onClick={() => onOneMore(d.one_more.end_position)}>
          <SkipForward size={14} /> One more scene{d.one_more.minutes ? ` · ${Math.max(1, Math.round(d.one_more.minutes))} min` : ""}
        </Btn>
      </div>
    </div>
  );
}

// ---------- 2.21 Session wrap-up ----------

/**
 * A 60-90 s skippable genre moment (name your chapter / the line that stayed / what would you do /
 * try tomorrow / one why-question / agreement 0-10), then stop-or-one-more. Usually rendered by
 * MomentHost; can be mounted alone at the end of a sitting.
 */
export function WrapUpCard({
  bookId,
  wrapup,
  onDone,
  onOneMore,
}: {
  bookId: string;
  wrapup: Wrapup;
  onDone: () => void;
  onOneMore?: (endPosition: number | null) => void;
}) {
  const [answer, setAnswer] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!wrapup.kind) return null;

  async function send(value: string) {
    if (!value.trim() || !wrapup.kind) return;
    setBusy(true);
    setErr("");
    try {
      const r = await readingApi.wrapupAnswer(bookId, wrapup.kind, value, wrapup.position ?? 0, wrapup.chapter);
      setReply(r.message);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel kicker="Before you go · skippable" title={wrapup.prompt}>
      {!reply && (
        <>
          {wrapup.options && wrapup.options.length > 0 ? (
            <div className="flex flex-col gap-2">
              {wrapup.options.map((o) => (
                <button
                  key={o}
                  onClick={() => void send(o)}
                  disabled={busy}
                  className="rounded-xl border border-white/10 px-4 py-3 text-left font-serif text-[15px] text-text transition hover:border-glow/50"
                >
                  {wrapup.kind === "line_that_stayed" ? `“${o}”` : o}
                </button>
              ))}
            </div>
          ) : wrapup.kind === "mind_shift" ? (
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: 11 }, (_, i) => (
                <Chip key={i} onClick={() => void send(String(i))}>
                  {i}
                </Chip>
              ))}
            </div>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send(answer);
              }}
            >
              <input
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                autoFocus
                placeholder={wrapup.kind === "name_chapter" ? "Your title for this chapter" : "Your answer"}
                className="flex-1 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/50 focus:outline-none"
              />
              <Btn type="submit" variant="primary" busy={busy} disabled={!answer.trim()}>
                Keep
              </Btn>
            </form>
          )}
        </>
      )}
      {reply && <FadeIn className="font-serif text-[15px] text-text">{reply}</FadeIn>}
      {err && <Err>{err}</Err>}
      <div className="mt-5 border-t border-white/[0.07] pt-4">
        {wrapup.stop_or_more ? (
          <StopOrMoreCard data={wrapup.stop_or_more} onStop={onDone} onOneMore={(p) => (onOneMore ? onOneMore(p) : onDone())} />
        ) : (
          <Btn variant="quiet" onClick={onDone}>
            Skip
          </Btn>
        )}
      </div>
    </Panel>
  );
}

// ---------- 2.23 Session heartbeat ----------

/** Optional tension line of today's pages, with the peak page to replay. Mount in the wrap-up, collapsed. */
export function HeartbeatLine({
  bookId,
  from,
  to,
  onReplay,
}: {
  bookId: string;
  from?: number;
  to?: number;
  onReplay?: (chapter: number, page: number) => void;
}) {
  const call = useCall<HeartbeatData>();
  const { run } = call;
  const reduce = useReducedMotion();
  useEffect(() => {
    void run(() => readingApi.heartbeat(bookId, from, to));
  }, [bookId, from, to, run]);
  const d = call.data;
  const W = 320;
  const H = 64;
  const pts = d?.points ?? [];
  const path = pts.map((p, i) => `${i ? "L" : "M"}${(i / Math.max(pts.length - 1, 1)) * W},${H - 6 - p.tension * (H - 12)}`).join(" ");
  const peakIdx = d?.peak ? pts.findIndex((p) => p.chapter === d.peak!.chapter && p.page === d.peak!.page) : -1;
  return (
    <Panel kicker="Today's heartbeat">
      {call.busy && <Working label="Feeling the pulse of today's pages…" />}
      {call.error && <Err>{call.error}</Err>}
      {d && pts.length === 0 && <p className="text-sm text-text-3">{d.message ?? "Nothing read today yet."}</p>}
      {pts.length > 0 && (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full overflow-visible" role="img" aria-label="Tension across today's pages">
            <motion.path d={path} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={1} initial={{ pathLength: reduce ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: easeOut }} />
            {peakIdx >= 0 && (
              <circle cx={(peakIdx / Math.max(pts.length - 1, 1)) * W} cy={H - 6 - pts[peakIdx].tension * (H - 12)} r={3.5} fill="var(--glow)" style={{ filter: "drop-shadow(0 0 6px var(--glow))" }} />
            )}
          </svg>
          {d?.peak && (
            <div className="mt-3 flex items-start justify-between gap-3">
              <p className="font-serif text-sm text-text-2 italic">Peak · {d.peak.chapter_title}{d.peak.line ? `: “${d.peak.line}”` : ""}</p>
              {onReplay && (
                <Btn variant="ghost" onClick={() => onReplay(d.peak!.chapter, d.peak!.page)}>
                  <Play size={13} /> Replay
                </Btn>
              )}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

// ---------- D4 Moment host ----------

/**
 * At a breath mark, asks the server for AT MOST ONE moment (envelope reveal > pin chime > echo >
 * prediction > wrap-up; at the last page, your "why I started" line) and renders it. Mount once in
 * the reader; change `trigger` (e.g. `${chapter}:${page}`) with `event` on page turns and chapter ends.
 */
export function MomentHost({
  bookId,
  position,
  chapter,
  event,
  trigger,
  language = "en-IN",
  onClose,
  onOneMore,
}: {
  bookId: string;
  position: number;
  chapter: number;
  event: MomentEvent;
  trigger: string;
  language?: string;
  onClose?: () => void;
  onOneMore?: (endPosition: number | null) => void;
}) {
  const [res, setRes] = useState<MomentResponse | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [conf, setConf] = useState(0.6);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const player = usePlayer();

  useEffect(() => {
    let alive = true;
    readingApi
      .moment(bookId, position, event, language, chapter)
      .then((r) => {
        if (!alive) return;
        setFeedback(null);
        setAnswer("");
        setErr("");
        setRes(r);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, trigger]);

  const close = useCallback(() => {
    player.stop();
    setRes(null);
    onClose?.();
  }, [player, onClose]);

  const m = res?.moment;
  async function act(fn: () => Promise<string>) {
    setBusy(true);
    setErr("");
    try {
      setFeedback(await fn());
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {m && (
        <motion.div
          className="fixed inset-x-0 bottom-6 z-40 mx-auto w-[min(520px,calc(100vw-2rem))]"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.45, ease: easeOut }}
          role="dialog"
          aria-label="A moment at the break"
        >
          {m.kind === "wrapup" && m.wrapup ? (
            <WrapUpCard bookId={bookId} wrapup={m.wrapup} onDone={close} onOneMore={onOneMore} />
          ) : (
            <Panel
              kicker={
                { why_line: "Why you started", envelope_reveal: "A seal breaks", pin_chime: "Your question", echo: "An echo", prediction: "Seal a guess", wrapup: "" }[m.kind]
              }
              actions={
                <button onClick={close} className="font-mono text-[10px] tracking-[0.16em] text-text-3 uppercase hover:text-text">
                  Not now
                </button>
              }
            >
              {m.kind === "why_line" && (
                <div className="flex flex-col gap-3">
                  <p className="text-sm text-text-2">{m.message}</p>
                  {m.text && <p className="font-serif text-lg text-text italic">“{m.text}”</p>}
                  {m.has_audio && (
                    <Btn variant="primary" onClick={() => player.play([readingApi.whyAudioUrl(bookId)])}>
                      <Play size={14} /> Hear yourself
                    </Btn>
                  )}
                </div>
              )}
              {m.kind === "envelope_reveal" && m.envelope && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-2 text-glow">
                    <MailOpen size={16} />
                    <span className="font-serif text-[15px] text-text italic">{m.envelope.question}</span>
                  </div>
                  <p className="text-sm text-text-2">
                    You guessed: <span className="text-text">“{m.envelope.guess}”</span> · {Math.round((m.envelope.confidence <= 1 ? m.envelope.confidence : m.envelope.confidence / 100) * 100)}% sure
                  </p>
                  {m.envelope.outcome && <p className="font-serif text-[15px] text-text">{m.envelope.outcome}</p>}
                  <Kicker className={m.envelope.correct ? "text-glow" : ""}>{m.envelope.correct ? "You called it" : "The book surprised you"}</Kicker>
                </div>
              )}
              {m.kind === "pin_chime" && m.pin && (
                <div className="flex items-start gap-3">
                  <Bell size={16} className="mt-1 text-glow" />
                  <div>
                    <p className="text-sm text-text-2">{m.message}</p>
                    <p className="mt-1 font-serif text-[15px] text-text italic">“{m.pin.question}”</p>
                  </div>
                </div>
              )}
              {(m.kind === "echo" || m.kind === "prediction") && (
                <div className="flex flex-col gap-3">
                  <p className="font-serif text-[16px] leading-relaxed text-text">{m.kind === "echo" ? m.prompt : m.question}</p>
                  {!feedback ? (
                    <form
                      className="flex flex-col gap-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!answer.trim()) return;
                        if (m.kind === "echo")
                          void act(async () => (await readingApi.echoAnswer(bookId, m.chapter ?? chapter, answer, position)).feedback);
                        else
                          void act(async () => {
                            await readingApi.seal(bookId, m.question ?? "", answer, conf, position);
                            return "Sealed. It opens when the book answers it.";
                          });
                      }}
                    >
                      <input
                        value={answer}
                        onChange={(e) => setAnswer(e.target.value)}
                        placeholder={m.kind === "echo" ? "What do you remember?" : "Your guess"}
                        className="rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/50 focus:outline-none"
                      />
                      {m.kind === "prediction" && (
                        <div className="flex items-center gap-2">
                          <Kicker>How sure?</Kicker>
                          {[0.3, 0.6, 0.9].map((c) => (
                            <Chip key={c} active={conf === c} onClick={() => setConf(c)}>
                              {c === 0.3 ? "a hunch" : c === 0.6 ? "fairly" : "certain"}
                            </Chip>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <Btn type="submit" variant="primary" busy={busy} disabled={!answer.trim()}>
                          {m.kind === "echo" ? "Check" : (
                            <>
                              <Mail size={14} /> Seal it
                            </>
                          )}
                        </Btn>
                      </div>
                    </form>
                  ) : (
                    <FadeIn className="flex items-start gap-2 text-sm text-text">
                      <Sparkles size={14} className="mt-0.5 text-glow" /> {feedback}
                    </FadeIn>
                  )}
                </div>
              )}
              {err && (
                <div className="mt-3">
                  <Err>{err}</Err>
                </div>
              )}
            </Panel>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
