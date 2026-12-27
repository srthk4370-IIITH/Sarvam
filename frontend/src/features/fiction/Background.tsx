import { fictionApi } from "@/lib/api-fiction";
import { Block, BookQuote, Card, Empty, Loaded, Outside, useLoad } from "../kit";
import type { FeatureProps } from "../types";

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, "").trim();

/** C2: the chapter's customs explained historically; the ones touching your line come first. */
export default function Background({ bookId, chapter, position, selection, onJump }: FeatureProps) {
  const state = useLoad(() => fictionApi.background(bookId, chapter, position), [bookId, chapter, position]);
  const sel = norm(selection?.text ?? "");
  const touches = (line: string | null) => {
    const l = norm(line ?? "");
    return !!sel && !!l && (l.includes(sel) || sel.includes(l));
  };
  return (
    <Block kicker="THE WORLD BACK THEN" title="What you'd have known" aside={<Outside />}>
      <Loaded state={state} label="finding this chapter's customs…">
        {(d) =>
          d.notes.length ? (
            <div className="space-y-2">
              {[...d.notes]
                .sort((a, b) => Number(touches(b.from_the_book)) - Number(touches(a.from_the_book)))
                .map((n, i) => (
                  <Card key={n.custom} i={i} tone={touches(n.from_the_book) ? "yours" : undefined}>
                    <h4 className="font-serif text-lg text-ivory">{n.custom}</h4>
                    <p className="mt-1 mb-2 text-sm leading-relaxed text-ivory-2">{n.background}</p>
                    {n.from_the_book && <BookQuote text={n.from_the_book} position={n.position} onJump={onJump} />}
                  </Card>
                ))}
            </div>
          ) : (
            <Empty>No customs here that need explaining.</Empty>
          )
        }
      </Loaded>
    </Block>
  );
}
