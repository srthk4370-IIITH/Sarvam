import { ArrowUp, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { nfApi, type InterviewTurn } from "@/lib/api-nonfiction";
import { errorText } from "@/lib/api";
import { VoiceQueue } from "@/lib/sound";
import { Mic } from "@/reader/Mic";
import type { FeatureProps } from "../types";
import { BookQuote, ErrorLine, Field, Ink, Kicker, PlayButton, Reveal, cx } from "../kit";

const STARTERS = ["What are you most afraid of right now?", "Who do you trust most at the moment?", "What do you want most this year?"];
type Turn = InterviewTurn & { refused?: boolean; audios?: string[]; sources?: { position: number; chapter: number; text: string }[] };

export default function Interview({ bookId, position, language, onJump }: FeatureProps) {
  const [history, setHistory] = useState<Turn[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [voice, setVoice] = useState(false);
  const [asOf, setAsOf] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const queue = useRef(new VoiceQueue());
  useEffect(() => () => queue.current.stop(), []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [history.length]);

  const ask = async (text: string) => {
    const t = text.trim().slice(0, 1000);
    if (!t || busy) return;
    const prev = history;
    setBusy(true);
    setErr("");
    setMsg("");
    setHistory([...prev, { role: "user", content: t }]);
    try {
      const r = await nfApi.interview(bookId, t, position, prev.map(({ role, content }) => ({ role, content })), language, voice);
      setAsOf(`${r.subject}, ${r.as_of}`);
      setHistory([...prev, { role: "user", content: t }, { role: "assistant", content: r.reply, refused: r.refused_spoiler, audios: r.audios, sources: r.sources }]);
      if (voice && r.audios.length) queue.current.play(r.audios);
    } catch (e) {
      setErr(errorText(e));
      setHistory(prev);
      setMsg(t);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Kicker>Interview · as of your page</Kicker>
          <p className="mt-1 font-serif text-lg text-ivory">{asOf || "They know their life only up to where you are."}</p>
        </div>
        <button onClick={() => { if (voice) queue.current.stop(); setVoice(!voice); }} aria-pressed={voice} aria-label={voice ? "Voice on" : "Voice off"} className={cx("rounded-full border p-2", voice ? "border-maroon-3/50 text-maroon-3" : "border-line-2 text-ivory-3")}>
          {voice ? <Volume2 size={13} /> : <VolumeX size={13} />}
        </button>
      </div>
      {!history.length && (
        <div className="space-y-2">
          {STARTERS.map((s) => (
            <button key={s} onClick={() => void ask(s)} className="block w-full rounded-xl border border-line-2 px-3 py-2 text-left font-serif text-[15px] text-ivory-2 italic hover:border-ivory-3/40 hover:text-ivory">{s}</button>
          ))}
        </div>
      )}
      {history.map((h, i) => (
        <Reveal key={i} show>
          {h.role === "user" ? (
            <p className="ml-8 rounded-2xl border border-maroon-3/40 bg-maroon/10 px-3 py-2 font-serif text-[15px] text-ivory">{h.content}</p>
          ) : (
            <div className="space-y-2 pr-4">
              <p className="font-serif text-[16px] leading-relaxed whitespace-pre-line text-ivory">{h.content}</p>
              {h.refused && <p className="readout">The book hasn't got there yet</p>}
              <PlayButton audios={h.audios} />
              {!!h.sources?.length && (
                <details>
                  <summary className="readout cursor-pointer">FROM YOUR PAGES · {h.sources.length}</summary>
                  <div className="mt-2 space-y-2">{h.sources.map((s) => <BookQuote key={s.position} text={s.text} position={s.position} onJump={onJump} label={`CH ${s.chapter}`} />)}</div>
                </details>
              )}
            </div>
          )}
        </Reveal>
      ))}
      {busy && <Ink label="checking what the book says so far…" />}
      <div ref={end} />
      {err && <ErrorLine onRetry={() => void ask(msg)}>{err}</ErrorLine>}
      <div className="flex items-center gap-2">
        <div className="flex-1"><Field value={msg} onChange={setMsg} onSubmit={() => void ask(msg)} placeholder="Ask them…" /></div>
        <Mic language={language} onText={(t) => void ask(t)} onError={setErr} />
        <button onClick={() => void ask(msg)} disabled={busy || !msg.trim()} aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-maroon text-ivory disabled:opacity-40"><ArrowUp size={15} /></button>
      </div>
      <p className="readout">Grounded in the book · an imagined voice, not their real words</p>
    </div>
  );
}
