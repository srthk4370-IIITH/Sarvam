import { useEffect, useState } from "react";
import { studyApi, type LineMeaning, type MyReading, type Readings } from "@/lib/api-study";
import { Button, Card, Choice, Empty, Field, Kicker } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Src, Wait, useRun } from "./_shared";

export default function LineStudy({ bookId, position, language, onJump, selection, initial = "meaning" }: FeatureProps & { initial?: "meaning" | "readings" }) {
  const [tab, setTab] = useState(initial);
  const meaning = useRun<LineMeaning>();
  const readings = useRun<Readings>();
  const [mine, setMine] = useState<MyReading | null>(null);
  const [own, setOwn] = useState("");
  const save = useRun<boolean>();
  const at = selection ? Math.min(selection.position, position) : position;
  const loadM = meaning.run;
  const loadR = readings.run;

  useEffect(() => {
    if (tab === "meaning") void loadM(() => studyApi.line(bookId, at, position, language));
    if (tab === "readings")
      void loadR(async () => {
        const r = await studyApi.readings(bookId, at, position, language);
        setMine(r.mine);
        return r;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, bookId, at, language]);

  const pick = (p: { lens?: string; reading?: string; own?: string }) =>
    void save.run(async () => {
      setMine((await studyApi.pickReading(bookId, at, p)).mine);
      setOwn("");
      return true;
    });
  const m = meaning.data;
  const r = readings.data;
  const line = m?.line ?? r?.line ?? selection?.text;
  const role = m?.role ?? r?.role;

  return (
    <div className="space-y-4">
      {role && <Kicker>{role}</Kicker>}
      {line && <blockquote className="font-serif text-xl leading-snug text-ivory">{line}</blockquote>}
      <Choice id="line-study" value={tab} onChange={setTab} options={[{ id: "meaning", label: "Meaning" }, { id: "readings", label: "Many readings" }]} />

      {tab === "meaning" && (
        <>
          <Wait state={meaning} steps={["Reading the line in its place…"]} />
          {m && !meaning.busy && (
            <div className="space-y-3">
              <Arrive><p className="font-serif text-[17px] leading-relaxed text-ivory-2">{m.meaning}</p></Arrive>
              {m.tone && <p className="text-sm text-ivory-2"><span className="readout mr-2">TONE</span>{m.tone}</p>}
              {m.devices.map((d, i) => (
                <Arrive key={i} i={i + 1} className="text-sm text-ivory-2"><span className="text-ivory">{d.name}</span> · {d.where}</Arrive>
              ))}
              {m.words.map((w, i) => (
                <Arrive key={i} i={i + m.devices.length + 1} className="border-t border-line pt-2 text-sm">
                  <span className="font-serif text-[16px] text-ivory">{w.word}</span>
                  <span className="ml-2 text-ivory-3">{w.meaning}</span>
                </Arrive>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "readings" && (
        <>
          <Wait state={readings} steps={["Gathering different ways to read it…"]} />
          {r && !readings.busy && (
            <div className="space-y-3">
              <p className="readout">{r.label}</p>
              {!r.readings.length && <Empty>No readings came back for this line. Write your own.</Empty>}
              {r.readings.map((x, i) => {
                const chosen = mine && !mine.own && mine.reading === x.reading;
                return (
                  <div key={i} className="space-y-1.5">
                    <Card i={i} tone={chosen ? "yours" : undefined} onClick={() => pick({ lens: x.lens, reading: x.reading })}>
                      <div className="readout">{x.lens}{chosen && <span className="ml-2 text-maroon-3">your reading</span>}</div>
                      <p className="font-serif text-[16px] text-ivory">{x.reading}</p>
                    </Card>
                    {x.source && x.source.text !== line && <Src source={x.source} onJump={onJump} />}
                  </div>
                );
              })}
              {mine?.own && (
                <Card tone="yours">
                  <div className="readout">Your own reading</div>
                  <p className="font-serif text-[16px] text-ivory">{mine.reading}</p>
                </Card>
              )}
              <Field multiline value={own} onChange={setOwn} placeholder="Or read it your own way…" />
              <Button disabled={!own.trim() || save.busy} onClick={() => pick({ own: own.trim() })}>Keep my reading</Button>
              <Wait state={save} steps={["Keeping…"]} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function ManyReadings(props: FeatureProps) {
  return <LineStudy {...props} initial="readings" />;
}
