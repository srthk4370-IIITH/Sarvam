import { useEffect, useState } from "react";
import { api, companionApi, type BookContents, type Envelope } from "@/lib/api";
import { named } from "@/features/registry";
import type { FeatureProps } from "@/features/types";
import { EndOfBookMoment } from "@/features/you/EndOfBook";
import { Button, ErrorLine, Ink, Panel } from "@/ui/kit";

/** Book end: the line for future you, every sealed guess, the last page, then something to share. */
export function BookEndRitual({ bookId, onClose }: { bookId: string; onClose: () => void }) {
  const [book, setBook] = useState<BookContents | null>(null);
  const [guesses, setGuesses] = useState<Envelope[]>([]);
  const [error, setError] = useState(false);
  const [shared, setShared] = useState("");

  useEffect(() => {
    api
      .book(bookId)
      .then(async (b) => {
        setBook(b);
        const end = b.toc.length ? b.total_positions : 0;
        setGuesses(await companionApi.envelopes(bookId, end));
      })
      .catch(() => setError(true));
  }, [bookId]);

  const share = async () => {
    const text = `I finished “${book?.title}” in The Reading Room.`;
    try {
      if (navigator.share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      setShared(typeof navigator.share === "function" ? "Shared." : "Copied.");
    } catch {
      setShared("");
    }
  };

  const Reveal = named<FeatureProps>("RevealMoment");
  const props: FeatureProps | null = book ? { bookId, book, position: book.total_positions, chapter: book.toc.length - 1, page: 0, language: "en-IN", onJump: () => {}, onClose } : null;

  return (
    <Panel open onClose={onClose} kicker="the last page" title="You finished it" width="min(520px, 100vw)">
      {error ? (
        <ErrorLine>Couldn't prepare this. Try again in a moment.</ErrorLine>
      ) : !props ? (
        <Ink label="gathering what you carried…" />
      ) : (
        <div className="space-y-8">
          <EndOfBookMoment {...props} />
          {guesses.length > 0 && (
            <div className="space-y-2">
              <p className="readout text-maroon-3">EVERY GUESS YOU SEALED</p>
              {guesses.map((g) => (
                <div key={g.id} className="rounded-xl border border-line-2 p-3">
                  <p className="text-xs text-ivory-3">{g.question}</p>
                  <p className="font-serif text-ivory italic">“{g.guess}”</p>
                  {g.outcome && <p className="mt-1 text-sm text-ivory-2">{g.outcome}</p>}
                </div>
              ))}
            </div>
          )}
          {Reveal && <Reveal {...props} />}
          <div className="rounded-2xl border border-maroon-3/40 p-6 text-center">
            <p className="readout text-maroon-3">FINISHED</p>
            <p className="mt-1 font-serif text-3xl text-ivory">{props.book?.title}</p>
            <div className="mt-4">
              <Button tone="wax" onClick={share}>Share</Button>
            </div>
            {shared && <p className="mt-2 text-xs text-ivory-3">{shared}</p>}
          </div>
        </div>
      )}
    </Panel>
  );
}
