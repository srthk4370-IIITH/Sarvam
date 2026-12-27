import { useEffect, useState } from "react";
import { readingApi, type CodeSwitchLevel, type CodeSwitchPage } from "@/lib/api-reading";
import { local } from "@/lib/local";
import { Choice, Empty, ErrorLine, Ink, cx } from "../kit";
import type { FeatureProps } from "../types";
import { LangPick, useAction, useTargetLanguage } from "./lib";

type Id = "0" | "20" | "60" | "100";

/** 2.8: ease into the weaker language. 20 = speech only, 60 = three paragraphs in five, 100 = all. */
export default function CodeSwitchDial({ bookId, book, chapter, page }: FeatureProps) {
  const source = book?.language ?? "en-IN";
  const [lang, setLang] = useTargetLanguage(source);
  const [level, setLevel] = useState<Id>(() => local.get<Id>("codeswitch", "0"));
  const [peek, setPeek] = useState("");
  const call = useAction<CodeSwitchPage>();
  const { run, setData } = call;
  const fetchPage = () => {
    setData(null);
    setPeek("");
    const n = Number(level) as CodeSwitchLevel;
    if (n && bookId) void run(() => readingApi.codeswitch(bookId, chapter, page, n, lang));
  };
  useEffect(fetchPage, [bookId, chapter, page, level, lang, run, setData]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bookId) return <Empty>Open a book, then turn the dial a little at a time.</Empty>;
  return (
    <div className="space-y-4">
      <LangPick value={lang} onChange={setLang} exclude={source} label="Grow into" />
      <Choice id="cs" value={level} onChange={(v) => (setLevel(v), local.set("codeswitch", v))} options={[{ id: "0", label: "Off" }, { id: "20", label: "Dialogue" }, { id: "60", label: "Most" }, { id: "100", label: "All" }]} />
      {level === "0" && <Empty>Start with only what people say. The rest of the page stays as it was written.</Empty>}
      {call.busy && <Ink label="weaving the two languages…" />}
      {call.error && <ErrorLine onRetry={fetchPage}>{call.error}</ErrorLine>}
      {call.data && !call.busy && (
        <>
          <p className="readout text-[10px]">{Math.round(call.data.translated_share * 100)}% TRANSLATED · TAP A MARKED PART FOR THE ORIGINAL</p>
          <div className="space-y-4 font-serif text-[17px] leading-relaxed text-ivory">
            {call.data.passages.map((p) => (
              <p key={p.start}>
                {p.segments.map((s, i) => {
                  const k = `${p.start}-${i}`;
                  return s.translated ? (
                    <button key={k} type="button" onClick={() => setPeek(peek === k ? "" : k)} className={cx("inline text-left underline decoration-dotted underline-offset-4", peek === k ? "text-ivory-3" : "decoration-ivory-3/60")}>
                      {peek === k ? s.original : s.text}{" "}
                    </button>
                  ) : (
                    <span key={k}>{s.text} </span>
                  );
                })}
              </p>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
