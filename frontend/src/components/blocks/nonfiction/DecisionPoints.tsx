"use client";

/**
 * B4 Decision points + agreement ledger (PRD 7.4, P0). Feature id: `decision_points`.
 *
 * A decision opens only when the reader has read its setup but not yet what the person did
 * (at the latest, the page before the outcome: a breath mark). The reader picks one of at most
 * three options, optionally says why, and it is sealed. When they reach the outcome page the
 * choice is revealed next to what the person actually did, with the book's own line, and the
 * ledger counts "You and Franklin chose alike 6 of 11". Meaning over score: no points, no grade.
 * From an open decision the reader can also write the person a letter (B6), answered on the last page.
 */

import { AnimatePresence, motion } from "motion/react";
import { Check, Lock, Mail } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { nfApi, type DecisionPublic } from "@/lib/api-nonfiction";
import { Button, ErrorNote, cx, ease } from "@/components/ui";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { Appear, BookBadge, CountUp, Empty, Field, Glass, LoadState, Micro, NF, Quote, useJump, useLoad } from "./kit";

export default function DecisionPoints({ bookId, position, onJump }: NonfictionBlockProps) {
  const { data, state, error, reload } = useLoad(() => nfApi.decisions(bookId, position), [bookId, position]);
  const jump = useJump(bookId, onJump);
  const short = data ? (data.subject === "the author" ? "the author" : data.subject.split(" ").slice(-1)[0]) : "";

  return (
    <div className="space-y-4">
      <LoadState
        state={state}
        error={error}
        hasData={!!data}
        onRetry={reload}
        what="Decision points"
        lines={["Looking for choices in what you've read…", "Hiding what they actually did…", "Checking the outcome is really in the text…"]}
      />
      {data && (
        <>
          <Ledger alike={data.ledger.alike} total={data.ledger.total} who={short} />

          {data.open.map((d) => (
            <OpenDecision key={d.id} d={d} bookId={bookId} position={position} who={short} onSealed={reload} />
          ))}

          {!!data.sealed.length && (
            <div className="space-y-2">
              <Micro>Sealed · read on to see</Micro>
              {data.sealed.map((d) => (
                <Glass key={d.id} own className="py-3">
                  <div className="flex items-start gap-3">
                    <Lock size={13} className="mt-0.5 shrink-0 text-[#e4572e]" />
                    <div className="min-w-0">
                      <p className="text-[13px] leading-snug text-text-2">{d.situation}</p>
                      <p className="mt-1 text-[13px] text-[#ffb39e]">You chose: {d.options[d.your_choice]}</p>
                    </div>
                  </div>
                </Glass>
              ))}
            </div>
          )}

          {!!data.revealed.length && (
            <div className="space-y-2">
              <Micro>Revealed</Micro>
              {[...data.revealed].reverse().map((d) => (
                <Glass key={d.id}>
                  <p className="text-[13px] leading-snug text-text-2">{d.situation}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[#e4572e]/30 bg-[#e4572e]/[0.06] p-2">
                      <Micro color={NF.own}>You</Micro>
                      <p className="text-[12.5px] leading-snug text-text">{d.options[d.your_choice]}</p>
                    </div>
                    <div className="rounded-lg border border-white/[0.1] p-2">
                      <Micro>{short}</Micro>
                      <p className="text-[12.5px] leading-snug text-text">{d.options[d.chosen]}</p>
                    </div>
                  </div>
                  <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">
                    {d.agree ? "You chose alike" : "You chose differently"}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-text-2">
                    {d.what_they_did}
                    {d.why && <span className="text-text-3"> {d.why}</span>}
                  </p>
                  <Quote evidence={d.outcome} onJump={jump} className="mt-3" />
                  {d.your_reason && <p className="mt-2 text-xs text-text-3">Your reason then: “{d.your_reason}”</p>}
                </Glass>
              ))}
            </div>
          )}

          {!data.open.length && !data.sealed.length && !data.revealed.length && (
            <Empty>No decision points yet. They appear at the moment a choice comes up, before you read what happened.</Empty>
          )}
          {data.ledger.passed > 0 && (
            <p className="text-center font-mono text-[10px] text-text-3">
              {data.ledger.passed} earlier {data.ledger.passed === 1 ? "choice" : "choices"} passed before you saw {data.ledger.passed === 1 ? "it" : "them"} (not counted)
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Ledger({ alike, total, who }: { alike: number; total: number; who: string }) {
  return (
    <Glass own className="flex items-center justify-between gap-3">
      <div>
        <Micro color={NF.own}>Agreement ledger</Micro>
        <p className="mt-1 text-sm text-text-2">
          {total ? (
            <>
              You and {who} chose alike <CountUp value={alike} color={NF.own} /> of <span className="font-mono">{total}</span>
            </>
          ) : (
            "Your choices next to theirs, as you go."
          )}
        </p>
      </div>
      <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" aria-hidden>
        <circle cx={32} cy={32} r={26} fill="none" stroke={NF.line} strokeWidth={3} />
        {total > 0 && (
          <motion.circle
            cx={32}
            cy={32}
            r={26}
            fill="none"
            stroke={NF.own}
            strokeWidth={3}
            strokeLinecap="round"
            transform="rotate(-90 32 32)"
            strokeDasharray={2 * Math.PI * 26}
            initial={{ strokeDashoffset: 2 * Math.PI * 26 }}
            animate={{ strokeDashoffset: 2 * Math.PI * 26 * (1 - alike / total) }}
            transition={{ duration: 0.9, ease }}
          />
        )}
      </svg>
    </Glass>
  );
}

function OpenDecision({ d, bookId, position, who, onSealed }: { d: DecisionPublic; bookId: string; position: number; who: string; onSealed: () => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [letter, setLetter] = useState(false);

  const seal = async () => {
    if (pick === null) return;
    setBusy(true);
    setErr("");
    try {
      await nfApi.choose(bookId, d.id, pick, position, reason);
      onSealed();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Glass className="space-y-3">
      <div className="flex items-center justify-between">
        <Micro>What would you do?</Micro>
        <BookBadge text="Before you read on" />
      </div>
      <p className="font-serif text-[1.02rem] leading-relaxed text-text">{d.situation}</p>
      <div role="radiogroup" aria-label="Your choice" className="space-y-1.5">
        {d.options.slice(0, 3).map((o, i) => (
          <button
            key={i}
            role="radio"
            aria-checked={pick === i}
            onClick={() => setPick(i)}
            className={cx(
              "flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left text-[13px] leading-snug transition",
              pick === i ? "border-[#e4572e]/60 bg-[#e4572e]/10 text-text" : "border-white/[0.08] text-text-2 hover:border-white/20",
            )}
          >
            <span className={cx("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border", pick === i ? "border-[#e4572e] bg-[#e4572e]" : "border-white/25")}>
              {pick === i && <Check size={10} className="text-black" />}
            </span>
            {o}
          </button>
        ))}
      </div>
      <AnimatePresence>
        {pick !== null && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-2 overflow-hidden">
            <Field label="Why (optional)" value={reason} onChange={setReason} placeholder="Why? (optional, one line)" maxLength={500} />
            <Button variant="primary" onClick={seal} disabled={busy} className="w-full">
              <Lock size={13} /> {busy ? "Sealing…" : "Seal my choice"}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
      {err && <ErrorNote>{err}</ErrorNote>}
      <button onClick={() => setLetter((v) => !v)} className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3 hover:text-text-2">
        <Mail size={11} /> {letter ? "Close letter" : `Write ${who} a letter about this`}
      </button>
      {letter && <LetterComposer bookId={bookId} position={position} decisionId={d.id} who={who} />}
    </Glass>
  );
}

/** B6, inline: the letter is kept sealed; the reply comes on the last page. */
export function LetterComposer({ bookId, position, decisionId, who, onSent }: { bookId: string; position: number; decisionId?: string | null; who: string; onSent?: () => void }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const send = async () => {
    setBusy(true);
    setErr("");
    try {
      await nfApi.writeLetter(bookId, text, position, decisionId);
      setSent(true);
      onSent?.();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (sent)
    return (
      <Appear>
        <p className="rounded-lg border border-[#e4572e]/30 bg-[#e4572e]/[0.06] px-3 py-2 text-[13px] text-text-2">
          Sealed and kept. The reply comes when you reach the last page.
        </p>
      </Appear>
    );
  return (
    <div className="space-y-2">
      <Field label={`Letter to ${who}`} rows={4} value={text} onChange={setText} maxLength={3000} placeholder={who === "them" ? "Dear …" : `Dear ${who}, …`} />
      {err && <ErrorNote>{err}</ErrorNote>}
      <Button onClick={send} disabled={busy || text.trim().length < 5} className="w-full">
        <Mail size={13} /> {busy ? "Sealing…" : "Seal the letter"}
      </Button>
    </div>
  );
}
