"use client";

/**
 * S2 Research behind it (PRD 7.5, P2). Suggested feature id: `research_behind`.
 *
 * Honest version of the open question in PRD 14: no citations, ever. For each testable claim
 * (with the author's own line) we show a GENERAL evidence statement written by sarvam-105b,
 * a verdict whose probabilities come from Sarvam Prism, and a confidence that drops to "low"
 * whenever the two disagree or Prism is unsure. Labelled as model knowledge, not a source.
 */

import { useState } from "react";
import { nfApi, type Claim, type Verdict } from "@/lib/api-nonfiction";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { Empty, Glass, LoadState, Micro, OutsideBadge, Quote, ScopeSwitch, useJump, useLoad } from "./kit";

const V: Record<Verdict, { label: string; color: string }> = {
  supports: { label: "Research broadly supports", color: "#6cc9b0" },
  mixed: { label: "Research is mixed", color: "#d9b56f" },
  contradicts: { label: "Research mostly disagrees", color: "#d98a6a" },
  untested: { label: "Not really tested", color: "#8a8794" },
};
const ORDER: Verdict[] = ["supports", "mixed", "contradicts", "untested"];

export default function ResearchBehind({ bookId, position, chapter, onJump }: NonfictionBlockProps) {
  const [all, setAll] = useState(false);
  const { data, state, error, reload } = useLoad(() => nfApi.research(bookId, position, all ? null : chapter), [bookId, position, chapter, all]);
  const jump = useJump(bookId, onJump);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <ScopeSwitch all={all} onChange={setAll} />
        <OutsideBadge text="Model knowledge" />
      </div>
      <LoadState
        state={state}
        error={error}
        hasData={!!data}
        onRetry={reload}
        what="Research behind it"
        lines={["Finding claims research could test…", "Asking what research generally suggests…", "Letting Prism weigh each verdict…"]}
      />
      {data && (
        <>
          <p className="rounded-lg border border-dashed border-white/[0.12] px-3 py-2 text-[11.5px] leading-snug text-text-3">{data.note}</p>
          {!data.claims.length && <Empty>No testable claims in this part. Moral and spiritual teachings aren&apos;t checked against research.</Empty>}
          {data.claims.map((c) => <ClaimCard key={c.id} c={c} onJump={jump} />)}
        </>
      )}
    </div>
  );
}

function ClaimCard({ c, onJump }: { c: Claim; onJump: (p: number) => void }) {
  const [open, setOpen] = useState(false);
  const v = c.verdict ? V[c.verdict] : null;
  const probs = c.probabilities ?? {};
  const hasProbs = Object.keys(probs).length > 0;
  return (
    <Glass className="space-y-3">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="block text-left">
        <Micro className="mb-1">The book claims</Micro>
        <p className="font-serif text-[1rem] leading-snug text-text">{c.claim}</p>
      </button>
      {open && <Quote evidence={c.evidence} onJump={onJump} />}
      {v && (
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: v.color }}>{v.label}</span>
          <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-text-3">{c.confidence} confidence</span>
        </div>
      )}
      {hasProbs && (
        <div>
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.05]" role="img" aria-label="Prism probabilities">
            {ORDER.map((k) => (
              <div key={k} style={{ width: `${(probs[k] ?? 0) * 100}%`, background: V[k].color, opacity: k === c.verdict ? 0.95 : 0.35 }} />
            ))}
          </div>
          <div className="mt-1 flex justify-between font-mono text-[8.5px] text-text-3">
            {ORDER.map((k) => (
              <span key={k}>{k} {Math.round((probs[k] ?? 0) * 100)}%</span>
            ))}
          </div>
        </div>
      )}
      {c.statement && <p className="text-[13px] leading-relaxed text-text-2">{c.statement}</p>}
    </Glass>
  );
}
