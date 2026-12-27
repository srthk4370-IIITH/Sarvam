import { api } from "@/lib/api";
import { Button, BookQuote, Empty, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { studyApi } from "@/lib/api-study";
import { useState } from "react";

/** Poetry rescue: one line from your page, word for word, with time to stay on it. */
export default function SitWithLine({ bookId, chapter, page, position, language, selection, onClose }: FeatureProps) {
  const [open, setOpen] = useState(false);
  const state = useLoad(async () => {
    if (selection) return { text: selection.text, position: selection.position };
    const p = await api.page(bookId, chapter, page);
    const read = p.passages.flatMap((x) => x.sentences.map((text, i) => ({ text, position: x.start + i }))).filter((l) => l.position <= position);
    return [...read].sort((a, b) => b.text.length - a.text.length).find((l) => l.text.length <= 220) ?? read.at(-1) ?? null;
  }, [bookId, chapter, page]);
  return (
    <Loaded state={state} label="choosing a line…">
      {(line) =>
        !line ? (
          <Empty>Read a few lines and one of them will wait here.</Empty>
        ) : (
          <div className="space-y-4">
            <BookQuote text={line.text} />
            <p className="font-serif text-ivory-3 italic">Read it once more, slowly. What stays?</p>
            {open ? <Meaning bookId={bookId} at={line.position} position={position} language={language} /> : <Button onClick={() => setOpen(true)}>What it holds</Button>}
            <Button tone="quiet" onClick={onClose}>Back to the book</Button>
          </div>
        )
      }
    </Loaded>
  );
}

function Meaning({ bookId, at, position, language }: { bookId: string; at: number; position: number; language: string }) {
  const state = useLoad(() => studyApi.line(bookId, at, position, language), [bookId, at, position, language]);
  return (
    <Loaded state={state} label="reading it closely…">
      {(d) => (
        <div className="space-y-2">
          <p className="font-serif text-[16px] leading-relaxed text-ivory-2">{d.meaning}</p>
        </div>
      )}
    </Loaded>
  );
}
