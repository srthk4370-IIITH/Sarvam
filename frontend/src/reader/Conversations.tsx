import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Feather, Lock, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { companionApi, errorText, type AskResponse, type ChatTurn, type HelpLevel } from "@/lib/api";
import type { Ponder } from "@/lib/api-living";
import type { VoiceQueue } from "@/lib/sound";
import { ErrorLine, Ink, Panel, bouncy, cx, softSpring, spring } from "@/ui/kit";
import { Mic } from "./Mic";
import { Cameo, shortName } from "./People";
import { PinHead } from "./Pins";

/** The newest words arrive one by one, out of a soft blur. */
function Typed({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\s+)/).map((w, i) => (
        <motion.span key={i} initial={{ opacity: 0, filter: "blur(5px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ delay: i * 0.022, duration: 0.4 }}>
          {w}
        </motion.span>
      ))}
    </>
  );
}

// ---------- Ask the book ----------

type Turn = { q: string; a?: AskResponse; error?: string };
const LEVELS: { id: HelpLevel; label: string; hint: string }[] = [
  { id: "explorer", label: "Nudge", hint: "a hint, you find it" },
  { id: "companion", label: "Help", hint: "answer, no spoilers" },
  { id: "guide", label: "Explain", hint: "full explanation" },
];

export function AskPanel({
  open,
  onClose,
  bookId,
  position,
  language,
  seed,
  onGoTo,
  onPinned,
}: {
  open: boolean;
  onClose: () => void;
  bookId: string;
  position: number;
  language: string;
  seed: { q: string; n: number } | null;
  onGoTo: (position: number) => void;
  onPinned: () => void;
}) {
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState<HelpLevel>("companion");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!seed) return;
    if (seed.q.endsWith(": ") || seed.q.endsWith(" ")) setText(seed.q);
    else void ask(seed.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, busy]);

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setText("");
    setTurns((t) => [...t, { q: question }]);
    setBusy(true);
    try {
      const a = await companionApi.ask(bookId, question, position, level, language);
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, a } : x)));
      if (a.kind === "pin") onPinned();
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: errorText(e) } : x)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      open={open}
      onClose={onClose}
      kicker="ask the book · only what you've read"
      title="What are you wondering?"
      width="min(480px, 100vw)"
      footer={
        <div className="space-y-3">
          <div className="flex gap-1 rounded-full border border-line p-1">
            {LEVELS.map((l) => (
              <button key={l.id} onClick={() => setLevel(l.id)} title={l.hint} className={cx("relative flex-1 rounded-full py-1.5 text-xs transition-colors", level === l.id ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                {level === l.id && <motion.span layoutId="ask-level" className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
                <span className="relative">{l.label}</span>
              </button>
            ))}
          </div>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(text);
            }}
          >
            <Mic language={language} onText={(t) => void ask(t)} />
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask anything about what you've read…" className="min-w-0 flex-1 rounded-full border border-line-2 bg-transparent px-4 py-2.5 text-sm text-ivory placeholder:text-ivory-3 focus:border-maroon-3/60 focus:outline-none" />
            <motion.button whileTap={{ scale: 0.9 }} disabled={!text.trim() || busy} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-maroon text-ivory disabled:opacity-30" aria-label="Ask">
              <ArrowUp size={16} />
            </motion.button>
          </form>
        </div>
      }
    >
      {!turns.length && <p className="font-serif text-lg text-ivory-3 italic">The book answers only from the pages you've turned. Ask about a person, a word, a moment.</p>}
      <div className="space-y-7">
        {turns.map((t, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="space-y-3">
            <div className="flex justify-end">
              <span className="max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.06] px-4 py-2 text-sm text-ivory">{t.q}</span>
            </div>
            {t.error && <ErrorLine onRetry={() => void ask(t.q)}>{t.error}</ErrorLine>}
            {t.a && t.a.kind === "pin" && (
              <motion.div initial={{ opacity: 0, y: -30, rotate: -8 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ ...bouncy, damping: 13 }} className="flex items-start gap-3 rounded-xl bg-[#f4ece2] p-4 text-[#2b1d1c]">
                <PinHead size={14} />
                <div>
                  <div className="font-serif text-[16px] italic">{t.a.text}</div>
                  <div className="mt-1 text-[10px] font-semibold tracking-[0.14em] text-[#8e1f2f] uppercase">pinned to your desk · the book will answer later</div>
                </div>
              </motion.div>
            )}
            {t.a && t.a.kind !== "pin" && (
              <div>
                <p className="font-serif text-[18px] leading-relaxed text-ivory">{i === turns.length - 1 ? <Typed text={t.a.text} /> : t.a.text}</p>
                {t.a.sources.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {t.a.sources.slice(0, 3).map((s) => (
                      <motion.button key={s.position} whileHover={{ y: -2 }} onClick={() => onGoTo(s.position)} className="max-w-full rounded-xl border border-line px-3 py-2 text-left text-xs text-ivory-3 hover:border-line-2 hover:text-ivory-2">
                        <span className="kicker mr-1">ch {s.chapter} · p {s.page + 1}</span>
                        <span className="font-serif italic">“{s.text.slice(0, 70)}…”</span>
                      </motion.button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        ))}
        {busy && <Ink label="reading back through your pages…" />}
        <div ref={end} />
      </div>
    </Panel>
  );
}

// ---------- Talk to a character: a stage, not a sheet ----------

type Line = ChatTurn & { audios?: string[]; refused?: boolean; error?: boolean };

export function TalkStage({
  who,
  people,
  onPick,
  onClose,
  bookId,
  position,
  language,
  voice,
  speaking,
}: {
  who: string | null;
  people: string[];
  onPick: (n: string) => void;
  onClose: () => void;
  bookId: string;
  position: number;
  language: string;
  voice: VoiceQueue;
  speaking: boolean;
}) {
  const [chats, setChats] = useState<Record<string, Line[]>>({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const lines = who ? (chats[who] ?? []) : [];
  const open = who !== null || people.length > 0;
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines.length, busy]);

  async function send(m: string) {
    const msg = m.trim();
    if (!who || !msg || busy) return;
    const history = lines.filter((l) => !l.error).map(({ role, content }) => ({ role, content }));
    setChats((c) => ({ ...c, [who]: [...(c[who] ?? []), { role: "user", content: msg }] }));
    setText("");
    setBusy(true);
    try {
      const r = await companionApi.talk(bookId, who, msg, position, history, language);
      setChats((c) => ({ ...c, [who]: [...(c[who] ?? []), { role: "assistant", content: r.reply, audios: r.audios, refused: r.refused_spoiler }] }));
      if (r.audios?.length) voice.play(r.audios);
    } catch (e) {
      setChats((c) => ({ ...c, [who]: [...(c[who] ?? []), { role: "assistant", content: errorText(e), error: true }] }));
    } finally {
      setBusy(false);
    }
  }

  const short = who ? shortName(who).split(" ").pop() : "";
  const openers = who ? [`How are you feeling, ${short}?`, "What did you make of what just happened?", "Who here do you trust least?", "What do you want most?"] : [];

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex flex-col items-center bg-[rgba(10,3,4,0.82)] backdrop-blur-lg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button onClick={onClose} className="absolute top-5 right-6 rounded-full p-2 text-ivory-3 hover:bg-white/5 hover:text-ivory" aria-label="Back to the page">
            <X size={18} />
          </button>
          {!who ? (
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={softSpring} className="m-auto max-w-2xl px-6 text-center">
              <div className="kicker">talk to someone you've met</div>
              <h2 className="mt-2 font-serif text-4xl text-ivory">Who would you like to speak with?</h2>
              <div className="mt-10 flex flex-wrap justify-center gap-6">
                {people.map((p, i) => (
                  <motion.button key={p} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: i * 0.04 }} whileHover={{ y: -4 }} onClick={() => onPick(p)} className="flex w-24 flex-col items-center gap-2">
                    <Cameo name={p} size={64} />
                    <span className="font-serif text-sm text-ivory-2">{p}</span>
                  </motion.button>
                ))}
              </div>
            </motion.div>
          ) : (
            <div className="flex h-full w-full max-w-2xl flex-col px-6">
              <motion.div layoutId={`cameo-${who}`} className="mt-12 flex flex-col items-center">
                <motion.div animate={speaking || busy ? { scale: [1, 1.05, 1] } : { scale: 1 }} transition={{ duration: 1.6, repeat: speaking || busy ? Infinity : 0 }}>
                  <Cameo name={who} size={96} live={speaking} />
                </motion.div>
                <div className="mt-4 font-serif text-3xl text-ivory">{who}</div>
                <div className="kicker mt-1">{speaking ? "speaking" : busy ? "thinking" : "knows only what you've read"}</div>
              </motion.div>
              <div className="scroll-thin mt-8 flex-1 space-y-6 overflow-y-auto pb-6">
                {!lines.length && (
                  <div className="flex flex-wrap justify-center gap-2">
                    {openers.map((o, i) => (
                      <motion.button key={o} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.2 + i * 0.06 }} onClick={() => void send(o)} className="rounded-full border border-line-2 px-4 py-2 text-sm text-ivory-2 hover:border-maroon-3/60 hover:text-ivory">
                        {o}
                      </motion.button>
                    ))}
                  </div>
                )}
                {lines.map((l, i) => (
                  <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className={cx("flex", l.role === "user" ? "justify-end" : "justify-start")}>
                    {l.role === "user" ? (
                      <span className="max-w-[80%] rounded-2xl rounded-br-md bg-white/[0.07] px-4 py-2 text-[15px] text-ivory">{l.content}</span>
                    ) : l.error ? (
                      <ErrorLine>{l.content}</ErrorLine>
                    ) : (
                      <div className="max-w-[90%]">
                        <p className="font-serif text-[21px] leading-relaxed text-ivory">{i === lines.length - 1 ? <Typed text={l.content} /> : l.content}</p>
                        <div className="mt-1.5 flex items-center gap-3">
                          {l.refused && <span className="kicker text-maroon-3">keeping a secret</span>}
                          {!!l.audios?.length && (
                            <button onClick={() => voice.play(l.audios!)} className="inline-flex items-center gap-1 text-xs text-ivory-3 hover:text-ivory" aria-label="Hear it again">
                              <Volume2 size={12} /> hear it
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </motion.div>
                ))}
                {busy && <Ink label={`${short} is thinking…`} />}
                <div ref={end} />
              </div>
              <form
                className="mb-8 flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(text);
                }}
              >
                <Mic language={language} onText={(t) => void send(t)} size={44} />
                <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={`Say something to ${short}…`} className="min-w-0 flex-1 rounded-full border border-line-2 bg-room-2/80 px-5 py-3 text-[15px] text-ivory placeholder:text-ivory-3 focus:border-maroon-3/60 focus:outline-none" />
                <motion.button whileTap={{ scale: 0.9 }} disabled={!text.trim() || busy} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-maroon text-ivory disabled:opacity-30" aria-label="Send">
                  <ArrowUp size={17} />
                </motion.button>
              </form>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------- a pondering stop ----------

export function PonderCard({ ponder, language, onAnswer, onSeal, onSkip }: { ponder: Ponder; language: string; onAnswer: (t: string) => void; onSeal: (t: string) => void; onSkip: () => void }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState<null | "kept" | "sealed">(null);
  return (
    <motion.div
      initial={{ opacity: 0, x: 40, rotate: 2, filter: "blur(10px)" }}
      animate={{ opacity: 1, x: 0, rotate: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, x: 30, filter: "blur(8px)" }}
      transition={softSpring}
      className="fixed right-6 bottom-28 z-40 w-[min(380px,calc(100vw-2rem))] xl:right-[max(1.5rem,calc((100vw-44rem)/2-25rem))] xl:bottom-auto xl:top-1/3"
    >
      <div className="relative overflow-hidden rounded-2xl border border-line-2 bg-room-2/95 p-5 shadow-[0_40px_90px_-30px_rgba(0,0,0,1)] backdrop-blur-xl">
        <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-maroon/40 blur-3xl" />
        <div className="relative">
          <div className="mb-2 flex items-center justify-between">
            <span className="kicker inline-flex items-center gap-1.5 text-maroon-3">
              <Feather size={11} /> a moment to wonder
            </span>
            <button onClick={onSkip} className="text-xs text-ivory-3 hover:text-ivory">
              keep reading
            </button>
          </div>
          <p className="font-serif text-[22px] leading-snug text-ivory italic">{ponder.question}</p>
          {done ? (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 font-serif text-maroon-3 italic">
              {done === "sealed" ? "Sealed. It's on your desk." : "Kept. It will come back to you."}
            </motion.p>
          ) : (
            <>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="your thought, in a line…" className="mt-4 w-full resize-none rounded-xl border border-line-2 bg-transparent px-3.5 py-2.5 font-serif text-[16px] text-ivory placeholder:text-ivory-3 focus:border-maroon-3/60 focus:outline-none" />
              <div className="mt-2 flex items-center gap-2">
                <Mic language={language} onText={(t) => setText((v) => (v ? `${v} ${t}` : t))} size={36} />
                <span className="flex-1" />
                <button disabled={!text.trim()} onClick={() => { onSeal(text.trim()); setDone("sealed"); }} className="inline-flex items-center gap-1 rounded-full border border-line-2 px-3 py-1.5 text-xs text-ivory-2 hover:text-ivory disabled:opacity-30">
                  <Lock size={11} /> seal as a guess
                </button>
                <button disabled={!text.trim()} onClick={() => { onAnswer(text.trim()); setDone("kept"); }} className="rounded-full bg-maroon px-4 py-1.5 text-xs text-ivory disabled:opacity-30">
                  keep it
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}
