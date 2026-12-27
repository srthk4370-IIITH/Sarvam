import { useState } from "react";
import { readingApi, type FoldMode } from "@/lib/api-reading";
import { Card, Empty, ErrorLine, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { FOLD_CHANGED } from "./fold";
import { useAction } from "./lib";

const MODES: [FoldMode | "off", string][] = [
  ["off", "The full text"],
  ["descriptions", "Fold long descriptions"],
  ["context", "Fold background"],
  ["ideas", "Just the ideas"],
  ["arguments", "Just the arguments"],
  ["steps", "Just the steps"],
];

export default function FoldToggle({ bookId, chapter, page }: FeatureProps) {
  const state = useLoad(() => readingApi.fold(bookId, chapter, page), [bookId]);
  const save = useAction<{ enabled: boolean; mode: FoldMode }>();
  const [picked, setPicked] = useState<string>("");
  if (!bookId) return <Empty>Open a book to choose what gets folded.</Empty>;
  return (
    <Loaded state={state} label="checking how this book is folded…">
      {(f) => {
        const current = picked || (f.enabled ? f.mode : "off");
        return (
          <div className="space-y-2">
            {MODES.map(([id, label], i) => (
              <Card
                key={id}
                i={i}
                tone={current === id ? "yours" : undefined}
                onClick={() =>
                  void save.run(() => readingApi.setFold(bookId, id !== "off", id === "off" ? f.mode : id)).then((r) => {
                    if (!r) return;
                    setPicked(r.enabled ? r.mode : "off");
                    window.dispatchEvent(new Event(FOLD_CHANGED));
                  })
                }
              >
                <span className="font-serif text-[16px] text-ivory">{label}</span>
              </Card>
            ))}
            <p className="text-xs text-ivory-3">Nothing is removed. Tap any folded line to read it in full.</p>
            {save.error && <ErrorLine>{save.error}</ErrorLine>}
          </div>
        );
      }}
    </Loaded>
  );
}
