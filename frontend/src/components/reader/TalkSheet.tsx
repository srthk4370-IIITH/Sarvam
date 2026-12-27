"use client";

import { motion } from "motion/react";
import { ArrowLeft, CornerDownLeft, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { companionApi, errorText, isComingSoon, type ChatTurn } from "@/lib/api";
import type { VoiceQueue } from "@/lib/sound";
import { ComingSoon, Dots, ErrorNote, Sheet, cx, ease } from "@/components/ui";
import { MicButton } from "./MicButton";
import type { BrainHandle } from "./useBrain";

type Line = ChatTurn & { audios?: string[]; refused?: boolean; error?: boolean };

/** Talk to a character you've met. They know only what you've read, and keep secrets in character. */
export function TalkSheet({
  open,
  onClose,
  bookId,
  chapter,
  position,
  language,
  handle,
  voice,
  initialWho,
  speaking = false,
}: {
  open: boolean;
  onClose: () => void;
  bookId: string;
  chapter: number;
  position: number;
  language: string;
  handle: BrainHandle;
  voice: VoiceQueue;
  /** Opened from a living name or the presence rail: go straight to that character. */
  initialWho?: { name: string; n: number } | null;
  /** A voice is playing (the character's reply): their portrait breathes with it. */
  speaking?: boolean;
}) {
  const [who, setWho] = useState<string | null>(null);
  const [chats, setChats] = useState<Record<string, Line[]>>({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [soon, setSoon] = useState(false);
  const [note, setNote] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const { brain, state, error, load } = handle;
  const lines = who ? (chats[who] ?? []) : [];

  useEffect(() => {
    if (initialWho) queueMicrotask(() => setWho(initialWho.name));
  }, [initialWho]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines.length, busy]);

  async function send(message: string) {
    const m = message.trim();
    if (!who || !m || busy) return;
    const history: ChatTurn[] = lines.filter((l) => !l.error).map(({ role, content }) => ({ role, content }));
    setChats((c) => ({ ...c, [who]: [...(c[who] ?? []), { role: "user", content: m }] }));
    setText("");
    setBusy(true);
    try {
      const res = await companionApi.talk(bookId, who, m, position, history, language);
      setChats((c) => ({
        ...c,
        [who]: [
          ...(c[who] ?? []),
          { role: "assistant", content: res.reply, audios: res.audios, refused: res.refused_spoiler },
        ],
      }));
      if (res.audios?.length) voice.play(res.audios);
    } catch (e) {
      if (isComingSoon(e)) setSoon(true);
      else
        setChats((c) => ({
          ...c,
          [who]: [...(c[who] ?? []), { role: "assistant", content: errorText(e), error: true }],
        }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={who ?? "Talk to a character"}
      kicker={who ? "Knows only what you've read" : "People you've met"}
      width="min(480px, 100vw)"
      footer={
        who && !soon ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
            className="space-y-2"
          >
            {note && <p className="text-xs text-[#f1c9c2]">{note}</p>}
            <div className="flex items-center gap-2">
              <MicButton language={language} onText={(t) => void send(t)} onError={setNote} />
              <input
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={`Say something to ${who}…`}
                aria-label={`Message to ${who}`}
                className="min-w-0 flex-1 rounded-full border border-line-2 bg-transparent px-4 py-2.5 text-sm text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!text.trim() || busy}
                aria-label="Send"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-glow text-ink disabled:opacity-30"
              >
                <CornerDownLeft size={16} />
              </button>
            </div>
          </form>
        ) : undefined
      }
    >
      {soon && <ComingSoon what="Talking to characters" />}

      {!who && (
        <>
          {state === "loading" && !brain && <Dots label="Finding the people you've met…" />}
          {state === "error" && <ErrorNote onRetry={() => load(chapter, position, true)}>{error}</ErrorNote>}
          {brain && (
            <ul className="grid grid-cols-2 gap-3 pt-1">
              {brain.people.map((p, i) => (
                <motion.li
                  key={p.name}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ease, delay: i * 0.03 }}
                >
                  <button
                    onClick={() => setWho(p.name)}
                    className="h-full w-full rounded-xl border border-line bg-surface p-4 text-left transition hover:border-glow/40"
                  >
                    <div className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-glow/30 to-sky/10 font-serif text-lg text-glow-2">
                      {initial(p.name)}
                    </div>
                    <div className="font-serif text-[17px] leading-tight text-text">{p.name}</div>
                    <p className="mt-1 line-clamp-2 text-xs text-text-3">{p.about}</p>
                  </button>
                </motion.li>
              ))}
              {!brain.people.length && (
                <p className="col-span-2 py-6 text-center font-serif text-text-3 italic">
                  You haven&apos;t met anyone yet.
                </p>
              )}
            </ul>
          )}
        </>
      )}

      {who && !soon && (
        <div className="space-y-5">
          <button onClick={() => setWho(null)} className="inline-flex items-center gap-1 text-xs text-text-3 hover:text-text">
            <ArrowLeft size={12} /> Everyone
          </button>
          <Portrait name={who} speaking={speaking || busy} />
          {!lines.length && (
            <div className="space-y-4">
              <p className="font-serif text-text-2 italic">
                {who} knows only what has happened up to your page. Ask them anything.
              </p>
              <div className="flex flex-wrap gap-2">
                {openers(who).map((o) => (
                  <button
                    key={o}
                    onClick={() => void send(o)}
                    className="rounded-full border border-line-2 px-3 py-1.5 text-left text-xs text-text-2 transition hover:border-glow/50 hover:text-text"
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          )}
          {lines.map((l, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className={cx("flex", l.role === "user" ? "justify-end" : "justify-start")}
            >
              {l.role === "user" ? (
                <span className="max-w-[85%] rounded-2xl rounded-br-sm bg-surface-2 px-3.5 py-2 text-sm text-text">
                  {l.content}
                </span>
              ) : l.error ? (
                <ErrorNote>{l.content}</ErrorNote>
              ) : (
                <div className="max-w-[90%]">
                  <p className="font-serif text-[17px] leading-relaxed text-text">
                    {i === lines.length - 1 ? <Typed text={l.content} /> : l.content}
                  </p>
                  <div className="mt-1.5 flex items-center gap-3">
                    {l.refused && <span className="label text-glow/70">keeping a secret</span>}
                    {!!l.audios?.length && (
                      <button
                        onClick={() => voice.play(l.audios!)}
                        className="inline-flex items-center gap-1 text-xs text-text-3 hover:text-glow"
                        aria-label="Play reply"
                      >
                        <Volume2 size={12} /> play
                      </button>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          ))}
          {busy && <Dots label={`${who} is thinking…`} />}
          <div ref={endRef} />
        </div>
      )}
    </Sheet>
  );
}

/** The character in the room: a lit portrait whose aura breathes while they speak or think. */
function Portrait({ name, speaking }: { name: string; speaking: boolean }) {
  return (
    <div className="relative flex flex-col items-center py-4">
      <div className="relative grid h-24 w-24 place-items-center">
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{ background: "radial-gradient(circle, rgba(255,90,54,0.35), transparent 70%)" }}
          animate={speaking ? { scale: [1, 1.35, 1], opacity: [0.6, 1, 0.6] } : { scale: 1, opacity: 0.45 }}
          transition={speaking ? { duration: 1.6, repeat: Infinity, ease: "easeInOut" } : { duration: 0.8 }}
        />
        <span
          className="relative grid h-20 w-20 place-items-center rounded-full font-serif text-4xl text-glow-2"
          style={{
            background: "radial-gradient(circle at 35% 30%, rgba(255,179,158,0.4), rgba(18,18,24,0.95) 72%)",
            boxShadow: "0 0 0 1px rgba(255,255,255,0.08), 0 20px 60px -20px rgba(255,90,54,0.6)",
          }}
        >
          {initial(name)}
        </span>
      </div>
      <div className="mt-3 font-serif text-xl text-text">{name}</div>
      <div className="label mt-1">{speaking ? "speaking" : "listening"}</div>
    </div>
  );
}

/** The newest reply arrives word by word, like someone speaking. */
function Typed({ text }: { text: string }) {
  const words = text.split(/(\s+)/);
  return (
    <>
      {words.map((w, i) => (
        <motion.span key={i} initial={{ opacity: 0, filter: "blur(4px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ delay: i * 0.025, duration: 0.35 }}>
          {w}
        </motion.span>
      ))}
    </>
  );
}

/** Ways in for a first line: about them, about the moment, about the reader. */
function openers(name: string) {
  const short = name.replace(/^(mr|mrs|ms|miss|dr|sir|lady|lord|captain|colonel)\.?\s+/i, "").split(" ")[0];
  return [
    `How are you feeling right now, ${short}?`,
    "What do you make of what just happened?",
    "Who here do you trust least?",
    "What do you want most?",
  ];
}

function initial(name: string) {
  const bare = name.replace(/^(mr|mrs|ms|miss|dr|sir|lady|lord|captain|colonel)\.?\s+/i, "");
  return (bare[0] ?? name[0] ?? "?").toUpperCase();
}
