import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { nfApi, type EraCard as Era } from "@/lib/api-nonfiction";
import type { FeatureProps } from "../types";
import { Block, Card, Kicker, Loaded, Outside, useLoad } from "../kit";
import { Quoted, chapterName, yearSpan } from "./bits";

const FELT: { key: keyof Era["felt_like"]; label: string }[] = [
  { key: "sights_and_sounds", label: "Sights and sounds" },
  { key: "everyday_life", label: "Everyday life" },
  { key: "worries", label: "What people feared" },
  { key: "hopes_and_beliefs", label: "What people hoped" },
  { key: "how_news_travelled", label: "How news travelled" },
];

export default function EraCard({ bookId, position, chapter, onJump }: FeatureProps) {
  const [ch, setCh] = useState(chapter);
  useEffect(() => {
    setCh(chapter);
  }, [chapter]);
  const state = useLoad(() => nfApi.era(bookId, ch, position), [bookId, ch, position]);
  const step = "rounded-full border border-line-2 p-1 text-ivory-2 hover:text-ivory disabled:opacity-30";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-2">
        <button className={step} disabled={ch <= 0} onClick={() => setCh(ch - 1)} aria-label="Earlier chapter"><ChevronLeft size={14} /></button>
        <span className="readout">CH {ch}</span>
        <button className={step} disabled={ch >= chapter} onClick={() => setCh(ch + 1)} aria-label="Later chapter"><ChevronRight size={14} /></button>
        {state.data?.years && <span className="ml-auto font-serif text-xl text-ivory">{yearSpan(state.data.years, state.data.years_approx)}</span>}
      </div>
      <Loaded state={state} label="keeping the book and the world apart…">
        {(d) => (
          <div className={state.loading ? "space-y-4 opacity-50" : "space-y-4"}>
            <Block kicker={chapterName(d.title, d.chapter)} title={d.headline}>
              <div className="grid gap-3 md:grid-cols-2">
                <Card>
                  <div className="space-y-2">
                    <Kicker>{`${d.subject} · in the book`}</Kicker>
                    {d.book_side ? (
                      <>
                        <p className="font-serif text-[16px] leading-relaxed text-ivory">{d.book_side.state}</p>
                        <Quoted evidence={d.book_side.evidence} onJump={onJump} />
                      </>
                    ) : (
                      <p className="font-serif text-[15px] text-ivory-3 italic">Their state of mind here shows once you finish this chapter.</p>
                    )}
                  </div>
                </Card>
                {d.contrast && (
                  <Card i={1}>
                    <div className="space-y-2">
                      <Kicker>Mind in its time</Kicker>
                      <p className="font-serif text-[18px] leading-relaxed text-ivory italic">{d.contrast}</p>
                    </div>
                  </Card>
                )}
              </div>
            </Block>
            <Block kicker="The world around them" aside={<Outside>{`${d.confidence} confidence`}</Outside>}>
              {d.happening.map((h, i) => (
                <div key={i} className="flex gap-3">
                  <span className="readout w-14 shrink-0 pt-1">{h.scope}</span>
                  <span className="font-serif text-[15px] text-ivory-2">{h.text}</span>
                </div>
              ))}
              <div className="grid gap-2 sm:grid-cols-2">
                {FELT.filter((f) => d.felt_like[f.key]).map((f, i) => (
                  <Card key={f.key} i={i + 2}>
                    <Kicker>{f.label}</Kicker>
                    <p className="mt-1 font-serif text-[15px] leading-relaxed text-ivory-2">{d.felt_like[f.key]}</p>
                  </Card>
                ))}
              </div>
              {d.climate && (
                <div>
                  <Kicker>The mood of the time</Kicker>
                  <p className="mt-1 font-serif text-[15px] leading-relaxed text-ivory-2">{d.climate}</p>
                </div>
              )}
              <p className="readout normal-case">{d.outside_label}</p>
            </Block>
          </div>
        )}
      </Loaded>
    </div>
  );
}
