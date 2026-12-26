"use client";

/**
 * A3 Teach the curious kid: the reader explains a concept to Mini (a curious 10-year-old, Bulbul kid voice).
 * Prism checks which of the book's key points came across; Mini asks ONE follow-up about what was missed.
 * The missed points are shown only after the reader's second go (guide, don't tell).
 */

import { motion } from "motion/react";
import { Check, CornerDownLeft, Smile } from "lucide-react";
import { useState } from "react";
import { studyApi, type TeachReply } from "@/lib/api-study";
import { MicButton } from "@/components/reader/MicButton";
import { Button, ease } from "@/components/ui";
import { Failure, ListenButton, Panel, SourceChip, TextBox, Thinking, useAsync, useClips, type StudyProps } from "./kit";

type Turn = { who: "you" | "kid"; text: string; audios?: string[] };

export function TeachKid({ bookId, position, chapter, language = "en-IN", onJump, concept: initial = "" }: StudyProps & { concept?: string }) {
  const [concept, setConcept] = useState(initial);
  const [text, setText] = useState("");
  const [first, setFirst] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [micErr, setMicErr] = useState("");
  const call = useAsync<TeachReply>();
  const { play } = useClips();
  const r = call.data;

  async function send() {
    const said = text.trim();
    if (!said || !concept.trim()) return;
    setTurns((t) => [...t, { who: "you", text: said }]);
    setText("");
    const res = await call.run(() =>
      studyApi.teach(bookId, {
        position,
        chapter,
        concept: concept.trim(),
        explanation: first ?? said,
        followup_answer: first ? said : undefined,
        language,
        voice: true,
      }),
    );
    if (first === null) setFirst(said);
    if (res) {
      setTurns((t) => [...t, { who: "kid", text: res.reply, audios: res.audios }]);
      if (res.audios.length) void play(res.audios);
    }
  }

  function reset() {
    setTurns([]);
    setFirst(null);
    call.setData(null);
  }

  const done = r?.done;
  return (
    <Panel kicker="Teach the curious kid" title="Explain it to Mini" aside={<Smile size={18} className="text-text-3" aria-hidden />}>
      {!turns.length && (
        <div className="mb-3">
          <label className="label mb-1 block" htmlFor="teach-concept">
            What will you teach?
          </label>
          <input
            id="teach-concept"
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            placeholder="A concept from what you've read"
            className="w-full border-b border-line-2 bg-transparent py-1.5 font-serif text-lg text-text placeholder:text-text-3 focus:border-[#e4572e]/60 focus:outline-none"
          />
          <p className="mt-2 text-xs text-text-3">Explaining in your own words is one of the strongest ways to remember. Mini only knows what you tell her.</p>
        </div>
      )}
      <ul className="space-y-3">
        {turns.map((t, i) => (
          <motion.li
            key={i}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ease }}
            className={t.who === "you" ? "ml-8 rounded-xl border border-[#e4572e]/30 px-4 py-3" : "mr-8 rounded-xl border border-line bg-surface-2 px-4 py-3"}
          >
            <div className="label mb-1">{t.who === "you" ? "You" : r?.kid ?? "Mini"}</div>
            <p className={t.who === "kid" ? "font-serif text-[17px] text-text" : "text-[15px] text-text"}>{t.text}</p>
            {t.audios && <div className="mt-2"><ListenButton clips={t.audios} label="Hear Mini" /></div>}
          </motion.li>
        ))}
      </ul>
      {call.busy && <Thinking label="Mini is thinking" />}
      <Failure error={call.error} onRetry={call.retry} />
      {!done && (
        <div className="mt-4">
          <TextBox
            label={first ? "Answer Mini's question" : "Your explanation"}
            value={text}
            onChange={setText}
            rows={3}
            placeholder={first ? "Answer Mini…" : "Explain it simply, like you would to a 10-year-old…"}
            onSubmit={send}
          />
          <div className="mt-2 flex items-center gap-2">
            <Button variant="primary" disabled={!text.trim() || !concept.trim() || call.busy} onClick={send}>
              <CornerDownLeft size={14} /> {first ? "Answer" : "Teach"}
            </Button>
            <MicButton language={language} onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} onError={setMicErr} />
            {micErr && <span className="text-xs text-seal">{micErr}</span>}
          </div>
        </div>
      )}
      {done && r && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-5 border-t border-line pt-4">
          <div className="label mb-2">
            You got across {r.covered.length} of {r.points_total} key points from the book
          </div>
          <ul className="space-y-1.5">
            {r.covered.map((p, i) => (
              <li key={i} className="flex gap-2 text-sm text-text-2">
                <Check size={14} className="mt-0.5 shrink-0 text-text-2" /> {p}
              </li>
            ))}
          </ul>
          {r.missed && r.missed.length > 0 && (
            <div className="mt-3">
              <div className="label mb-1">Worth another look</div>
              {r.missed.map((m, i) => (
                <div key={i} className="mb-2">
                  <p className="text-sm text-text">{m.point}</p>
                  <SourceChip source={m.source} onJump={onJump} compact />
                </div>
              ))}
            </div>
          )}
          <Button variant="quiet" className="mt-3" onClick={reset}>
            Teach something else
          </Button>
        </motion.div>
      )}
    </Panel>
  );
}
