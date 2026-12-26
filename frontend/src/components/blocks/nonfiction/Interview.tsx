"use client";

/**
 * B5 Interview them at that age (PRD 7.4). Suggested feature id: `interview_at_age`.
 *
 * Talk to the person as they were at the reader's page ("around 1724, about 18 years old").
 * Grounded with the same spoiler-walled tools as talk-to-a-character; Prism checks each reply
 * for anything later in their life, and future questions are declined in character.
 * Offered after reading (guardrail: the text comes first), never instead of it.
 */

import { Send, Volume2, VolumeX } from "lucide-react";
import { useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { nfApi, type InterviewTurn } from "@/lib/api-nonfiction";
import { ErrorNote, cx } from "@/components/ui";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { Appear, BookBadge, Micro, playClips } from "./kit";

const STARTERS = ["What are you most afraid of right now?", "Who do you trust most at the moment?", "What do you want most this year?"];

export default function Interview({ bookId, position, language }: NonfictionBlockProps) {
  const [history, setHistory] = useState<(InterviewTurn & { refused?: boolean })[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [voice, setVoice] = useState(false);
  const [asOf, setAsOf] = useState<{ who: string; when: string } | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const ask = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setErr("");
    const prev = history;
    setHistory([...prev, { role: "user", content: t }]);
    setMsg("");
    try {
      const r = await nfApi.interview(bookId, t, position, prev.map(({ role, content }) => ({ role, content })), language, voice);
      setAsOf({ who: r.subject, when: r.as_of });
      setHistory([...prev, { role: "user", content: t }, { role: "assistant", content: r.reply, refused: r.refused_spoiler }]);
      if (voice && r.audios.length) playClips(r.audios);
    } catch (e) {
      setErr(errorText(e));
      setHistory(prev);
      setMsg(t);
    } finally {
      setBusy(false);
      setTimeout(() => end.current?.scrollIntoView({ block: "nearest" }), 50);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Micro>Interview · as of your page</Micro>
          <p className="mt-0.5 text-[12px] leading-snug text-text-3">
            {asOf ? `${asOf.who}, ${asOf.when}` : "They know their life only up to where you are."}
          </p>
        </div>
        <button
          onClick={() => setVoice((v) => !v)}
          aria-pressed={voice}
          aria-label={voice ? "Voice on" : "Voice off"}
          className={cx("rounded-full border p-1.5 transition", voice ? "border-[#e4572e]/50 text-[#e4572e]" : "border-white/[0.08] text-text-3 hover:text-text")}
        >
          {voice ? <Volume2 size={13} /> : <VolumeX size={13} />}
        </button>
      </div>

      <div className="space-y-3">
        {!history.length && (
          <div className="space-y-1.5">
            {STARTERS.map((s) => (
              <button key={s} onClick={() => void ask(s)} className="block w-full rounded-lg border border-white/[0.08] px-3 py-2 text-left text-[13px] text-text-2 transition hover:border-white/20 hover:text-text">
                {s}
              </button>
            ))}
          </div>
        )}
        {history.map((h, i) => (
          <Appear key={i}>
            {h.role === "user" ? (
              <p className="ml-8 rounded-xl rounded-br-sm border border-[#e4572e]/25 bg-[#e4572e]/[0.07] px-3 py-2 text-[13px] text-text">{h.content}</p>
            ) : (
              <div className="mr-4">
                <p className="font-serif text-[1rem] leading-relaxed text-text">{h.content}</p>
                {h.refused && <p className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-text-3">The book hasn&apos;t got there yet</p>}
              </div>
            )}
          </Appear>
        ))}
        {busy && <p className="readout text-text-3">Checking what the book says so far…</p>}
        <div ref={end} />
      </div>

      {err && <ErrorNote>{err}</ErrorNote>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(msg);
        }}
        className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-1.5 focus-within:border-[#e4572e]/50"
      >
        <input aria-label="Your question" value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={1000} placeholder="Ask them…"
          className="min-w-0 flex-1 bg-transparent py-1 text-sm text-text outline-none placeholder:text-text-3" />
        <button type="submit" disabled={busy || !msg.trim()} aria-label="Send" className="text-text-3 transition hover:text-[#e4572e] disabled:opacity-30">
          <Send size={14} />
        </button>
      </form>
      <div className="flex justify-end">
        <BookBadge text="Grounded in the book" />
      </div>
    </div>
  );
}
