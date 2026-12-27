import { useState } from "react";
import { studyApi, type Recital as Rec } from "@/lib/api-study";
import { Button, Choice, Empty } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Wait, useRun, useVoice } from "./_shared";

const PACES = [
  { id: "0.75", label: "Slow" },
  { id: "0.85", label: "Recital" },
  { id: "1", label: "Natural" },
];

export default function Recital({ bookId, position, chapter, language }: FeatureProps) {
  const [pace, setPace] = useState("0.85");
  const rec = useRun<Rec>();
  const voice = useVoice();

  async function go() {
    if (voice.playing) return voice.stop();
    const r = rec.data?.pace === Number(pace) && rec.data.language === language ? rec.data : await rec.run(() => studyApi.recite(bookId, { reader_position: position, chapter, language, pace: Number(pace) }));
    if (r) voice.play(r.audios);
  }

  return (
    <div className="space-y-4">
      <Empty>Heard slowly, only as far as you have read.</Empty>
      <Choice id="recital-pace" options={PACES} value={pace} onChange={(p) => { voice.stop(); setPace(p); }} />
      <Button tone="wax" disabled={rec.busy} onClick={() => void go()}>{voice.playing ? "Stop" : "Recite"}</Button>
      <Wait state={rec} steps={["Taking the lines you've read…", "Bulbul is reciting…"]} />
      {rec.data && (
        <div className="space-y-1 text-center font-serif text-[18px] leading-relaxed text-ivory">
          {rec.data.spoken_text.split("\n").map((l, i) => (
            <Arrive key={i} i={i}><p>{l}</p></Arrive>
          ))}
        </div>
      )}
    </div>
  );
}
