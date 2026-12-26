"use client";

/**
 * Voice and language blocks (PRD 7.2, 7.9): narrator audition (2.2), sentence-synced narration (2.5),
 * code-switch dial (2.8), ask by voice in any language (2.13), book journal with Sarvam Dictate (2.19)
 * and voice commands (D1).
 */
import { motion } from "motion/react";
import { Check, Feather, Pause, Play, Rewind, Send } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  readingApi,
  type AskInResponse,
  type Audition,
  type CodeSwitchPage,
  type CommandResult,
  type JournalEntry,
  type JournalSummary,
  type Narration,
} from "@/lib/api-reading";
import { Btn, Chip, Err, FadeIn, HoldMic, Kicker, LANG_LABEL, Panel, Stat, Working, cn, errorText, useCall, usePlayer } from "./kit";

// ---------- 2.2 Narrator audition ----------

/**
 * Three voices read the book's first line; the reader picks one (stored per book and language).
 * Mount on the Opening card for single-voice books (memoir, non-fiction) and in the listen settings.
 */
export function NarratorAudition({
  bookId,
  language = "en-IN",
  onChosen,
}: {
  bookId: string;
  language?: string;
  onChosen?: (voice: string) => void;
}) {
  const call = useCall<Audition>();
  const { run } = call;
  const player = usePlayer();
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    void run(() => readingApi.audition(bookId, language)).then((a) => a && setChosen(a.chosen));
  }, [bookId, language, run]);

  async function choose(voice: string) {
    try {
      await readingApi.chooseNarrator(bookId, language, voice);
      setChosen(voice);
      onChosen?.(voice);
    } catch (e) {
      call.setError(errorText(e));
    }
  }

  return (
    <Panel kicker="Narrator audition" title="Who should read to you?">
      {call.busy && <Working label="Three narrators are warming up…" />}
      {call.error && <Err>{call.error}</Err>}
      {call.data && (
        <div className="flex flex-col gap-3">
          <p className="font-serif text-sm text-text-2 italic">“{call.data.text}”</p>
          <ul className="flex flex-col gap-2">
            {call.data.voices.map((v) => {
              const on = player.playing && playingVoice === v.voice;
              return (
                <li key={v.voice} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5", chosen === v.voice ? "border-glow/60" : "border-white/10")}>
                  <button
                    aria-label={on ? `Stop ${v.label}` : `Play ${v.label}`}
                    onClick={() => {
                      if (on) return player.stop();
                      setPlayingVoice(v.voice);
                      player.play([v.audio]);
                    }}
                    className="grid h-8 w-8 place-items-center rounded-full border border-white/15 text-text-2 hover:text-text"
                  >
                    {on ? <Pause size={13} /> : <Play size={13} />}
                  </button>
                  <span className="flex-1 text-sm text-text">{v.label}</span>
                  <Btn variant={chosen === v.voice ? "primary" : "quiet"} onClick={() => void choose(v.voice)}>
                    {chosen === v.voice ? (
                      <>
                        <Check size={13} /> Yours
                      </>
                    ) : (
                      "Choose"
                    )}
                  </Btn>
                </li>
              );
            })}
          </ul>
          {call.data.note && <p className="text-xs text-text-3">{call.data.note}</p>}
        </div>
      )}
    </Panel>
  );
}

// ---------- 2.5 Sentence-synced narration ----------

/**
 * Plays a page with the chosen narrator and highlights the sentence being spoken; tap any sentence
 * to jump there; 10 s rewind; speed. Mount as the reader page body while "listen" is on (it renders
 * the page's text itself), or headless (`showText={false}`) to drive a highlight via onSentence.
 */
export function SyncedNarration({
  bookId,
  chapter,
  page,
  language = "en-IN",
  autoPlay = false,
  showText = true,
  onSentence,
  onJump,
  onEnded,
}: {
  bookId: string;
  chapter: number;
  page: number;
  language?: string;
  autoPlay?: boolean;
  showText?: boolean;
  onSentence?: (position: number) => void;
  onJump?: (position: number) => void;
  onEnded?: () => void;
}) {
  const call = useCall<Narration>();
  const { run } = call;
  const player = usePlayer();
  const [rate, setRate] = useState(1);
  const ended = useRef(onEnded);
  useEffect(() => {
    ended.current = onEnded;
  });

  useEffect(() => {
    player.stop();
    void run(() => readingApi.narrate(bookId, chapter, page, language)).then((n) => {
      if (n && autoPlay && n.clips.length) player.play(n.clips.map((c) => c.audio), () => ended.current?.());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, chapter, page, language]);

  const n = call.data;
  const current = useMemo(() => {
    if (!n || player.clip < 0) return null;
    const c = n.clips[player.clip];
    return c?.sentences.find((s) => player.time >= s.start_s && player.time < s.end_s) ?? c?.sentences.at(-1) ?? null;
  }, [n, player.clip, player.time]);

  const cb = useRef(onSentence);
  useEffect(() => {
    cb.current = onSentence;
  });
  useEffect(() => {
    if (current) cb.current?.(current.position);
  }, [current]);

  function jumpTo(ci: number, at: number) {
    if (!n) return;
    player.playFrom(n.clips.map((c) => c.audio), ci, at, () => ended.current?.());
  }

  function rewind10() {
    if (!n || player.clip < 0) return;
    let ci = player.clip;
    let at = player.time - 10;
    while (at < 0 && ci > 0) {
      ci -= 1;
      at += n.clips[ci].seconds ?? 0;
    }
    jumpTo(ci, Math.max(0, at));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <button
          aria-label={player.playing ? "Pause" : "Play"}
          disabled={!n?.clips.length}
          onClick={() => (player.playing ? player.stop() : current ? jumpTo(player.clip, current.start_s) : jumpTo(0, 0))}
          className="grid h-10 w-10 place-items-center rounded-full bg-glow text-ink disabled:opacity-40"
        >
          {player.playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button aria-label="Back 10 seconds" onClick={rewind10} className="grid h-9 w-9 place-items-center rounded-full border border-white/10 text-text-2 hover:text-text">
          <Rewind size={14} />
        </button>
        {[0.8, 1, 1.25, 1.5].map((r) => (
          <Chip
            key={r}
            active={rate === r}
            onClick={() => {
              setRate(r);
              player.setRate(r);
            }}
          >
            {r}×
          </Chip>
        ))}
        {call.busy && <Working label="Voicing the page…" />}
        {n && <span className="ml-auto font-mono text-[10px] text-text-3">{n.clips.some((c) => c.approximate) ? "approx. sync" : n.voice}</span>}
      </div>
      {call.error && <Err>{call.error}</Err>}
      {showText && n && (
        <div className="max-w-[66ch] font-serif text-[18px] leading-[1.7] text-text-2">
          {n.clips.map((c, ci) =>
            c.sentences.map((s, si) => {
              const on = current === s;
              return (
                <span
                  key={`${ci}-${si}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    jumpTo(ci, s.start_s);
                    onJump?.(s.position);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && jumpTo(ci, s.start_s)}
                  className={cn("cursor-pointer rounded transition-colors", on ? "bg-glow/15 text-text" : "hover:text-text")}
                >
                  {s.text}{" "}
                </span>
              );
            }),
          )}
        </div>
      )}
    </div>
  );
}

// ---------- 2.8 Code-switch dial ----------

const LEVELS = [
  { v: 0, label: "Off" },
  { v: 20, label: "Dialogue" },
  { v: 60, label: "Most" },
  { v: 100, label: "All" },
] as const;

/**
 * Ease into the weaker language: 20 = only what characters say, 60 = three paragraphs in five,
 * 100 = everything. Translated parts are marked; tap one to see the original. Mount in the reader's
 * language menu (renders the page itself while on).
 */
export function CodeSwitchDial({
  bookId,
  chapter,
  page,
  language,
  onLevel,
}: {
  bookId: string;
  chapter: number;
  page: number;
  language: string;
  onLevel?: (level: number) => void;
}) {
  const [level, setLevel] = useState<0 | 20 | 60 | 100>(0);
  const [peek, setPeek] = useState<string | null>(null);
  const call = useCall<CodeSwitchPage>();
  const { run, setData } = call;

  useEffect(() => {
    if (!level) {
      setData(null);
      return;
    }
    void run(() => readingApi.codeswitch(bookId, chapter, page, level, language));
  }, [bookId, chapter, page, level, language, run, setData]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Kicker>{LANG_LABEL[language] ?? language} mix</Kicker>
        <div className="relative flex rounded-full border border-white/10 p-0.5" role="radiogroup" aria-label="Code-switch level">
          {LEVELS.map((l) => (
            <button
              key={l.v}
              role="radio"
              aria-checked={level === l.v}
              onClick={() => {
                setLevel(l.v);
                onLevel?.(l.v);
              }}
              className={cn("relative z-10 rounded-full px-3 py-1 font-mono text-[11px] transition", level === l.v ? "text-ink" : "text-text-2 hover:text-text")}
            >
              {level === l.v && <motion.span layoutId="cs-dial" className="absolute inset-0 -z-10 rounded-full bg-glow" />}
              {l.label}
            </button>
          ))}
        </div>
        {call.data && <Stat value={`${Math.round(call.data.translated_share * 100)}%`} label="translated" />}
      </div>
      {call.busy && <Working label="Weaving the languages…" />}
      {call.error && <Err>{call.error}</Err>}
      {call.data && level > 0 && (
        <div className="max-w-[66ch] font-serif text-[18px] leading-[1.7] text-text">
          {call.data.passages.map((p) => (
            <p key={p.start} className="mb-4">
              {p.segments.map((s, i) =>
                s.translated ? (
                  <span
                    key={i}
                    role="button"
                    tabIndex={0}
                    title="Tap for the original"
                    onClick={() => setPeek(peek === `${p.start}-${i}` ? null : `${p.start}-${i}`)}
                    className="cursor-pointer border-b border-dotted border-glow/50"
                  >
                    {peek === `${p.start}-${i}` ? s.original : s.text}
                  </span>
                ) : (
                  <span key={i}>{s.text}</span>
                ),
              )}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- 2.13 Ask by voice, in any language ----------

/**
 * Hold and ask in any language (Hinglish, Tamil, …): Saaras detects it and the answer comes back
 * in that language, as text and voice, with the source passage. Mount in the Ask sheet next to the
 * text box, or as the reader's hold-to-talk button.
 */
export function VoiceAsk({
  bookId,
  position,
  helpLevel = "companion",
  replyLanguage = "",
  onJump,
  onPin,
}: {
  bookId: string;
  position: number;
  helpLevel?: string;
  replyLanguage?: string;
  onJump?: (position: number) => void;
  onPin?: (question: string) => void;
}) {
  const call = useCall<AskInResponse>();
  const player = usePlayer();
  async function send(blob: Blob) {
    player.stop();
    const r = await call.run(() => readingApi.voiceAsk(bookId, blob, position, helpLevel, replyLanguage));
    if (r?.audios?.length) player.play(r.audios);
  }
  const r = call.data;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <HoldMic onAudio={(b) => void send(b)} disabled={call.busy} label="Hold and ask in any language" />
        {call.busy ? <Working label="Listening, then reading back through your pages…" /> : <span className="text-sm text-text-3">Hold and ask, in any language</span>}
      </div>
      {call.error && <Err>{call.error}</Err>}
      {r && !call.busy && (
        <FadeIn className="flex flex-col gap-2">
          {r.heard && (
            <p className="font-mono text-[11px] text-text-3">
              heard ({LANG_LABEL[r.heard.language ?? ""] ?? r.heard.language ?? "?"}): “{r.heard.text}”
            </p>
          )}
          <p className="font-serif text-[16px] leading-relaxed whitespace-pre-line text-text">{r.text}</p>
          {r.sources.slice(0, 2).map((s) => (
            <button key={s.position} onClick={() => onJump?.(s.position)} className="rounded-lg border-l border-glow/50 pl-3 text-left font-serif text-sm text-text-2 italic hover:text-text">
              “{s.text.slice(0, 180)}…”
            </button>
          ))}
          {r.kind === "pin" && onPin && (
            <Btn variant="ghost" onClick={() => onPin(r.heard?.text ?? "")}>
              Keep it as my question
            </Btn>
          )}
        </FadeIn>
      )}
    </div>
  );
}

// ---------- 2.19 Book journal ----------

/**
 * Voice notes (Sarvam Dictate, names spelled from the Brain) or typed notes, kept per chapter; a
 * personal summary in your own words. Mount in the wrap-up ("add a note") and as a tab in the book menu.
 */
export function BookJournal({ bookId, position, language }: { bookId: string; position: number; language?: string }) {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [summary, setSummary] = useState<JournalSummary | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "note" | "summary">("");
  const [err, setErr] = useState("");
  const player = usePlayer();

  useEffect(() => {
    readingApi
      .journal(bookId)
      .then((j) => {
        setEntries(j.entries);
        setSummary(j.summary);
      })
      .catch((e) => setErr(errorText(e)));
  }, [bookId]);

  async function add(input: { audio?: Blob; text?: string }) {
    setBusy("note");
    setErr("");
    try {
      const e = await readingApi.journalAdd(bookId, position, input);
      setEntries((prev) => [...prev, e]);
      setText("");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy("");
    }
  }

  async function summarise() {
    setBusy("summary");
    setErr("");
    try {
      setSummary(await readingApi.journalSummary(bookId, language));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <Panel kicker="Your journal" title="In your own words">
      <div className="flex items-center gap-2">
        <HoldMic onAudio={(b) => void add({ audio: b })} disabled={!!busy} label="Hold to record a note" />
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) void add({ text });
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Or type a thought…"
            className="flex-1 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-text placeholder:text-text-3 focus:border-glow/50 focus:outline-none"
          />
          <Btn type="submit" variant="ghost" disabled={!text.trim()} busy={busy === "note"} ariaLabel="Save note">
            <Send size={14} />
          </Btn>
        </form>
      </div>
      {busy === "note" && (
        <div className="mt-2">
          <Working label="Writing down what you said…" />
        </div>
      )}
      {err && (
        <div className="mt-3">
          <Err>{err}</Err>
        </div>
      )}
      <ol className="mt-5 flex flex-col gap-3">
        {entries.map((e) => (
          <li key={e.id} className="border-l border-white/10 pl-3">
            <div className="flex items-center gap-2">
              <Kicker>{e.chapter_title}</Kicker>
              {e.has_audio && (
                <button onClick={() => player.play([readingApi.journalAudioUrl(bookId, e.id)])} aria-label="Play your note" className="text-text-3 hover:text-glow">
                  <Play size={11} />
                </button>
              )}
            </div>
            <p className="mt-1 text-sm text-text">{e.text}</p>
          </li>
        ))}
      </ol>
      {entries.length > 0 && (
        <div className="mt-5 border-t border-white/[0.07] pt-4">
          {summary && <p className="mb-3 font-serif text-[15px] leading-relaxed whitespace-pre-line text-text">{summary.text}</p>}
          <Btn variant="ghost" busy={busy === "summary"} onClick={() => void summarise()}>
            <Feather size={14} /> {summary ? "Rewrite my summary" : "Make my summary"}
          </Btn>
        </div>
      )}
    </Panel>
  );
}

// ---------- D1 Voice commands ----------

/**
 * Hold and say "who is this", "go back", "next page", "translate to Tamil", "go back to when…".
 * The server returns one intent; the host performs it through the handlers. "Who is this" and
 * rewind are resolved server-side (spoiler-safe). Mount in the reader's control bar.
 */
export function VoiceCommandButton({
  bookId,
  position,
  chapter,
  page,
  onCommand,
}: {
  bookId: string;
  position: number;
  chapter?: number;
  page?: number;
  onCommand: (c: CommandResult) => void;
}) {
  const call = useCall<CommandResult>();
  const [shown, setShown] = useState(false);
  async function send(b: Blob) {
    const r = await call.run(() => readingApi.voiceCommand(bookId, b, position, chapter, page));
    if (r) {
      setShown(true);
      onCommand(r);
      setTimeout(() => setShown(false), 6000);
    }
  }
  const r = call.data;
  return (
    <div className="relative inline-flex">
      <HoldMic onAudio={(b) => void send(b)} disabled={call.busy} label="Hold for a voice command" />
      {(call.busy || call.error || (shown && r)) && (
        <div className="absolute bottom-full left-1/2 mb-3 w-64 -translate-x-1/2 rounded-xl border border-white/10 bg-black/80 p-3 text-sm backdrop-blur-xl">
          {call.busy && <Working label="Listening…" />}
          {call.error && <span className="text-[#f1c9c2]">{call.error}</span>}
          {shown && r && !call.busy && (
            <>
              <Kicker>“{r.heard}”</Kicker>
              {r.result?.people?.length ? (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {r.result.people.map((p) => (
                    <li key={p.name}>
                      <span className="text-people">{p.name}</span> <span className="text-text-2">{p.about}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                r.say && <p className="mt-1 text-text-2">{r.say}</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
