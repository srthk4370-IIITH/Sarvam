import { Check } from "lucide-react";
import { useState } from "react";
import { studyApi, type TeachReply } from "@/lib/api-study";
import { Mic } from "@/reader/Mic";
import { Button, Empty, ErrorLine, Field, Kicker, Reveal, cx } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Listen, Src, Wait, useRun, useVoice } from "./_shared";

type Turn = { who: "you" | "kid"; text: string; audios?: string[] };

export default function TeachKid({ bookId, position, chapter, language, onJump }: FeatureProps) {
  const [concept, setConcept] = useState("");
  const [text, setText] = useState("");
  const [first, setFirst] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [micErr, setMicErr] = useState("");
  const call = useRun<TeachReply>();
  const voice = useVoice();
  const r = call.data;

  async function send() {
    const said = text.trim();
    if (!said || !concept.trim() || call.busy) return;
    setTurns((t) => [...t, { who: "you", text: said }]);
    setText("");
    const prior = first;
    await call.run(async () => {
      const res = await studyApi.teach(bookId, { position, chapter, concept: concept.trim(), explanation: prior ?? said, followup_answer: prior ? said : undefined, language, voice: true });
      if (prior === null) setFirst(said);
      setTurns((t) => [...t, { who: "kid", text: res.reply, audios: res.audios }]);
      if (res.audios.length) voice.play(res.audios);
      return res;
    });
  }
  const reset = () => { voice.stop(); setTurns([]); setFirst(null); call.setData(null); };

  return (
    <div className="space-y-4">
      {!turns.length && (
        <>
          <Empty>Explain one idea to Mini, who is ten and curious. Mini only knows what you say.</Empty>
          <Field value={concept} onChange={setConcept} placeholder="An idea from what you've read" />
        </>
      )}
      {turns.length > 0 && <Kicker>{`Teaching: ${concept}`}</Kicker>}
      {turns.map((t, i) => (
        <Arrive key={i} className={cx("rounded-xl border px-4 py-3", t.who === "you" ? "ml-8 border-maroon-3/40 bg-maroon/10" : "mr-8 border-line-2 bg-white/[0.04]")}>
          <div className="readout">{t.who === "you" ? "You" : (r?.kid ?? "Mini")}</div>
          <p className={cx("text-ivory", t.who === "kid" ? "font-serif text-[17px]" : "text-[15px]")}>{t.text}</p>
          <Listen audios={t.audios} label="Hear Mini" />
        </Arrive>
      ))}
      <Wait state={call} steps={["Mini is thinking…"]} />
      {!r?.done && (
        <div className="space-y-2">
          <Field multiline value={text} onChange={setText} placeholder={first ? "Answer Mini…" : "Explain it simply, like to a ten-year-old…"} />
          <div className="flex items-center gap-2">
            <Button tone="wax" disabled={!text.trim() || !concept.trim() || call.busy} onClick={() => void send()}>{first ? "Answer" : "Teach"}</Button>
            <Mic language={language} onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} onError={setMicErr} />
          </div>
          {micErr && <ErrorLine>{micErr}</ErrorLine>}
        </div>
      )}
      <Reveal show={Boolean(r?.done)}>
        {r?.done && (
          <div className="space-y-3 border-t border-line pt-3">
            <Kicker>{`You got across ${r.covered.length} of ${r.points_total} key points`}</Kicker>
            {r.covered.map((p, i) => (
              <Arrive key={i} i={i} className="flex gap-2 text-sm text-ivory-2"><Check size={14} className="mt-0.5 shrink-0 text-maroon-3" />{p}</Arrive>
            ))}
            {!!r.missed?.length && <Kicker>Worth another look</Kicker>}
            {r.missed?.map((m, i) => (
              <div key={i} className="space-y-1.5">
                <p className="text-sm text-ivory">{m.point}</p>
                <Src source={m.source} onJump={onJump} />
              </div>
            ))}
            <Button tone="quiet" onClick={reset}>Teach something else</Button>
          </div>
        )}
      </Reveal>
    </div>
  );
}
