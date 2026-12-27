import { youApi } from "@/lib/api-you";
import type { FeatureProps } from "../types";
import { BookQuote, Empty, Kicker, Loaded, Outside, Reveal, useLoad } from "../kit";

/** PE5: what the book means by the selected concept, then an example from the reader's own world. */
export default function AnalogyCard({ bookId, position, selection, onJump }: FeatureProps) {
  const concept = selection?.text.trim().slice(0, 300) ?? "";
  const state = useLoad(() => (concept ? youApi.analogy(concept, bookId, position) : Promise.resolve(null)), [concept, bookId]);
  if (!concept) return <Empty>Select a line or an idea, and it comes back in terms of your own life.</Empty>;
  return (
    <Loaded state={state} label="looking around your world…">
      {(a) =>
        a && (
          <Reveal show>
            <div className="space-y-4">
              <h3 className="font-serif text-2xl text-ivory">{a.concept}</h3>
              <div>
                <Kicker>{a.book_grounded ? "In the book" : "What it means"}</Kicker>
                <p className="mt-1 font-serif text-[17px] leading-relaxed text-ivory-2">{a.meaning}</p>
              </div>
              <div className="rounded-xl border border-maroon-3/40 bg-maroon/10 p-4">
                <div className="flex items-center justify-between gap-2"><Kicker tone="accent">In your world</Kicker><Outside /></div>
                <p className="mt-2 font-serif text-[18px] leading-relaxed text-ivory">{a.analogy}</p>
                {a.uses.length > 0 && <p className="readout mt-2">DRAWN FROM {a.uses.join(" · ")}</p>}
              </div>
              {a.sources.slice(0, 2).map((s) => <BookQuote key={s.position} text={s.text} position={s.position} onJump={onJump} label={`p.${s.page + 1}`} />)}
            </div>
          </Reveal>
        )
      }
    </Loaded>
  );
}
