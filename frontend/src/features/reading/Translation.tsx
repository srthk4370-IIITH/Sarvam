import { useState } from "react";
import { local } from "@/lib/local";
import { Choice, Empty } from "../kit";
import type { FeatureProps } from "../types";
import { LangPick, useTargetLanguage } from "./lib";
import { TranslatedText } from "./translate";

export default function Translation({ bookId, book, chapter, page }: FeatureProps) {
  const source = book?.language ?? "en-IN";
  const [lang, setLang] = useTargetLanguage(source);
  const [view, setView] = useState<"flip" | "side">(() => local.get("translationView", "flip"));
  if (!bookId) return <Empty>Open a book, and its pages can be read in your language.</Empty>;
  return (
    <div className="space-y-4">
      <LangPick value={lang} onChange={setLang} exclude={source} label="Read in" />
      <Choice id="tr-view" value={view} onChange={(v) => (setView(v), local.set("translationView", v))} options={[{ id: "flip", label: "Translated" }, { id: "side", label: "Side by side" }]} />
      {view === "flip" && <p className="readout text-[10px]">TAP A PARAGRAPH TO FLIP IT</p>}
      <TranslatedText bookId={bookId} chapter={chapter} page={page} language={lang} parallel={view === "side"} />
    </div>
  );
}
