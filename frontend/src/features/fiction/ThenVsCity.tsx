import { MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { youApi } from "@/lib/api-you";
import { fictionApi } from "@/lib/api-fiction";
import { maybeAsk } from "@/memory/ask";
import { Block, BookQuote, Button, Card, Empty, Field, Kicker, Loaded, Outside, useLoad } from "../kit";
import type { FeatureProps } from "../types";

const KEY = "reader_city";

/** C5: this chapter's customs mapped to the reader's own city. */
export default function ThenVsCity({ bookId, chapter, position }: FeatureProps) {
  const [city, setCity] = useState(() => localStorage.getItem(KEY) ?? "");
  const [asked, setAsked] = useState(() => localStorage.getItem(KEY) ?? "");
  // the profile's city wins (it is what Settings and memory edit); ask only when neither knows one
  useEffect(() => {
    let alive = true;
    const local = localStorage.getItem(KEY);
    youApi.profile().then((p) => {
      if (!alive) return;
      const c = p.city?.trim();
      if (c) {
        setCity(c);
        setAsked(c);
        localStorage.setItem(KEY, c);
      } else if (!local) void maybeAsk("city", { bookId });
    }).catch(() => {});
    return () => {
      alive = false;
    };
  }, [bookId]);
  const go = () => {
    const c = city.trim();
    if (!c) return;
    localStorage.setItem(KEY, c);
    setAsked(c);
    youApi.patchProfile({ city: c }).catch(() => {});
  };
  return (
    <Block kicker="THEN AND YOUR CITY" title="If it happened where you live" aside={<Outside />}>
      <Field value={city} onChange={setCity} placeholder="Your city" onSubmit={go} />
      <Button tone="wax" disabled={!city.trim()} onClick={go}>
        <MapPin size={14} /> Map this chapter
      </Button>
      {asked ? <Pairs key={asked} bookId={bookId} chapter={chapter} position={position} city={asked} /> : <Empty>Name your city and this chapter's customs find their cousins there.</Empty>}
    </Block>
  );
}

function Pairs({ bookId, chapter, position, city }: { bookId: string; chapter: number; position: number; city: string }) {
  const state = useLoad(() => fictionApi.thenVsCity(bookId, chapter, position, city), [bookId, chapter, position, city]);
  return (
    <Loaded state={state} label={`finding ${city}'s version…`}>
      {(d) =>
        d.pairs?.length ? (
          <div className="space-y-2">
            {d.pairs.map((p, i) => (
              <Card key={i} i={i}>
                <h4 className="font-serif text-lg text-ivory">{p.custom}</h4>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <div>
                    <Kicker>then</Kicker>
                    <p className="text-sm text-ivory-2">{p.then}</p>
                  </div>
                  <div className="border-l border-maroon-3/40 pl-3">
                    <Kicker tone="accent">{d.city}</Kicker>
                    <p className="text-sm text-ivory">{p.now}</p>
                  </div>
                </div>
                {p.from_the_book && <div className="mt-2"><BookQuote text={p.from_the_book} /></div>}
              </Card>
            ))}
          </div>
        ) : (
          <Empty>Nothing to compare in what you've read of this chapter. Try again a few pages on.</Empty>
        )
      }
    </Loaded>
  );
}
