import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Mic, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { API } from "@/lib/api";
import { identityHeaders } from "@/lib/api-you";
import { lastSpot, local } from "@/lib/local";
import { music } from "@/lib/sound";
import { FEATURES } from "@/features/registry";
import { Scramble } from "@/ui/fx";
import { cx } from "@/ui/kit";
import { useSlow } from "@/ui/Slow";
import { a11y } from "@/features/you/a11y";

/**
 * V1 voice agent (PRD 7.13). Hold Space (or the orb) and speak; or, with the magic word on, just say
 * "Saathi, …". Saaras v4 hears, sarvam-105b plans the steps, the page carries them out, Bulbul answers.
 * Start speaking while it talks and it stops to listen (barge-in).
 *
 * Pages tell the agent where the reader is (setAgentContext) and carry out steps it sends as
 * `bb:agent-step` events: a page that handles a step calls preventDefault(); anything left over is
 * handled here (moving between screens).
 */

export type AgentStep = { tool: string; args: Record<string, unknown>; result?: string };
type Ctx = { book_id: string | null; position: number; chapter: number | null; page: number | null; screen: string; language: string };
type Turn = { heard?: string; say: string; steps: AgentStep[]; audios: string[]; language: string };

let ctx: Ctx = { book_id: null, position: 0, chapter: null, page: null, screen: "today", language: "en-IN" };
export function setAgentContext(c: Partial<Ctx>) {
  ctx = { ...ctx, ...c };
}

const MAGIC = /^\s*(hey\s+|ok\s+)?(saathi|sathi|saati|साथी)[\s,.!-]*/i;

const LABEL: Record<string, (a: Record<string, unknown>) => string> = {
  next_page: () => "Turning the page",
  prev_page: () => "Going back a page",
  jump_to: () => "Going there",
  go_chapter: (a) => `Chapter ${a.chapter}`,
  open_feature: (a) => `Opening ${FEATURES.find((f) => f.id === a.id)?.title ?? a.id}`,
  open_screen: (a) => `Opening ${a.screen}`,
  brain_act: (a) => `Story map · ${a.act}`,
  read_aloud: (a) => `Reading aloud${a.language ? ` in ${a.language}` : ""}${a.pace && Number(a.pace) < 1 ? ", slowly" : ""}`,
  pause: () => "Pausing",
  faster: () => "Faster",
  slower: () => "Slower",
  translate: (a) => `Translating to ${a.language}`,
  open_talk: (a) => `Calling ${a.character}`,
  open_settings: () => "Settings",
  pin: (a) => `Pinned: ${a.question}`,
  seal_guess: () => "Making a prediction",
  ask_book: () => "Reading back through your pages",
  talk_character: (a) => `${a.character} answers`,
  who_is: (a) => `Who is ${a.name ?? "this"}`,
  rewind_to: (a) => `Finding “${a.query}”`,
};

function history(): { role: string; content: string }[] {
  return local.get<{ role: string; content: string }[]>("agentHistory", []).slice(-6);
}
function remember(user: string, assistant: string) {
  local.set("agentHistory", [...history(), { role: "user", content: user }, { role: "assistant", content: assistant }].slice(-8));
}

/** Hands-free mode: short spoken commands, nothing else. */
const COMMANDS: [RegExp, string][] = [
  [/^(next( page)?|turn( the)? page)$/, "next"],
  [/^(go )?back$|^previous( page)?$/, "back"],
  [/^who('?s| is) (that|this)$/, "who"],
  [/^(read )?slower( please)?$/, "slower"],
  [/^(read )?faster( please)?$/, "faster"],
  [/^(pause|stop)( reading)?$/, "pause"],
  [/^(play|resume|continue)( reading)?$/, "play"],
];
const commandIn = (text: string) => {
  const t = text.replace(MAGIC, "").toLowerCase().replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  return COMMANDS.find(([re]) => re.test(t))?.[1];
};

/** Is a sheet or dialog open, and how much of the bottom do the reader bars take? */
export function useRoomFor() {
  const [room, setRoom] = useState({ covered: false, lift: 0 });
  useEffect(() => {
    let id = 0;
    const measure = () => {
      id = 0;
      const covered = !!document.querySelector('[role="dialog"], [aria-modal="true"]');
      let lift = 0;
      document.querySelectorAll("[data-bottom-bar], [data-now-playing]").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.height) lift = Math.max(lift, innerHeight - r.top);
      });
      setRoom((x) => (x.covered === covered && x.lift === lift ? x : { covered, lift }));
    };
    const queue = () => (id ||= requestAnimationFrame(measure));
    const watch = new MutationObserver(queue);
    watch.observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", queue);
    measure();
    return () => {
      watch.disconnect();
      removeEventListener("resize", queue);
      cancelAnimationFrame(id);
    };
  }, []);
  return room;
}

async function post<T>(path: string, init: RequestInit): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 45000);
  let r: Response;
  try {
    r = await fetch(`${API}${path}`, { ...init, headers: await identityHeaders(init.headers), signal: ctl.signal });
  } catch {
    throw new Error("That took too long. Try asking again, or more simply.");
  } finally {
    clearTimeout(t);
  }
  if (r.status === 402) throw new Error("Sarvam credits have run out.");
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? "The voice agent didn't answer.");
  return r.json();
}
const features = () => FEATURES.filter((f) => f.surface !== "moment").map((f) => ({ id: f.id, title: f.title, blurb: f.blurb }));

export function VoiceAgent({ className = "bottom-6 right-6" }: { className?: string }) {
  const reduce = useReducedMotion();
  const nav = useNavigate();
  const loc = useLocation();
  const [state, setState] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [heard, setHeard] = useState("");
  const [turn, setTurn] = useState<Turn | null>(null);
  const [shown, setShown] = useState(0);
  const [err, setErr] = useState("");
  const [level, setLevel] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => { const on = () => setOpen(true); addEventListener("bb:open-saathi", on); return () => removeEventListener("bb:open-saathi", on); }, []);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const queue = useRef<string[]>([]);
  const raf = useRef(0);
  const viaMagic = useRef(false);
  const slow = useSlow(state === "thinking");
  const { covered, lift } = useRoomFor();
  const [hands, setHands] = useState(false);
  const handsRef = useRef(false);
  handsRef.current = hands;
  const reading = loc.pathname.startsWith("/read/");
  const [intro, setIntro] = useState(false);
  useEffect(() => {
    if (!reading || !local.get("turned-once", false) || local.get("saathi-intro-seen", false)) return;
    const t = setTimeout(() => setIntro(true), 6000);
    return () => clearTimeout(t);
  }, [reading]);
  const seen = useCallback(() => {
    setIntro(false);
    local.set("saathi-intro-seen", true);
  }, []);
  useEffect(() => {
    if (!intro) return;
    const t = setTimeout(seen, 12000);
    return () => clearTimeout(t);
  }, [intro, seen]);

  // where we are, for screens that don't set it themselves
  useEffect(() => {
    const p = loc.pathname;
    if (!p.startsWith("/read/")) setAgentContext({ screen: p === "/" ? "today" : p.slice(1), book_id: null });
  }, [loc.pathname]);

  const stopSpeaking = useCallback(() => {
    queue.current = [];
    if (audio.current) {
      audio.current.onended = null;
      audio.current.pause();
      audio.current = null;
    }
    music.duck(false);
  }, []);

  const playNext = useCallback(() => {
    const b = queue.current.shift();
    if (!b) {
      audio.current = null;
      music.duck(false);
      setState((s) => (s === "speaking" ? "idle" : s));
      return;
    }
    const a = new Audio(`data:audio/wav;base64,${b}`);
    audio.current = a;
    a.onended = playNext;
    music.duck(true);
    a.play().catch(() => setState("idle"));
  }, []);

  const runSteps = useCallback(
    (steps: AgentStep[]) => {
      steps.forEach((s, i) =>
        setTimeout(() => {
          setShown(i + 1);
          const ev = new CustomEvent<AgentStep>("bb:agent-step", { detail: s, cancelable: true });
          const handled = !window.dispatchEvent(ev);
          if (handled) return;
          // left over: moving between screens
          if (s.tool === "open_screen") {
            const sc = String(s.args.screen);
            if (sc === "brain" && ctx.book_id) nav(`/read/${ctx.book_id}/brain`);
            else if (sc === "reader") nav(ctx.book_id ? `/read/${ctx.book_id}` : "/library");
            else nav(sc === "today" ? "/" : `/${sc}`);
          } else if (["open_feature", "open_talk", "read_aloud", "pin", "seal_guess", "next_page", "prev_page", "jump_to", "go_chapter", "brain_act"].includes(s.tool)) {
            // needs the reader: open the last book and replay the step there
            const last = ctx.book_id ?? lastSpot()?.bookId;
            if (last) {
              sessionStorage.setItem("agentPending", JSON.stringify(s));
              nav(s.tool === "brain_act" ? `/read/${last}/brain` : `/read/${last}`);
            }
          }
        }, 450 + i * 650),
      );
    },
    [nav],
  );

  const handle = useCallback(
    (t: Turn) => {
      setTurn(t);
      setShown(0);
      setErr("");
      if (t.heard) remember(t.heard, t.say);
      runSteps(t.steps ?? []);
      if (t.audios?.length) {
        setState("speaking");
        queue.current = [...t.audios];
        playNext();
      } else setState("idle");
    },
    [playNext, runSteps],
  );

  const sendText = useCallback(
    async (text: string) => {
      setState("thinking");
      setHeard(text);
      setOpen(true);
      try {
        const t = await post<Turn>("/agent/turn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ctx, text, features: features(), history: history() }) });
        handle({ ...t, heard: t.heard ?? text });
      } catch (e) {
        setErr(e instanceof Error ? e.message : "The voice agent didn't answer.");
        setState("idle");
      }
    },
    [handle],
  );

  const sendAudio = useCallback(
    async (blob: Blob) => {
      setState("thinking");
      setOpen(true);
      try {
        if (handsRef.current && viaMagic.current) {
          const fd = new FormData();
          fd.append("audio", blob, "speech.webm");
          fd.append("language", "en-IN");
          const { text } = await post<{ text: string }>("/stt", { method: "POST", body: fd });
          const cmd = commandIn(text ?? "");
          setState("idle");
          setOpen(false);
          setHeard(text ?? "");
          if (cmd) dispatchEvent(new CustomEvent("bb:reader-command", { detail: { cmd } }));
          return;
        }
        if (viaMagic.current) {
          // magic word: transcribe first, act only if it was meant for us
          const fd = new FormData();
          fd.append("audio", blob, "speech.webm");
          fd.append("language", ctx.language);
          const { text } = await post<{ text: string }>("/stt", { method: "POST", body: fd });
          if (!MAGIC.test(text ?? "")) {
            setState("idle");
            setOpen(false);
            return;
          }
          const rest = text.replace(MAGIC, "").trim();
          if (!rest) {
            setHeard("Yes?");
            void start(false);
            return;
          }
          return void sendText(rest);
        }
        const fd = new FormData();
        fd.append("audio", blob, "speech.webm");
        fd.append("ctx", JSON.stringify({ ...ctx, features: features(), history: history() }));
        const t = await post<Turn>("/agent/voice", { method: "POST", body: fd });
        setHeard(t.heard ?? "");
        handle(t);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't hear that.");
        setState("idle");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handle, sendText],
  );

  const start = useCallback(
    async (magic: boolean) => {
      if (rec.current) return;
      stopSpeaking(); // barge-in
      viaMagic.current = magic;
      try {
        const s = stream.current ?? (await navigator.mediaDevices.getUserMedia({ audio: true }));
        stream.current = s;
        const r = new MediaRecorder(s);
        chunks.current = [];
        r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
        r.onstop = () => {
          rec.current = null;
          cancelAnimationFrame(raf.current);
          setLevel(0);
          const blob = new Blob(chunks.current, { type: r.mimeType });
          if (blob.size > 1500) void sendAudio(blob);
          else setState("idle");
        };
        r.start();
        rec.current = r;
        if (!magic) {
          setState("listening");
          setOpen(true);
          setHeard("");
          setTurn(null);
        }
        // a live level for the orb
        const ac = new AudioContext();
        const an = ac.createAnalyser();
        an.fftSize = 512;
        ac.createMediaStreamSource(s).connect(an);
        const buf = new Uint8Array(an.fftSize);
        const tick = () => {
          an.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += ((v - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 6));
          raf.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setErr("The microphone isn't available.");
        setOpen(true);
        setState("idle");
      }
    },
    [sendAudio, stopSpeaking],
  );
  const stop = useCallback(() => rec.current?.state === "recording" && rec.current.stop(), []);

  // typed commands reach the same agent (command line "Ask Saathi…", accessibility, tests)
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<string>).detail;
      if (t?.trim()) void sendText(t.trim());
    };
    addEventListener("bb:agent-text", on);
    return () => removeEventListener("bb:agent-text", on);
  }, [sendText]);

  // hold Space anywhere (not while typing)
  useEffect(() => {
    // Space still presses buttons and switches for keyboard users
    const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement)?.closest?.('input,textarea,[contenteditable],select,button,a,[role="dialog"]');
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || typing(e) || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void start(false);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      stop();
    };
    addEventListener("keydown", down, true);
    addEventListener("keyup", up, true);
    return () => {
      removeEventListener("keydown", down, true);
      removeEventListener("keyup", up, true);
    };
  }, [start, stop]);

  // magic word: when on, listen for speech (a level gate, so nothing is sent during silence)
  const [magicOn, setMagicOn] = useState(() => local.get<boolean>("magicWord", false));
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ key: string; value: unknown }>).detail;
      if (d?.key === "magicWord") setMagicOn(!!d.value);
    };
    addEventListener("bb:prefs", on);
    return () => removeEventListener("bb:prefs", on);
  }, []);
  useEffect(() => {
    if (!magicOn && !hands) return;
    let alive = true;
    let ac: AudioContext | null = null;
    let s: MediaStream | null = null;
    let id = 0;
    (async () => {
      try {
        s = await navigator.mediaDevices.getUserMedia({ audio: true });
        ac = new AudioContext();
        const an = ac.createAnalyser();
        an.fftSize = 1024;
        ac.createMediaStreamSource(s).connect(an);
        const buf = new Uint8Array(an.fftSize);
        let loud = 0, quiet = 0, t0 = 0;
        const loop = () => {
          if (!alive) return;
          an.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += ((v - 128) / 128) ** 2;
          const rms = Math.sqrt(sum / buf.length);
          const busy = rec.current && !viaMagic.current;
          if (!busy) {
            if (!rec.current && rms > 0.06) {
              if (++loud > 6) {
                loud = 0;
                quiet = 0;
                t0 = performance.now();
                stream.current = s;
                void start(true);
              }
            } else if (rec.current && viaMagic.current) {
              quiet = rms < 0.03 ? quiet + 1 : 0;
              if (quiet > 50 || performance.now() - t0 > 8000) stop();
            } else loud = 0;
          }
          id = requestAnimationFrame(loop);
        };
        loop();
      } catch {
        setErr("The microphone isn't available for the magic word.");
      }
    })();
    return () => {
      alive = false;
      cancelAnimationFrame(id);
      void ac?.close();
      s?.getTracks().forEach((t) => t.stop());
      if (stream.current === s) stream.current = null;
    };
  }, [magicOn, hands, start, stop]);

  const big = state !== "idle";
  return (
    <div className={cx("fixed z-[60] flex-col items-end gap-3", covered ? "hidden" : "flex", className)} style={lift ? { bottom: lift + 12 } : undefined}>
      {intro && (
        <div role="note" className="saathi-hint w-60 max-sm:mb-10 rounded-2xl border border-line-2 bg-room-2/95 p-3 text-[13px] text-ivory-2 shadow-xl">
          This is Saathi. Hold to ask about what you have read, or say where to go.
          <span className="mt-1 flex gap-3">
            <button onClick={seen} className="text-maroon-3 underline max-sm:min-h-10">Got it</button>
            <Link to="/room-guide" onClick={seen} className="text-ivory-3 underline hover:text-ivory max-sm:py-2.5">Room guide</Link>
          </span>
        </div>
      )}
      {(hands || (!open && state !== "idle")) && heard && (
        <p role="status" className="max-w-60 rounded-lg bg-black/80 px-3 py-1.5 text-right text-xs text-ivory">Heard: {heard}</p>
      )}
      {/* captions: the reply stays readable even when the panel is shut */}
      {!open && state === "speaking" && turn?.say && a11y().captions && (
        <p role="status" className="max-w-60 rounded-lg bg-black/80 px-3 py-1.5 text-right text-sm text-ivory">{turn.say}</p>
      )}
      {(reading || hands) && (
        <button type="button" aria-pressed={hands} onClick={() => { setHands((h) => !h); setHeard(""); setOpen(false); }} title="Say: next, go back, who's that, slower, faster, pause" className={cx("rounded-full border px-3 py-1 text-[11px]", hands ? "border-maroon-3 bg-maroon text-ivory" : "border-line-2 bg-room-2/80 text-ivory-3")}>
          Hands-free{hands ? ": listening" : ""}
        </button>
      )}
      <AnimatePresence>
        {open && (heard || turn || err || state !== "idle") && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.94, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
            className="relative w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-maroon-3/30 bg-room-2/95 p-4 shadow-[0_30px_80px_-20px_rgba(0,0,0,1),0_0_50px_-20px_rgba(var(--glow),0.7)] backdrop-blur-2xl"
          >
            <div aria-hidden className="pointer-events-none absolute -top-14 -right-10 h-32 w-40 rounded-full bg-maroon/40 blur-3xl" />
            <button onClick={() => { setOpen(false); stopSpeaking(); }} aria-label="Close" className="absolute top-2.5 right-2.5 text-ivory-3 hover:text-ivory">
              <X size={14} />
            </button>
            <div className="relative space-y-2.5">
              <div className="readout text-maroon-3">{state === "listening" ? "LISTENING · RELEASE TO SEND" : state === "thinking" ? "THINKING" : state === "speaking" ? "SPEAKING · TALK TO INTERRUPT" : "SAATHI"}</div>
              {state === "listening" && !heard && <p className="font-serif text-lg text-ivory-3 italic">Say what you want: “who is Mr. Darcy so far?”, “open the word bank”, “read this aloud slowly in Hindi”…</p>}
              {heard && <p className="font-serif text-[17px] leading-snug text-ivory"><span className="readout mr-2 text-[9px]">HEARD</span>“{heard}”</p>}
              {slow && <p role="status" className="text-sm text-ivory-3 italic">Still thinking...</p>}
              {state === "thinking" && (
                <div className="flex gap-1.5">
                  {[0, 1, 2].map((i) => (
                    <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-maroon-3" animate={{ opacity: [0.2, 1, 0.2], y: [0, -3, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
                  ))}
                </div>
              )}
              {turn && turn.steps.length > 0 && (
                <div className="space-y-1.5">
                  {turn.steps.slice(0, shown).map((s, i) => (
                    <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ type: "spring", stiffness: 400, damping: 26 }} className="flex items-center gap-2">
                      <motion.span className="h-1.5 w-1.5 rounded-full bg-maroon-3" initial={{ scale: 2.5 }} animate={{ scale: 1 }} />
                      <span className="font-mono text-[10.5px] tracking-[0.12em] text-ivory-2 uppercase">
                        <Scramble text={(LABEL[s.tool]?.(s.args) ?? s.tool).slice(0, 60)} duration={400} />
                      </span>
                    </motion.div>
                  ))}
                </div>
              )}
              {turn?.say && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="border-l-2 border-maroon-3/70 pl-3 font-serif text-[15.5px] leading-snug text-ivory-2">{turn.say}</motion.p>}
              {err && <p className="text-sm text-maroon-3">{err}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        aria-label={state === "listening" ? "Release to send" : "Hold to talk to Saathi (or hold Space)"}
        title="Hold to talk (or hold Space)"
        onKeyDown={(e) => !e.repeat && (e.key === "Enter" || e.key === " ") && void start(false)}
        onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && stop()}
        onPointerDown={(e) => {
          e.preventDefault();
          seen();
          void start(false);
        }}
        onPointerUp={stop}
        onPointerLeave={() => state === "listening" && stop()}
        animate={{ width: big ? 64 : 48, height: big ? 64 : 48 }}
        transition={{ type: "spring", stiffness: 380, damping: 22 }}
        className="relative grid place-items-center rounded-full"
      >
        {/* breathing halo / live level */}
        <motion.span
          className="absolute inset-0 rounded-full bg-maroon-3/30 blur-md"
          animate={state === "listening" ? { scale: 1.2 + level * 1.1, opacity: 0.6 + level * 0.4 } : state === "speaking" ? { scale: [1.1, 1.5, 1.1], opacity: [0.5, 0.9, 0.5] } : reduce ? {} : { scale: [1, 1.25, 1], opacity: [0.35, 0.6, 0.35] }}
          transition={state === "listening" ? { duration: 0.08 } : { duration: state === "speaking" ? 0.9 : 3.6, repeat: Infinity }}
        />
        {state === "thinking" && <motion.span className="absolute -inset-1 rounded-full" style={{ background: "conic-gradient(from 0deg, transparent, var(--maroon-3), transparent 60%)" }} animate={{ rotate: 360 }} transition={{ duration: 1.1, repeat: Infinity, ease: "linear" }} />}
        {state === "listening" &&
          [0, 1].map((i) => <motion.span key={i} className="absolute inset-0 rounded-full border border-maroon-3" animate={{ scale: [1, 2], opacity: [0.8, 0] }} transition={{ duration: 1.3, repeat: Infinity, delay: i * 0.65 }} />)}
        <span className={cx("relative grid h-full w-full place-items-center rounded-full border border-maroon-3/60 text-ivory shadow-[inset_0_2px_10px_rgba(255,255,255,0.15),0_10px_30px_-8px_rgba(var(--glow),0.9)]", state === "listening" ? "bg-maroon-2" : "bg-[radial-gradient(circle_at_35%_30%,var(--maroon-2),var(--maroon)_60%,rgba(var(--glow-deep),0.6))]")}>
          {state === "speaking" ? (
            <span className="flex items-end gap-[3px]">
              {[0, 1, 2, 3].map((i) => (
                <motion.span key={i} className="w-[3px] rounded-full bg-ivory" animate={{ height: [6, 16, 8, 14, 6] }} transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.12 }} />
              ))}
            </span>
          ) : (
            <Mic size={big ? 22 : 18} />
          )}
        </span>
        {magicOn && state === "idle" && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-emerald-400/80 ring-2 ring-room" title="Listening for “Saathi”" />}
      </motion.button>
    </div>
  );
}

/** A step the agent sent before the reader page existed (e.g. "open the word bank" from Today). */
export function takePendingStep(): AgentStep | null {
  const raw = sessionStorage.getItem("agentPending");
  if (!raw) return null;
  sessionStorage.removeItem("agentPending");
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
