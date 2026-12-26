"use client";

/**
 * A1 + I1 explainers on request: step by step, code/calculation explained, compare two concepts,
 * analogies (labelled as ours, not the author's) and the jargon explainer (book's sense vs general sense).
 */

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { studyApi, type ExplainMode, type Explanation } from "@/lib/api-study";
import { Button, Segmented } from "@/components/ui";
import { Failure, Outside, Panel, Reveal, SourceChip, Thinking, useAsync, type StudyProps } from "./kit";

const MODES: { value: ExplainMode; label: string; hint: string }[] = [
  { value: "steps", label: "Step by step", hint: "Break the passage into steps" },
  { value: "code", label: "Line by line", hint: "Code, calculations or procedures explained" },
  { value: "compare", label: "Compare", hint: "Two concepts side by side" },
  { value: "analogy", label: "Analogy", hint: "Everyday analogies (ours, not the author's)" },
  { value: "jargon", label: "Terms", hint: "Hard terms: the book's sense and the general sense" },
];

export function Explainer({
  bookId,
  position,
  chapter,
  language = "en-IN",
  onJump,
  selectedText,
  initialMode = "steps",
  modes,
}: StudyProps & { selectedText?: string; initialMode?: ExplainMode; modes?: ExplainMode[] }) {
  const [mode, setMode] = useState<ExplainMode>(initialMode);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [term, setTerm] = useState("");
  const ex = useAsync<Explanation>();
  const allowed = MODES.filter((m) => !modes || modes.includes(m.value));

  function go() {
    void ex.run(() =>
      studyApi.explain(bookId, {
        position,
        mode,
        chapter,
        language,
        text: selectedText || undefined,
        term: mode === "compare" ? a : mode === "jargon" ? term || undefined : undefined,
        other: mode === "compare" ? b : undefined,
      }),
    );
  }

  const ready = mode === "compare" ? a.trim() && b.trim() : true;
  const d = ex.data;
  return (
    <Panel kicker="Explain · on request" title="Make it click">
      <Segmented label="Explain mode" value={mode} options={allowed} onChange={(m) => { setMode(m); ex.setData(null); }} />
      {selectedText && mode !== "compare" && (
        <blockquote className="mt-4 border-l border-[#e4572e]/60 pl-3 font-serif text-[15px] text-text-2 italic line-clamp-4">{selectedText}</blockquote>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {mode === "compare" && (
          <>
            <Field value={a} onChange={setA} placeholder="First concept" />
            <span className="font-mono text-xs text-text-3">vs</span>
            <Field value={b} onChange={setB} placeholder="Second concept" />
          </>
        )}
        {mode === "jargon" && <Field value={term} onChange={setTerm} placeholder="A term (or leave empty for this chapter's)" wide />}
        <Button variant="primary" disabled={!ready || ex.busy} onClick={go}>
          Explain <ArrowRight size={14} />
        </Button>
      </div>
      {ex.busy && <Thinking label="Working from the pages you've read" />}
      <Failure error={ex.error} onRetry={ex.retry} />
      {d && !ex.busy && (
        <Reveal k={d.mode}>
          <div className="mt-5">
            {d.mode === "steps" && (
              <ol className="relative space-y-4 border-l border-line pl-5">
                {(d.steps ?? []).map((s, i) => (
                  <li key={i} className="relative">
                    <span className="absolute top-1 -left-[25px] grid h-[9px] w-[9px] place-items-center rounded-full border border-line-2 bg-ink" aria-hidden />
                    <div className="label mb-0.5">Step {i + 1}</div>
                    <p className="text-[15px] text-text">{s.step}</p>
                    <p className="mt-0.5 text-sm text-text-3">{s.why}</p>
                  </li>
                ))}
                {d.summary && <li className="font-serif text-text-2 italic">{d.summary}</li>}
              </ol>
            )}
            {d.mode === "code" && (
              <div className="space-y-3">
                {(d.lines ?? []).map((l, i) => (
                  <div key={i} className="grid gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-4">
                    <code className="rounded-md bg-surface px-2 py-1 font-mono text-[12.5px] text-text">{l.code}</code>
                    <p className="text-sm text-text-2">{l.explanation}</p>
                  </div>
                ))}
                {d.summary && <p className="font-serif text-text-2 italic">{d.summary}</p>}
              </div>
            )}
            {d.mode === "analogy" && (
              <div className="space-y-3">
                <Outside>{d.label ?? "Our analogies, not the author's"}</Outside>
                {d.idea && <p className="font-serif text-lg text-text">{d.idea}</p>}
                {(d.analogies ?? []).filter((x) => x.analogy).map((x, i) => (
                  <div key={i} className="rounded-xl border border-line p-3">
                    <p className="text-[15px] text-text">{x.analogy}</p>
                    {x.maps && <p className="mt-1 font-mono text-[11px] text-text-3">{x.maps}</p>}
                  </div>
                ))}
              </div>
            )}
            {d.mode === "compare" && (
              <div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="label">
                        <th className="py-2 pr-3 font-normal">Aspect</th>
                        <th className="py-2 pr-3 font-normal text-people">{d.a}</th>
                        <th className="py-2 font-normal text-places">{d.b}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(d.rows ?? []).map((r, i) => (
                        <tr key={i} className="align-top">
                          <td className="py-2 pr-3 font-mono text-[11px] text-text-3 uppercase">{r.aspect}</td>
                          <td className="py-2 pr-3 text-text-2">{r.a}</td>
                          <td className="py-2 text-text-2">{r.b}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {d.alike && <Note label="Alike">{d.alike}</Note>}
                  {d.differ && <Note label="Differ">{d.differ}</Note>}
                </div>
                {(d.sources ?? []).map((s, i) => (
                  <SourceChip key={i} source={s} onJump={onJump} compact />
                ))}
              </div>
            )}
            {d.mode === "jargon" && (
              <dl className="divide-y divide-line">
                {(d.terms ?? []).map((t, i) => (
                  <div key={i} className="py-3">
                    <dt className="font-serif text-lg text-text">{t.term}</dt>
                    {t.in_book && (
                      <dd className="mt-1 text-sm text-text-2">
                        <span className="label mr-2 text-text-2">In this book</span>
                        {t.in_book}
                        <SourceChip source={t.source} onJump={onJump} compact />
                      </dd>
                    )}
                    {t.general && (
                      <dd className="mt-2 text-sm text-text-3">
                        <Outside>{t.general_label}</Outside> <span className="ml-1">{t.general}</span>
                      </dd>
                    )}
                  </div>
                ))}
              </dl>
            )}
            {d.source && <SourceChip source={d.source} onJump={onJump} compact />}
          </div>
        </Reveal>
      )}
    </Panel>
  );
}

function Field({ value, onChange, placeholder, wide }: { value: string; onChange: (v: string) => void; placeholder: string; wide?: boolean }) {
  return (
    <input
      value={value}
      aria-label={placeholder}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${wide ? "min-w-0 flex-1" : "w-40"} border-b border-line-2 bg-transparent py-1.5 font-serif text-[16px] text-text placeholder:text-text-3 focus:border-[#e4572e]/60 focus:outline-none`}
    />
  );
}

function Note({ label, children }: { label: string; children: string }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="label mb-1">{label}</div>
      <p className="text-sm text-text-2">{children}</p>
    </div>
  );
}
