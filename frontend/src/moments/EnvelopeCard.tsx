import { motion } from "motion/react";
import { Mail, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { companionApi } from "@/lib/api";
import { readingApi } from "@/lib/api-reading";
import { HoldMic } from "@/features/reading/lib";
import { local } from "@/lib/local";
import { Button, ErrorLine, softSpring } from "@/ui/kit";
import { writeMomentPrefs, readMomentPrefs, type MomentRequest } from "./store";

/** Kinds answered right on the card; every other kind opens a tool or a page. */
const INLINE: Record<string, string> = { guess: "What do you think happens?", pin: "What are you unsure of?", future_line: "A line for future you" };

export function EnvelopeCard({ m, bookId, position, onTool, onDone }: { m: MomentRequest; bookId: string; position: number; onTool: (id: string) => void; onDone: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [kept, setKept] = useState(false);
  const inline = INLINE[m.kind];

  const save = (audio?: Blob) => {
    const v = text.trim();
    if (!v && !audio) return;
    setKept(true); // at once; rolled back if the save fails
    setError("");
    const at = m.position ?? position;
    const call =
      m.kind === "guess"
        ? companionApi.seal(bookId, m.title, v, 0.6, at)
        : m.kind === "pin"
          ? companionApi.pin(bookId, v, at)
          : readingApi.setWhy(bookId, audio ? { audio } : { text: v });
    call.then(
      () => setTimeout(onDone, 1400),
      () => {
        setKept(false);
        setError("Couldn't prepare this. Try again in a moment.");
      },
    );
  };

  const act = () => {
    if (m.kind === "push_optin") {
      void globalThis.Notification?.requestPermission();
      local.set("reminder", { on: true, time: "20:00" });
      dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "reminder" } }));
    } else if (m.action?.tool) onTool(m.action.tool);
    onDone();
  };

  const never = () => {
    writeMomentPrefs({ never: [...new Set([...(readMomentPrefs().never ?? []), m.kind])] });
    onDone();
  };

  return (
    <motion.div
      role="dialog"
      aria-label={m.title}
      initial={{ opacity: 0, y: 24, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12 }}
      transition={softSpring}
      className="w-[min(380px,calc(100vw-1.5rem))] max-w-full rounded-2xl border border-maroon-3/40 bg-room-2/95 p-5 font-sans shadow-[0_30px_80px_-30px_rgba(0,0,0,1)] backdrop-blur-xl"
    >
      <div className="readout flex items-center justify-between text-maroon-3">
        <span className="flex items-center gap-1.5">
          <Mail size={12} /> {m.who.toUpperCase()} ASKS
        </span>
        <button onClick={onDone} aria-label="Close" className="text-ivory-3 hover:text-ivory">
          <X size={14} />
        </button>
      </div>
      <h3 className="mt-2 font-serif text-xl leading-snug text-ivory">{m.title}</h3>
      <p className="mt-1 text-[13px] text-ivory-3">{m.why}</p>
      {m.line && <blockquote className="mt-3 border-l-2 border-maroon-3/60 pl-3 font-serif text-[15px] text-ivory-2 italic">{m.line}</blockquote>}
      {kept ? (
        <p className="mt-3 font-serif text-maroon-3 italic">Kept. {m.action?.payoff}</p>
      ) : (
        <>
          {inline && (
            <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={inline} rows={2} className="mt-3 w-full rounded-lg border border-line-2 bg-transparent p-2 text-sm text-ivory outline-none focus:border-maroon-3" />
          )}
          {m.kind === "future_line" && <div className="mt-2"><HoldMic size={40} label="Or hold and say it" onAudio={(audio) => save(audio)} /></div>}
          {error && <ErrorLine onRetry={() => save()}>{error}</ErrorLine>}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {inline ? (
              <Button tone="wax" disabled={!text.trim()} onClick={() => save()}>
                {m.action?.label ?? "Keep"}
              </Button>
            ) : m.action?.href ? (
              <Link to={m.action.href} onClick={onDone} className="rounded-full bg-maroon px-4 py-2 text-sm text-ivory hover:bg-maroon-2">
                {m.action.label}
              </Link>
            ) : (
              <Button tone="wax" onClick={act}>
                {m.action?.label ?? "Open"}
              </Button>
            )}
            {m.action?.payoff && <span className="text-xs text-ivory-3">{m.action.payoff}</span>}
          </div>
        </>
      )}
      <div className="mt-3 flex justify-between text-xs text-ivory-3">
        <button onClick={onDone} className="hover:text-ivory">Not now</button>
        <button onClick={never} className="hover:text-ivory">Never this kind</button>
      </div>
    </motion.div>
  );
}
