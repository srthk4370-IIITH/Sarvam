import { useState } from "react";
import { studyApi, type ExplainMode, type Explanation } from "@/lib/api-study";
import { Button, Card, Choice, Field, Kicker, Outside, Reveal } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Src, Wait, useRun } from "./_shared";

const MODES: { id: ExplainMode; label: string }[] = [
  { id: "jargon", label: "Terms" },
  { id: "analogy", label: "Analogy" },
  { id: "steps", label: "Steps" },
  { id: "code", label: "Lines" },
  { id: "compare", label: "Compare" },
];

export default function Explainer({ bookId, position, chapter, language, onJump, selection }: FeatureProps) {
  const [mode, setMode] = useState<ExplainMode>("jargon");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [term, setTerm] = useState("");
  const ex = useRun<Explanation>();
  const at = selection ? Math.min(selection.position, position) : position;
  const ready = mode !== "compare" || (a.trim() && b.trim());
  const go = () =>
    ready &&
    void ex.run(() =>
      studyApi.explain(bookId, {
        position: at,
        mode,
        chapter,
        language,
        text: selection?.text,
        term: mode === "compare" ? a : mode === "jargon" ? term || undefined : undefined,
        other: mode === "compare" ? b : undefined,
      }),
    );
  const d = ex.data;

  return (
    <div className="space-y-4">
      {selection && mode !== "compare" && <blockquote className="border-l border-maroon-3/60 pl-3 font-serif text-[15px] text-ivory italic">{selection.text}</blockquote>}
      <Choice id="explain-mode" options={MODES} value={mode} onChange={(m) => { setMode(m); ex.setData(null); }} />
      {mode === "compare" && (
        <div className="space-y-2">
          <Field value={a} onChange={setA} placeholder="First idea" />
          <Field value={b} onChange={setB} placeholder="Second idea" onSubmit={go} />
        </div>
      )}
      {mode === "jargon" && <Field value={term} onChange={setTerm} placeholder={selection ? "One term (or leave empty)" : "A term (or leave empty for this chapter's)"} onSubmit={go} />}
      <Button tone="wax" disabled={!ready || ex.busy} onClick={go}>Make it click</Button>
      <Wait state={ex} steps={["Working from the pages you've read…", "Putting it plainly…"]} />

      {d && !ex.busy && (
        <Reveal show key={d.mode}>
          <div className="space-y-3">
            {d.mode === "steps" && (d.steps ?? []).map((s, i) => (
              <Card key={i} i={i}>
                <Kicker>{`Step ${i + 1}`}</Kicker>
                <p className="font-serif text-[16px] text-ivory">{s.step}</p>
                <p className="mt-1 text-sm text-ivory-3">{s.why}</p>
              </Card>
            ))}
            {d.mode === "code" && (d.lines ?? []).map((l, i) => (
              <Card key={i} i={i}>
                <code className="block font-mono text-xs whitespace-pre-wrap text-ivory">{l.code}</code>
                <p className="mt-1 text-sm text-ivory-2">{l.explanation}</p>
              </Card>
            ))}
            {d.mode === "analogy" && (
              <>
                <Outside>{d.label ?? "Our analogies, not the author's"}</Outside>
                {d.idea && <p className="font-serif text-lg text-ivory">{d.idea}</p>}
                {(d.analogies ?? []).filter((x) => x.analogy).map((x, i) => (
                  <Card key={i} i={i}>
                    <p className="font-serif text-[16px] text-ivory">{x.analogy}</p>
                    {x.maps && <p className="mt-1 text-sm text-ivory-3">{x.maps}</p>}
                  </Card>
                ))}
              </>
            )}
            {d.mode === "compare" && (
              <>
                <div className="grid grid-cols-2 gap-3 border-b border-line pb-2 font-serif text-lg text-ivory">
                  <span>{d.a}</span>
                  <span>{d.b}</span>
                </div>
                {(d.rows ?? []).map((r, i) => (
                  <Arrive key={i} i={i} className="border-b border-line pb-2">
                    <div className="readout">{r.aspect}</div>
                    <div className="grid grid-cols-2 gap-3 text-sm text-ivory-2">
                      <span>{r.a}</span>
                      <span>{r.b}</span>
                    </div>
                  </Arrive>
                ))}
                {d.alike && <p className="text-sm text-ivory-2"><span className="readout mr-2">ALIKE</span>{d.alike}</p>}
                {d.differ && <p className="text-sm text-ivory-2"><span className="readout mr-2">DIFFER</span>{d.differ}</p>}
                {(d.sources ?? []).map((s, i) => <Src key={i} source={s} onJump={onJump} />)}
              </>
            )}
            {d.mode === "jargon" && (d.terms ?? []).map((t, i) => (
              <Card key={i} i={i}>
                <div className="font-serif text-xl text-ivory">{t.term}</div>
                {t.in_book && (
                  <div className="mt-2 space-y-2">
                    <div className="readout">IN THIS BOOK</div>
                    <p className="text-sm text-ivory-2">{t.in_book}</p>
                    <Src source={t.source} onJump={onJump} />
                  </div>
                )}
                {t.general && (
                  <div className="mt-2 space-y-1">
                    <Outside>{t.general_label}</Outside>
                    <p className="text-sm text-ivory-3">{t.general}</p>
                  </div>
                )}
              </Card>
            ))}
            {d.summary && <p className="font-serif text-[15px] text-ivory-2 italic">{d.summary}</p>}
            {d.source && <Src source={d.source} onJump={onJump} />}
          </div>
        </Reveal>
      )}
    </div>
  );
}
