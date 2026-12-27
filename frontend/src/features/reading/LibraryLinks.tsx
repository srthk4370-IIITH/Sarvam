import { readingApi } from "@/lib/api-reading";
import { Card, Empty, Kicker, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** 2.24: threads between your books, drawn only from what you've read. */
export default function LibraryLinks({ bookId, position }: FeatureProps) {
  const state = useLoad(() => (bookId ? readingApi.bookLinks(bookId, position) : readingApi.libraryLinks([])), [bookId, position]);
  return (
    <Loaded state={state} label="looking for threads between your books…">
      {(d) => {
        const title = (id: string) => d.books.find((b) => b.book_id === id)?.title ?? id;
        if (!d.links.length) return <Empty>{d.message ?? "Read a little of a second book, and the threads between them show here."}</Empty>;
        return (
          <div className="space-y-2.5">
            {d.links.map((l, i) => (
              <Card key={i} i={i}>
                <Kicker>{l.kind.toUpperCase()}</Kicker>
                <p className="mt-1 font-serif text-lg text-ivory">{l.label}</p>
                <p className="mt-1 text-sm text-ivory-2">{l.why}</p>
                <p className="mt-2 font-serif text-sm text-ivory-3 italic">{l.books.map(title).join("  ·  ")}</p>
              </Card>
            ))}
          </div>
        );
      }}
    </Loaded>
  );
}
