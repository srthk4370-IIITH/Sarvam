"use client";

/**
 * S4 My rulebook → My edition (PRD 7.5). Suggested feature id: `my_rulebook`.
 *
 * Each rule the author gives (with the author's line) gets the reader's verdict: keep, tweak
 * (rewrite it in their words) or drop: three choices. They can add rules of their own.
 * "My edition" arranges only the reader's kept and rewritten rules onto one page (sarvam-105b may
 * group and title them but never adds or rewrites a rule), exportable as plain text.
 * IKEA effect is honest here: the reader actually writes the edition.
 */

import { Copy, Download, Plus } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { nfApi, type Edition, type Rule, type RuleVerdict } from "@/lib/api-nonfiction";
import { Button, ErrorNote } from "@/components/ui";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { Appear, Choice, CountUp, Empty, Field, Glass, LoadState, Micro, NF, Quote, ScopeSwitch, useJump, useLoad } from "./kit";

export default function Rulebook({ bookId, position, chapter, onJump }: NonfictionBlockProps) {
  const [all, setAll] = useState(false);
  const { data, setData, state, error, reload } = useLoad(() => nfApi.rulebook(bookId, position, all ? null : chapter), [bookId, position, chapter, all]);
  const jump = useJump(bookId, onJump);
  const [own, setOwn] = useState("");
  const [err, setErr] = useState("");
  const [edition, setEdition] = useState<Edition | null>(null);
  const [making, setMaking] = useState(false);

  const setRule = (id: string, patch: Partial<Rule>) =>
    setData((d) => d && { ...d, rules: d.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  const addOwn = async () => {
    setErr("");
    try {
      const r = await nfApi.addRule(bookId, own, position);
      setData((d) => d && { ...d, own: [...d.own, r] });
      setOwn("");
    } catch (e) {
      setErr(errorText(e));
    }
  };

  const make = async () => {
    setMaking(true);
    setErr("");
    try {
      setEdition(await nfApi.makeEdition(bookId, position));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setMaking(false);
    }
  };

  const kept = (data?.rules.filter((r) => r.verdict === "keep" || r.verdict === "tweak").length ?? 0) + (data?.own.length ?? 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <ScopeSwitch all={all} onChange={setAll} />
        <span className="font-mono text-[10px] text-text-3">
          <CountUp value={kept} color={NF.own} /> in your edition
        </span>
      </div>
      <LoadState
        state={state}
        error={error}
        hasData={!!data}
        onRetry={reload}
        what="My rulebook"
        lines={["Finding the rules the author gives…", "Pairing each with the author's line…"]}
      />
      {data && (
        <>
          {!data.rules.length && <Empty>No rules in this part.</Empty>}
          {data.rules.map((r) => <RuleCard key={r.id} r={r} bookId={bookId} onJump={jump} onChange={(p) => setRule(r.id, p)} />)}

          <Glass own className="space-y-2">
            <Micro color={NF.own}>Your own rules</Micro>
            {data.own.map((r) => (
              <p key={r.id} className="text-[13.5px] text-text">— {r.my_words}</p>
            ))}
            <div className="flex gap-2">
              <Field label="A rule of your own" value={own} onChange={setOwn} placeholder="A rule of your own" maxLength={300} />
              <button onClick={() => void addOwn()} disabled={!own.trim()} aria-label="Add rule" className="shrink-0 rounded-lg border border-white/[0.1] px-2 text-text-3 transition hover:text-[#e4572e] disabled:opacity-30">
                <Plus size={14} />
              </button>
            </div>
          </Glass>

          {err && <ErrorNote>{err}</ErrorNote>}
          <Button variant="primary" onClick={make} disabled={making || kept === 0} className="w-full">
            {making ? "Arranging your rules…" : edition ? "Remake my edition" : "Make my edition"}
          </Button>
          {edition && <EditionPage e={edition} bookId={bookId} />}
        </>
      )}
    </div>
  );
}

function RuleCard({ r, bookId, onJump, onChange }: { r: Rule; bookId: string; onJump: (p: number) => void; onChange: (p: Partial<Rule>) => void }) {
  const [words, setWords] = useState(r.my_words);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const save = async (verdict: RuleVerdict, my = words) => {
    setErr("");
    if (verdict === "tweak" && !my.trim()) {
      onChange({ verdict: "tweak" }); // show the field; saved once they write
      return;
    }
    try {
      await nfApi.setVerdict(bookId, r.id, verdict, verdict === "tweak" ? my : "");
      onChange({ verdict, my_words: verdict === "tweak" ? my : "" });
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <Glass className="space-y-2.5">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="block text-left">
        <p className="font-serif text-[1rem] leading-snug text-text">{r.rule}</p>
      </button>
      {open && <Quote evidence={r.evidence} onJump={onJump} />}
      <Choice<RuleVerdict>
        label="Your verdict"
        value={r.verdict === "undecided" ? null : r.verdict}
        onChange={(v) => void save(v)}
        options={[
          { value: "keep", label: "Keep" },
          { value: "tweak", label: "Tweak" },
          { value: "drop", label: "Drop" },
        ]}
      />
      {r.verdict === "tweak" && (
        <Field label="Your version" value={words} onChange={setWords} onBlur={() => words.trim() && void save("tweak", words)} placeholder="Say it your way" maxLength={300} />
      )}
      {err && <ErrorNote>{err}</ErrorNote>}
    </Glass>
  );
}

function EditionPage({ e, bookId }: { e: Edition; bookId: string }) {
  const [copied, setCopied] = useState(false);
  let n = 0;
  return (
    <Appear k={e.made + e.title}>
      <div className="rounded-xl border border-white/[0.12] bg-[#0d0c0b] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        <Micro className="mb-1">My edition · {e.book}</Micro>
        <h3 className="font-serif text-2xl italic leading-tight text-[#e6dfd2]">{e.title}</h3>
        <p className="mt-1 font-mono text-[10px] text-text-3">{e.reader ? `Kept by ${e.reader} · ` : ""}{e.made}</p>
        <div className="mt-4 space-y-4">
          {e.groups.map((g) => (
            <div key={g.heading}>
              <Micro className="mb-1.5">{g.heading}</Micro>
              <ol className="space-y-1.5">
                {g.rules.map((r) => (
                  <li key={r.id} className="flex gap-3 font-serif text-[1rem] leading-snug text-[#e6dfd2]">
                    <span className="w-4 shrink-0 font-mono text-[10px] tabular-nums text-text-3">{++n}</span>
                    <span>
                      {r.text}
                      {r.source !== "book" && <span className="ml-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-[#e4572e]">{r.source === "mine" ? "mine" : "my version"}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
          {!!e.dropped.length && (
            <div>
              <Micro className="mb-1">Left out on purpose</Micro>
              {e.dropped.map((d) => <p key={d} className="text-[12px] text-text-3 line-through decoration-white/20">{d}</p>)}
            </div>
          )}
        </div>
        <div className="mt-5 flex gap-2">
          <a href={nfApi.editionTxtUrl(bookId)} download className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-white/[0.14] px-3 py-1.5 text-[12px] text-text-2 transition hover:text-text">
            <Download size={12} /> Download .txt
          </a>
          <button
            onClick={() => void navigator.clipboard.writeText(e.text).then(() => setCopied(true))}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-white/[0.14] px-3 py-1.5 text-[12px] text-text-2 transition hover:text-text"
          >
            <Copy size={12} /> {copied ? "Copied" : "Copy text"}
          </button>
        </div>
      </div>
    </Appear>
  );
}
