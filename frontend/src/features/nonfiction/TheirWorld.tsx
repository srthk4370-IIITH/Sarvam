import { API, ApiError } from "@/lib/api";
import type { FeatureProps } from "../types";
import { Block, BookQuote, Card, Kicker, Loaded, Outside, useLoad } from "../kit";

type World = { when: string; around: string[]; why_written: string; passage_quote: string; sources_note: string };

async function fetchWorld(bookId: string, chapter: number, page: number, position: number): Promise<World> {
  let res: Response;
  try {
    res = await fetch(`${API}/books/${bookId}/their-world?chapter=${chapter}&page=${page}&position=${position}`);
  } catch {
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data.detail === "string" ? data.detail : `Request failed (${res.status}).`, res.status);
  return data as World;
}

/** TW1: when this page is, what was going on around them, and why it is written like this. */
export default function TheirWorld({ bookId, chapter, page, position }: FeatureProps) {
  const state = useLoad(() => fetchWorld(bookId, chapter, page, position), [bookId, chapter, page, position]);
  return (
    <Loaded state={state} label="stepping into their time…">
      {(d) => (
        <div className={state.loading ? "space-y-4 opacity-50" : "space-y-4"}>
          <Block kicker="When this is" title={d.when}>
            {null}
          </Block>
          <Block kicker="Around them" aside={<Outside>background</Outside>}>
            {d.around.map((line, i) => (
              <Card key={i} i={i}>
                <p className="font-serif text-[15px] leading-relaxed text-ivory-2">{line}</p>
              </Card>
            ))}
          </Block>
          <Block kicker="Why it's written like this">
            <BookQuote text={d.passage_quote} label="FROM YOUR PAGE" />
            <p className="font-serif text-[16px] leading-relaxed text-ivory">{d.why_written}</p>
          </Block>
          <Kicker>About this</Kicker>
          <p className="readout normal-case">{d.sources_note}</p>
        </div>
      )}
    </Loaded>
  );
}
