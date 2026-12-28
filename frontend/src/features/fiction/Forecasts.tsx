import { Cloud, CloudLightning, Sun } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type Weather } from "@/lib/api-fiction";
import { Block, Button, Card, Empty, ErrorLine, Kicker, Loaded, Slider, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Pill } from "./shared";

const ICON: Record<Weather, typeof Sun> = { sun: Sun, cloud: Cloud, storm: CloudLightning };
const WORD: Record<Weather, string> = { sun: "warm", cloud: "uneasy", storm: "stormy" };

/** RD2: forecast the weather between two people; it opens a couple of chapters later. */
export default function Forecasts({ bookId, position }: FeatureProps) {
  const links = useLoad(() => fictionApi.relations(bookId, position), [bookId, position]);
  const list = useLoad(() => fictionApi.forecasts(bookId, position), [bookId, position]);
  const [pick, setPick] = useState("");
  const [weather, setWeather] = useState<Weather | null>(null);
  const [sure, setSure] = useState(6);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sealed, setSealed] = useState("");

  async function seal(a: string, b: string) {
    if (!weather) return;
    setBusy(true);
    setErr("");
    try {
      const f = await fictionApi.forecast(bookId, a, b, weather, sure / 10, position, 2);
      setSealed(`Sealed. It opens after chapter ${f.opens_after_chapter}.`);
      setPick("");
      setWeather(null);
      list.reload();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block kicker="RELATIONSHIP WEATHER" title="What's coming between them?">
      <Loaded state={links} label="reading the sky so far…">
        {(d) => {
          if (!d.links.length) return <Empty>Once two people are tied together on your pages, you can forecast them.</Empty>;
          const link = d.links.find((l) => l.id === pick);
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {d.links.map((l) => {
                  const Now = ICON[l.weather] ?? Cloud;
                  return (
                    <Pill key={l.id} on={pick === l.id} onClick={() => { setPick(l.id); setSealed(""); }}>
                      {l.a} & {l.b} <Now size={12} className="inline text-ivory-3" />
                    </Pill>
                  );
                })}
              </div>
              {link && (
                <div className="space-y-3 rounded-2xl border border-line-2 p-4">
                  <p className="font-serif text-ivory-2">Now {WORD[link.weather]}: {link.label}. In two chapters?</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(ICON) as Weather[]).map((w) => {
                      const I = ICON[w];
                      return (
                        <button key={w} onClick={() => setWeather(w)} aria-pressed={weather === w} className={`flex flex-col items-center gap-1 rounded-xl border py-3 ${weather === w ? "border-maroon-3 bg-maroon/20 text-ivory" : "border-line-2 text-ivory-3 hover:text-ivory"}`}>
                          <I size={22} />
                          <span className="readout">{WORD[w]}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Slider label="HOW SURE" value={sure} min={1} max={10} onChange={setSure} />
                  <Button tone="wax" disabled={!weather || busy} onClick={() => void seal(link.a, link.b)}>
                    Make a prediction
                  </Button>
                </div>
              )}
            </div>
          );
        }}
      </Loaded>
      {err && <ErrorLine>{err}</ErrorLine>}
      {sealed && <p className="font-serif text-ivory">{sealed}</p>}
      <Kicker>your forecasts</Kicker>
      <Loaded state={list} label="finding your envelopes…">
        {(fs) =>
          fs.length ? (
            <div className="space-y-2">
              {fs.map((f, i) => {
                const I = ICON[f.forecast] ?? Cloud;
                return (
                  <Card key={f.id} i={i} tone={f.status === "sealed" ? "yours" : undefined}>
                    <div className="flex items-center gap-2">
                      <I size={16} className="text-ivory-2" />
                      <span className="flex-1 font-serif text-ivory">{f.a} & {f.b}: {WORD[f.forecast]}</span>
                      <span className="readout">{f.status === "sealed" ? `opens after ch ${f.opens_after_chapter}` : f.correct ? "you called it" : f.actual ? `it was ${WORD[f.actual]}` : "no reading"}</span>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Empty>Your sealed forecasts wait here.</Empty>
          )
        }
      </Loaded>
    </Block>
  );
}
