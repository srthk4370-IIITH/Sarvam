import { useState } from "react";
import { studyApi, type Rebuttal, type Steelman as Steel } from "@/lib/api-study";
import { Button, Card, Empty, Field, Kicker, Reveal } from "../kit";
import type { FeatureProps } from "../types";
import { Meter, Src, Wait, useRun } from "./_shared";

export default function Steelman({ bookId, position, chapter, language, onJump }: FeatureProps) {
  const [view, setView] = useState("");
  const [reb, setReb] = useState("");
  const steel = useRun<Steel>();
  const rebut = useRun<Rebuttal>();
  const s = steel.data;
  const r = rebut.data;
  return (
    <div className="space-y-4">
      {!s && (
        <>
          <Empty>Say what you believe. The author's side builds its strongest case against you, from the pages you have read.</Empty>
          <Field multiline value={view} onChange={setView} placeholder="e.g. Ambition is worth the cost." />
          <Button tone="wax" disabled={!view.trim() || steel.busy} onClick={() => void steel.run(() => studyApi.steelman(bookId, position, view.trim(), chapter, language))}>
            Build the case against me
          </Button>
        </>
      )}
      <Wait state={steel} steps={["Finding passages that bear on your view…", "Building the most charitable case…", "Checking quotes against the text…"]} />
      {s && (
        <>
          <Card tone="yours">
            <Kicker>Your view</Kicker>
            <p className="text-[15px] text-ivory">{s.view}</p>
          </Card>
          <p className="font-serif text-[18px] leading-relaxed text-ivory">{s.case}</p>
          {s.points.map((p, i) => {
            const answered = r?.addressed.includes(p.point);
            return (
              <Card key={i} i={i} tone={answered ? "done" : undefined} className={r?.standing.includes(p.point) ? "border-dashed" : undefined}>
                <div className="flex justify-between gap-3">
                  <p className="text-sm text-ivory"><span className="readout mr-2">{i + 1}</span>{p.point}</p>
                  {r && <span className="readout shrink-0">{answered ? "you answered" : "still stands"}</span>}
                </div>
                <div className="mt-2"><Src source={p.source} onJump={onJump} /></div>
              </Card>
            );
          })}
          {!r && (
            <div className="space-y-2">
              <Field multiline value={reb} onChange={setReb} placeholder="Answer the strongest point, not the weakest…" />
              <Button tone="wax" disabled={!reb.trim() || rebut.busy} onClick={() => void rebut.run(() => studyApi.rebut(bookId, s.id, reb.trim(), language))}>Rebut</Button>
            </div>
          )}
          <Wait state={rebut} steps={["Weighing your rebuttal against each point…"]} />
          {r && (
            <Reveal show>
              <div className="space-y-3 border-t border-line pt-3">
                <Meter level={r.level} label={r.label} />
                {r.reply && <p className="font-serif text-[17px] text-ivory-2 italic">{r.reply}</p>}
                <Button tone="quiet" onClick={() => { steel.setData(null); rebut.setData(null); setReb(""); }}>Try another view</Button>
              </div>
            </Reveal>
          )}
        </>
      )}
    </div>
  );
}
