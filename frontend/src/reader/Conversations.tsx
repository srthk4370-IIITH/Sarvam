import type { AskSources } from "@/lib/api";
import { buzz, claimEnvelope, currentChapter, readMomentPrefs, writeMomentPrefs } from "@/moments/store";
import { crack } from "@/lib/sound";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ArrowUp, Feather, Lock, Phone, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, companionApi, errorText, type AskResponse, type ChatTurn, type HelpLevel } from "@/lib/api";
import { VoiceQueue as Voices } from "@/lib/sound";
import { local } from "@/lib/local";
import type { Ponder } from "@/lib/api-living";
import type { VoiceQueue } from "@/lib/sound";
import { ErrorLine, Ink, Panel, bouncy, cx, softSpring, spring } from "@/ui/kit";
import { Mic } from "./Mic";
import { Cameo, initial, shortName } from "./People";
import { GuessFirstFork } from "@/features/reading";
import { Adapted } from "@/ui/Adapted";
import { PinHead } from "./Pins";
import { Remembers } from "./Call";
import { maybeAsk } from "@/memory/ask";

/** The newest words arrive one by one, out of a soft blur. */
/** A checked answer, shown in quick pieces: all of it within about half a second. At once if motion is reduced. */
function Typed({ text }: { text: string }) {
  if (useReducedMotionConfig()) return <>{text}</>;
  const pieces = text.match(/(?:\S+\s*){1,4}/g) ?? [text];
  const step = Math.min(0.05, 0.45 / pieces.length);
  return (
    <>
      {pieces.map((w, i) => (
        <motion.span key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * step, duration: 0.15 }}>
          {w}
        </motion.span>
      ))}
    </>
  );
}

// ---------- Ask the book ----------

type Turn = { q: string; a?: AskResponse; error?: string; looking?: AskSources };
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
  // D3: on a why-question, offer "let me guess first" before the answer
  const [fork, setFork] = useState<string | null>(null);
  const [hinted, setHinted] = useState<string | null>(null); // the why-hint leaves once they act
  const end = useRef<HTMLDivElement>(null);
  // IM4: the answer is a note in the margin, in the narrator's voice
  const narrator = useRef<Voices | null>(null);
  const [voiceOn, setVoiceOn] = useState(() => local.get<boolean>("askVoice", true));
  const [gutter, setGutter] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    if (!open) {
      narrator.current?.stop();
      return;
    }
    const art = document.querySelector("article")?.getBoundingClientRect();
    const room = art ? innerWidth - art.right - 80 : 0;
    setGutter(art && room >= 340 ? { left: art.right + 24, width: Math.min(420, room) } : null);
  }, [open]);
  const speak = (text: string, lang = language) => {
    if (!voiceOn || !text) return;
    narrator.current ??= new Voices();
    api.readAloud(text, lang, lang, 1).then((r) => narrator.current?.play(r.audios)).catch(() => {});
  };

  useEffect(() => {
    if (!seed) return;
    if (seed.q.endsWith(": ") || seed.q.endsWith(" ")) setText(seed.q);
    else void ask(seed.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, busy]);

  async function ask(q: string, skipFork = false) {
    const question = q.trim();
    if (!question || busy) return;
    if (!skipFork && /^\s*why\b/i.test(question)) {
      setText("");
      setFork(question);
      return;
    }
    setText("");
    void maybeAsk("talk_language", { bookId, position });
    setTurns((t) => [...t, { q: question }]);
    setBusy(true);
    // sources first: show which read pages it's looking at, and where the wall stands, while it thinks
    const idx = turns.length;
    companionApi
      .sources(bookId, question, position)
      .then((looking) => setTurns((t) => t.map((x, i) => (i === idx && !x.a ? { ...x, looking } : x))))
      .catch(() => {});
    try {
      const a = await companionApi.ask(bookId, question, position, level, language);
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, a } : x)));
      if (a.kind === "pin") onPinned();
      else speak(a.text, a.language ?? language);
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: errorText(e) } : x)));
    } finally {
      setBusy(false);
    }
  }

  const footer = (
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
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Enter on an empty field while "guess first?" waits: just tell me
                if (e.key === "Enter" && !text.trim() && fork) {
                  e.preventDefault();
                  const f = fork;
                  setFork(null);
                  void ask(f, true);
                }
              }} placeholder="Ask anything about what you've read…" className="min-w-0 flex-1 rounded-full border border-line-2 bg-transparent px-4 py-2.5 text-sm text-ivory placeholder:text-ivory-3 focus:border-maroon-3/60 focus:outline-none" />
            <motion.button whileTap={{ scale: 0.9 }} disabled={!text.trim() || busy} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-maroon text-ivory disabled:opacity-30" aria-label="Ask">
              <ArrowUp size={16} />
            </motion.button>
          </form>
        </div>
  );
  const body = (
    <>
      {!turns.length && <p className="font-serif text-lg text-ivory-3 italic">The book answers only from the pages you've turned. Ask about a person, a word, a moment.</p>}
      <div className="space-y-7">
        {turns.map((t, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="space-y-3">
            <div className="flex justify-end">
              <span className="max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.06] px-4 py-2 text-sm text-ivory">{t.q}</span>
            </div>
            {t.error && <ErrorLine onRetry={() => void ask(t.q)}>{t.error}</ErrorLine>}
            {!t.a && !t.error && t.looking && <Looking looking={t.looking} />}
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
        {fork && (
          <div className="flex justify-end">
            <span className="max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.06] px-4 py-2 text-sm text-ivory">{fork}</span>
          </div>
        )}
        {fork && hinted !== fork && (
          <p className="readout text-[9px] text-maroon-3">A WHY QUESTION · GUESS FIRST, OR PRESS ENTER TO JUST BE TOLD</p>
        )}
        {fork && (
          <div key={fork} onClickCapture={() => setHinted(fork)}>
          <GuessFirstFork
            key={fork}
            bookId={bookId}
            position={position}
            question={fork}
            language={language}
            onJustTell={() => {
              const q = fork;
              setFork(null);
              void ask(q, true);
            }}
            onDone={() => setFork(null)}
          />
          </div>
        )}
        {busy && !turns[turns.length - 1]?.looking && <Ink label="reading pages…" />}
        <div ref={end} />
      </div>
    </>
  );

  if (!gutter)
    return (
      <Panel open={open} onClose={onClose} kicker="ask the book · only what you've read" title="What are you wondering?" width="min(480px, 100vw)" footer={footer}>
        {body}
      </Panel>
    );
  // wide screens: marginalia beside the page; the page, light and sound stay
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, x: 30, filter: "blur(10px)" }}
          animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, x: 20, filter: "blur(8px)" }}
          transition={softSpring}
          className="fixed top-16 bottom-24 z-50 flex flex-col"
          style={{ left: gutter.left, width: gutter.width }}
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="readout text-maroon-3">IN THE MARGIN · ONLY WHAT YOU'VE READ</span>
            <span className="flex items-center gap-2">
              <button
                onClick={() => {
                  local.set("askVoice", !voiceOn);
                  setVoiceOn(!voiceOn);
                  if (voiceOn) narrator.current?.stop();
                }}
                className={cx("rounded-full p-1.5", voiceOn ? "text-maroon-3" : "text-ivory-3")}
                aria-label={voiceOn ? "Narrator voice on" : "Narrator voice off"}
                title="The narrator reads answers aloud"
              >
                <Volume2 size={14} />
              </button>
              <button onClick={onClose} aria-label="Close" className="text-ivory-3 hover:text-ivory">
                <X size={15} />
              </button>
            </span>
          </div>
          <div className="scroll-thin relative min-h-0 flex-1 overflow-y-auto border-l border-maroon-3/40 pr-2 pl-5 [&_p.font-serif]:italic [&_p.font-serif]:text-ivory">{body}</div>
          <div className="mt-3 pl-5">{footer}</div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

// ---------- Talk to a character: a stage, not a sheet ----------

type Line = ChatTurn & { audios?: string[]; refused?: boolean; error?: boolean };
export type StagePerson = { name: string; about?: string; first_chapter?: number; bonds?: { name: string; label: string }[] };

/** A portrait that breathes, and ripples outward while the person speaks. */
export function Portrait({ name, speaking, thinking }: { name: string; speaking: boolean; thinking: boolean }) {
  return (
    <div className="relative grid h-56 w-56 place-items-center">
      {[0, 1, 2].map((k) => (
        <motion.span
          key={k}
          className="absolute inset-0 rounded-full border border-maroon-3/50"
          animate={speaking ? { scale: [1, 1.45], opacity: [0.6, 0] } : { scale: 1, opacity: 0 }}
          transition={{ duration: 2.2, repeat: speaking ? Infinity : 0, delay: k * 0.7, ease: "easeOut" }}
        />
      ))}
      <motion.div
        animate={thinking ? { rotate: 360 } : { rotate: 0 }}
        transition={thinking ? { duration: 6, repeat: Infinity, ease: "linear" } : { duration: 0.6 }}
        className="absolute inset-0 rounded-full"
        style={{ background: "conic-gradient(from 0deg, transparent 0 70%, rgba(var(--glow),0.9) 85%, transparent 100%)", WebkitMask: "radial-gradient(closest-side, transparent 96%, #000 97%)", mask: "radial-gradient(closest-side, transparent 96%, #000 97%)", opacity: thinking ? 1 : 0.25 }}
      />
      <motion.div
        animate={{ scale: speaking ? [1, 1.03, 1] : [1, 1.012, 1] }}
        transition={{ duration: speaking ? 0.9 : 5, repeat: Infinity, ease: "easeInOut" }}
        className="relative grid h-48 w-48 place-items-center overflow-hidden rounded-full"
        style={{ background: "radial-gradient(circle at 35% 28%, var(--room-3), var(--room-2) 62%, var(--room))", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 40px 90px -30px rgba(var(--glow-deep),0.8)" }}
      >
        <span className="font-serif text-7xl text-ivory/90">{initial(name)}</span>
        <span className="absolute inset-x-8 top-3 h-12 rounded-full bg-white/[0.06] blur-xl" />
      </motion.div>
      {/* a live voice line under the portrait */}
      <div className="absolute -bottom-7 flex h-5 items-end gap-[3px]">
        {Array.from({ length: 21 }, (_, k) => (
          <motion.span
            key={k}
            className="w-[2px] rounded-full bg-maroon-3"
            animate={speaking ? { height: [3, 4 + ((k * 7) % 15), 3] } : { height: 2, opacity: 0.35 }}
            transition={{ duration: 0.5 + (k % 5) * 0.08, repeat: speaking ? Infinity : 0, ease: "easeInOut" }}
          />
        ))}
      </div>
    </div>
  );
}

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
  curiosities = [],
  favourites = [],
  onCall,
}: {
  who: string | null;
  people: StagePerson[];
  onPick: (n: string) => void;
  onClose: () => void;
  bookId: string;
  position: number;
  language: string;
  voice: VoiceQueue;
  speaking: boolean;
  curiosities?: string[];
  favourites?: string[];
  onCall?: (who: string) => void;
}) {
  const [chats, setChats] = useState<Record<string, Line[]>>({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const lines = who ? (chats[who] ?? []) : [];
  const open = who !== null || people.length > 0;
  const person = people.find((p) => p.name === who) ?? (who ? { name: who } : null);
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

  const short = who ? shortName(who) : "";
  // openers come from what *you* have been wondering, then a few that suit anyone
  const key = (short ?? "").toLowerCase();
  // a question *about* them becomes a question *to* them
  const yours = curiosities
    .filter((q) => key && q.toLowerCase().includes(key))
    .map((q) => (/^\s*(who|what) (is|was)\b/i.test(q) ? "Tell me about yourself. Who are you, really?" : q))
    .slice(0, 2);
  const others = curiosities.filter((q) => !yours.includes(q)).slice(0, 1).map((q) => `What do you make of this: ${q}`);
  const openers = who ? [...yours, ...others, `How are you feeling, ${short}?`, "Who here do you trust least?", "What do you want most?"].slice(0, 5) : [];
  const ordered = [...people].sort((a, b) => Number(favourites.includes(b.name)) - Number(favourites.includes(a.name)));

  // IM2: the character steps into the margin; the page, light and sound stay. The full stage only when asked.
  const [stage, setStage] = useState(false);
  const [gutter, setGutter] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    if (!who) {
      setStage(false);
      return;
    }
    const art = document.querySelector("article")?.getBoundingClientRect();
    const room = art ? innerWidth - art.right - 80 : 0;
    setGutter(art && room >= 340 ? { left: art.right + 24, width: Math.min(440, room) } : null);
  }, [who]);
  if (who && gutter && !stage)
    return (
      <AnimatePresence>
        <motion.aside
          key={who}
          initial={{ opacity: 0, x: 40, filter: "blur(10px)" }}
          animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, x: 20 }}
          transition={softSpring}
          className="fixed top-16 bottom-8 z-50 flex flex-col"
          style={{ left: gutter.left, width: gutter.width }}
        >
          <div className="flex items-center gap-3 border-b border-line pb-3">
            <Cameo name={who} size={46} live={speaking} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-serif text-2xl text-ivory">{who}</div>
              <div className="readout text-[9px]">{speaking ? <span className="text-maroon-3">◉ SPEAKING</span> : busy ? "THINKING…" : "STEPPED INTO YOUR MARGIN · KNOWS ONLY WHAT YOU'VE READ"}</div>
            </div>
            {onCall && (
              <button onClick={() => onCall(who)} className="grid h-7 w-7 place-items-center rounded-full bg-maroon text-ivory hover:bg-maroon-2" title={`Call ${short}`} aria-label={`Call ${who}`}>
                <Phone size={12} />
              </button>
            )}
            <button onClick={() => setStage(true)} className="readout rounded-full border border-line-2 px-2.5 py-1 text-[9px] hover:text-ivory" title="Open the full stage">
              FULL STAGE
            </button>
            <button onClick={onClose} aria-label="Close" className="text-ivory-3 hover:text-ivory">
              <X size={15} />
            </button>
          </div>
          <div className="scroll-thin min-h-0 flex-1 space-y-5 overflow-y-auto py-4 pr-2">
            <Remembers bookId={bookId} who={who} position={position} language={language} voice={voice} />
            {!lines.length && (
              <div className="flex flex-col items-start gap-2">
                <div className="readout mb-1">{yours.length ? "FROM WHAT YOU'VE BEEN WONDERING" : "START WITH"}</div>
                {openers.slice(0, 4).map((o, i) => (
                  <motion.button key={o} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: 0.15 + i * 0.06 }} onClick={() => void send(o)} className={cx("rounded-2xl border px-3.5 py-2 text-left font-serif text-[15px]", i < yours.length ? "border-maroon-3/50 bg-maroon/15 text-ivory" : "border-line-2 text-ivory-2 hover:text-ivory")}>
                    {o}
                  </motion.button>
                ))}
              </div>
            )}
            {lines.map((l, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className={cx("flex", l.role === "user" ? "justify-end" : "justify-start")}>
                {l.role === "user" ? (
                  <span className="max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.07] px-3.5 py-2 text-[14px] text-ivory">{l.content}</span>
                ) : l.error ? (
                  <ErrorLine>{l.content}</ErrorLine>
                ) : (
                  <div className="border-l border-maroon-3/60 pl-4">
                    <p className="font-serif text-[18px] leading-relaxed text-ivory italic">{i === lines.length - 1 ? <Typed text={l.content} /> : l.content}</p>
                    {l.refused && <span className="readout text-maroon-3">KEEPING A SECRET · NO SPOILERS</span>}
                  </div>
                )}
              </motion.div>
            ))}
            {busy && <Ink label="reading pages…" />}
            <div ref={end} />
          </div>
          <form
            className="flex items-center gap-2 rounded-full border border-line-2 bg-room-2/90 p-1.5 pl-2 backdrop-blur"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <Mic language={language} onText={(t) => void send(t)} size={36} />
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={`Say something to ${short}…`} className="min-w-0 flex-1 bg-transparent px-2 text-[14px] text-ivory placeholder:text-ivory-3 focus:outline-none" />
            <motion.button whileTap={{ scale: 0.9 }} disabled={!text.trim() || busy} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-maroon text-ivory disabled:opacity-30" aria-label="Send">
              <ArrowUp size={15} />
            </motion.button>
          </form>
        </motion.aside>
      </AnimatePresence>
    );

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 overflow-hidden bg-[rgba(18,26,46,0.9)] backdrop-blur-xl" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div aria-hidden className="pointer-events-none absolute -bottom-[62vh] left-1/2 h-[80vh] w-[140vw] -translate-x-1/2 rounded-[50%]" style={{ boxShadow: "0 -1px 0 rgba(255,250,248,0.4), 0 -40px 120px rgba(var(--glow-deep),0.35)" }} />
          <button onClick={onClose} className="readout absolute top-6 right-7 z-10 inline-flex items-center gap-2 hover:text-ivory" aria-label="Back to the page">
            BACK TO THE PAGE <X size={14} />
          </button>
          {!who ? (
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={softSpring} className="relative mx-auto mt-[12vh] max-w-4xl px-6 text-center">
              <div className="readout text-maroon-3">TALK TO ANYONE YOU'VE MET · THEY KNOW ONLY WHAT YOU'VE READ</div>
              <h2 className="chrome mt-3 font-serif text-5xl">Who would you like to speak with?</h2>
              <div className="mt-12 flex flex-wrap justify-center gap-4">
                {ordered.map((p, i) => (
                  <motion.button
                    key={p.name}
                    initial={{ opacity: 0, y: 24, rotateX: 30 }}
                    animate={{ opacity: 1, y: 0, rotateX: 0 }}
                    transition={{ ...spring, delay: i * 0.035 }}
                    whileHover={{ y: -6 }}
                    onClick={() => onPick(p.name)}
                    className="group w-44 rounded-xl border border-line bg-room-2/70 p-4 text-left backdrop-blur hover:border-maroon-3/50"
                  >
                    {favourites.includes(p.name) && <div className="readout text-[9px] text-maroon-3">YOUR FOCUS</div>}
                    <div className="font-serif text-lg leading-tight text-ivory">{p.name}</div>
                    {p.about && <div className="mt-1 line-clamp-2 text-xs text-ivory-3">{p.about}</div>}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          ) : (
            <div className="relative mx-auto grid h-full max-w-6xl gap-10 px-6 pt-16 pb-6 lg:grid-cols-[340px_1fr]">
              {/* the person */}
              <motion.aside key={who} initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={softSpring} className="hidden flex-col items-center lg:flex">
                <Portrait name={who} speaking={speaking} thinking={busy} />
                <h2 className="chrome mt-12 text-center font-serif text-4xl leading-tight">{who}</h2>
                <div className="readout mt-2 text-center">{speaking ? <span className="text-maroon-3">◉ SPEAKING</span> : busy ? "THINKING…" : `KNOWS UP TO WHERE YOU ARE${person?.first_chapter != null ? ` · MET CH ${person.first_chapter}` : ""}`}</div>
                {onCall && (
                  <button onClick={() => onCall(who)} className="mt-4 inline-flex items-center gap-2 rounded-full bg-maroon px-4 py-2 text-sm text-ivory hover:bg-maroon-2">
                    <Phone size={14} /> Call {short}
                  </button>
                )}
                {person?.about && <p className="mt-5 text-center font-serif text-[15px] leading-relaxed text-ivory-3">{person.about}</p>}
                <div className="mt-5 w-full"><Remembers bookId={bookId} who={who} position={position} language={language} voice={voice} /></div>
                {!!person?.bonds?.length && (
                  <div className="mt-5 w-full space-y-1.5">
                    {person.bonds.slice(0, 4).map((b) => (
                      <button key={b.name} onClick={() => onPick(b.name)} className="flex w-full items-baseline justify-between gap-3 text-left">
                        <span className="font-serif text-sm text-ivory-2 hover:text-maroon-3">{b.name}</span>
                        <span className="readout truncate text-[9.5px]">{b.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-auto flex flex-wrap justify-center gap-1.5 pt-6">
                  {ordered.filter((p) => p.name !== who).slice(0, 8).map((p) => (
                    <button key={p.name} onClick={() => onPick(p.name)} title={`Talk to ${p.name}`} className="grid h-9 w-9 place-items-center rounded-full border border-line bg-room-2 font-serif text-sm text-ivory-2 hover:border-maroon-3 hover:text-ivory">
                      {initial(p.name)}
                    </button>
                  ))}
                </div>
              </motion.aside>
              {/* the conversation */}
              <div className="flex min-h-0 flex-col">
                <div className="mb-4 flex items-center gap-3 lg:hidden">
                  <Cameo name={who} size={48} live={speaking} />
                  <div className="font-serif text-2xl text-ivory">{who}</div>
                </div>
                <div className="scroll-thin flex-1 space-y-7 overflow-y-auto pr-2 pb-6">
                  {!lines.length && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="pt-[8vh]">
                      <div className="readout mb-4">{yours.length ? "FROM WHAT YOU'VE BEEN WONDERING" : "START WITH"}</div>
                      <div className="flex flex-col items-start gap-2.5">
                        {openers.map((o, i) => (
                          <motion.button key={o} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: 0.25 + i * 0.07 }} whileHover={{ x: 6 }} onClick={() => void send(o)} className={cx("rounded-2xl border px-4 py-2.5 text-left font-serif text-[17px]", i < yours.length ? "border-maroon-3/50 bg-maroon/15 text-ivory" : "border-line-2 text-ivory-2 hover:text-ivory")}>
                            {o}
                          </motion.button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                  {lines.map((l, i) => (
                    <motion.div key={i} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring} className={cx("flex", l.role === "user" ? "justify-end" : "justify-start")}>
                      {l.role === "user" ? (
                        <span className="max-w-[75%] rounded-2xl rounded-br-md bg-white/[0.07] px-4 py-2.5 text-[15px] text-ivory">{l.content}</span>
                      ) : l.error ? (
                        <ErrorLine>{l.content}</ErrorLine>
                      ) : (
                        <div className="max-w-[92%] border-l border-maroon-3/50 pl-5">
                          <div className="readout mb-1 text-[9.5px] text-maroon-3">{who?.toUpperCase()}</div>
                          <p className="font-serif text-[23px] leading-relaxed text-ivory">{i === lines.length - 1 ? <Typed text={l.content} /> : l.content}</p>
                          <div className="mt-2 flex items-center gap-4">
                            {l.refused && <span className="readout text-maroon-3">KEEPING A SECRET · NO SPOILERS</span>}
                            {!!l.audios?.length && (
                              <button onClick={() => voice.play(l.audios!)} className="readout inline-flex items-center gap-1 hover:text-ivory" aria-label="Hear it again">
                                <Volume2 size={11} /> HEAR IT AGAIN
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  ))}
                  {busy && <Ink label="reading pages…" />}
                  <div ref={end} />
                </div>
                <form
                  className="flex items-center gap-2 rounded-full border border-line-2 bg-room-2/90 p-1.5 pl-2 backdrop-blur"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send(text);
                  }}
                >
                  <Mic language={language} onText={(t) => void send(t)} size={42} />
                  <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={`Say something to ${short}… or hold the mic`} className="min-w-0 flex-1 bg-transparent px-2 text-[15px] text-ivory placeholder:text-ivory-3 focus:outline-none" />
                  <motion.button whileTap={{ scale: 0.9 }} disabled={!text.trim() || busy} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-maroon text-ivory disabled:opacity-30" aria-label="Send">
                    <ArrowUp size={17} />
                  </motion.button>
                </form>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------- a pondering stop ----------

export function PonderCard({ ponder, language, depth = "medium", bookId, onAnswer, onSeal, onSkip }: { ponder: Ponder; language: string; depth?: "light" | "medium" | "deep"; bookId?: string; onAnswer: (t: string) => void; onSeal: (t: string) => void; onSkip: () => void }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState<null | "kept" | "sealed">(null);
  // RM1 deep: after the answer, one follow-up that sends the reader back to the text
  const [follow, setFollow] = useState(false);
  const [more, setMore] = useState("");
  // the wonder card is an envelope: closed until tapped, and it counts as this chapter's one
  const [opened, setOpened] = useState(false);
  const prefs = readMomentPrefs();
  const hidden = !prefs.questions || !!prefs.never?.includes("wonder") || (!!bookId && !claimEnvelope(bookId, currentChapter(), `wonder:${ponder.passage_start}`));
  // the moment queue stays quiet while this card is on screen
  useEffect(() => {
    if (hidden) return;
    dispatchEvent(new CustomEvent("bb:wonder", { detail: true }));
    return () => void dispatchEvent(new CustomEvent("bb:wonder", { detail: false }));
  }, [hidden]);
  if (hidden) return null;
  if (!opened)
    return (
      <motion.button
        initial={{ opacity: 0, x: 40 }}
        animate={{ opacity: 1, x: 0, y: [0, -4, 0] }}
        exit={{ opacity: 0 }}
        transition={{ y: { duration: 3, repeat: Infinity } }}
        onClick={() => {
          crack();
          buzz();
          setOpened(true);
        }}
        className="fixed right-4 bottom-28 z-40 flex items-center gap-2 rounded-full border border-maroon-3/60 bg-room-2/95 px-4 py-2.5 text-sm text-ivory shadow-[0_0_24px_rgba(226,100,120,0.55)]"
      >
        <Feather size={14} className="text-maroon-3" /> I want to ask you something
      </motion.button>
    );
  return (
    <motion.div
      initial={{ opacity: 0, x: 40, rotate: 2, filter: "blur(10px)" }}
      animate={{ opacity: 1, x: 0, rotate: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, x: 30, filter: "blur(8px)" }}
      transition={softSpring}
      className="fixed bottom-20 left-1/2 z-40 w-[min(520px,calc(100vw-2rem))] -translate-x-1/2 xl:left-auto xl:translate-x-0 xl:w-[min(340px,calc(100vw-2rem))] xl:right-[max(1.5rem,calc((100vw-44rem)/2-23rem))] xl:bottom-auto xl:top-1/3"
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
          {depth !== "medium" && (
            <Adapted
              book={bookId}
              what={depth === "light" ? "a stop every other chapter" : "a follow-up after you answer"}
              why={depth === "light" ? "You like to keep moving, so these come less often." : "You go deep, so the book asks one more."}
              className="mb-3"
            />
          )}
          <p className="font-serif text-[22px] leading-snug text-ivory italic">{ponder.question}</p>
          {!done && (
            <button
              onClick={() => {
                writeMomentPrefs({ never: [...new Set([...(readMomentPrefs().never ?? []), "wonder"])] });
                onSkip();
              }}
              className="mt-1 text-xs text-ivory-3 hover:text-ivory"
            >
              Never this kind
            </button>
          )}
          {follow && !done ? (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-4 border-l-2 border-maroon-3 pl-3">
              <p className="font-serif text-[17px] text-ivory-2 italic">And what in the book made you think that? Find the line.</p>
              <textarea value={more} onChange={(e) => setMore(e.target.value)} rows={2} placeholder="the line, or why…" className="mt-2 w-full resize-none rounded-xl border border-line-2 bg-transparent px-3 py-2 font-serif text-[15px] text-ivory placeholder:text-ivory-3 focus:outline-none" />
              <div className="mt-2 flex justify-end gap-2">
                <button onClick={() => { if (depth === "deep") setFollow(true); else { onAnswer(text.trim()); setDone("kept"); } }} className="text-xs text-ivory-3 hover:text-ivory">skip</button>
                <button disabled={!more.trim()} onClick={() => { onAnswer(`${text.trim()} (because: ${more.trim()})`); setDone("kept"); }} className="rounded-full bg-maroon px-4 py-1.5 text-xs text-ivory disabled:opacity-30">keep both</button>
              </div>
            </motion.div>
          ) : done ? (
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
                  <Lock size={11} /> make a prediction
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

/** While Ask thinks: the wall it reads up to, and the read lines it is weighing. Never anything past the page. */
function Looking({ looking }: { looking: AskSources }) {
  const { boundary, sources } = looking;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-2" aria-live="polite">
      <p className="text-xs text-ivory-3">
        Reading only up to {boundary.chapter_title || `chapter ${boundary.chapter}`}, page {boundary.page + 1}. Nothing past it.
      </p>
      {sources.length > 0 && (
        <div className="space-y-1.5">
          {sources.map((s, i) => (
            <motion.div
              key={s.position}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.12 * i }}
              className="rounded-xl border border-line px-3 py-2 text-xs text-ivory-3"
            >
              <span className="kicker mr-1">ch {s.chapter} · p {s.page + 1}</span>
              <span className="font-serif italic">“{s.text.slice(0, 90)}…”</span>
            </motion.div>
          ))}
        </div>
      )}
      <Ink label="weighing these pages…" />
    </motion.div>
  );
}
