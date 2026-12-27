import { useState } from "react";
import { Button, Empty, Kicker } from "../kit";
import type { FeatureProps } from "../types";
import { NewWord } from "./WordBank";

/** Hold a line > Keep this word: tap the word you want to meet again. */
export default function KeepWord({ bookId, selection, language }: FeatureProps) {
  const [word, setWord] = useState("");
  const words = [...new Set(selection?.text.match(/[\p{L}\p{M}'’-]{3,}/gu) ?? [])];
  if (!selection || !words.length) return <Empty>Hold a line in the book first, then pick its word here.</Empty>;
  return (
    <div className="space-y-4">
      <Kicker>Which word?</Kicker>
      <div className="flex flex-wrap gap-1.5">
        {words.map((w) => (
          <Button key={w} tone={w === word ? "wax" : "quiet"} onClick={() => setWord(w)}>{w}</Button>
        ))}
      </div>
      {word && <NewWord key={word} bookId={bookId} word={word} position={selection.position} language={language} onKept={() => {}} />}
    </div>
  );
}
