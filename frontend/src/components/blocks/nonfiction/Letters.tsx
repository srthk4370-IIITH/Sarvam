"use client";

/**
 * B6 Letters across time (PRD 7.4, P2). Suggested feature id: `letters_across_time`.
 *
 * The reader writes to the person at any moment (or from a decision point). Letters stay sealed
 * and the replies arrive on the last page, in the person's voice, grounded in the book's record
 * of their life: an open loop only finishing the book closes (resumption urge, peak-end).
 */

import { Lock, MailOpen } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { nfApi, type Letter } from "@/lib/api-nonfiction";
import { Button, ErrorNote, cx } from "@/components/ui";
import { LetterComposer } from "./DecisionPoints";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { Appear, Empty, Glass, LoadState, Micro, NF, useLoad } from "./kit";

export default function Letters({ bookId, position, language }: NonfictionBlockProps) {
  const { data, setData, state, error, reload } = useLoad(() => nfApi.letters(bookId, position), [bookId, position]);
  const [writing, setWriting] = useState(false);

  const replaced = (l: Letter) => setData((d) => (d ? d.map((x) => (x.id === l.id ? l : x)) : d));

  return (
    <div className="space-y-4">
      <LoadState state={state} error={error} hasData={!!data} onRetry={reload} what="Letters" lines={["Fetching your letters…"]} />
      {data && (
        <>
          {!writing ? (
            <Button onClick={() => setWriting(true)} className="w-full">
              Write a letter from this moment
            </Button>
          ) : (
            <Glass own>
              <Micro color={NF.own} className="mb-2">Your letter · sealed until the last page</Micro>
              <LetterComposer bookId={bookId} position={position} who="them" onSent={() => { setWriting(false); reload(); }} />
            </Glass>
          )}
          {!data.length && <Empty>No letters yet. Write one when a moment moves you; the reply comes when you finish.</Empty>}
          {[...data].reverse().map((l) => (
            <LetterCard key={l.id} l={l} bookId={bookId} position={position} language={language} onReply={replaced} />
          ))}
        </>
      )}
    </div>
  );
}

function LetterCard({ l, bookId, position, language, onReply }: { l: Letter; bookId: string; position: number; language: string; onReply: (l: Letter) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const left = Math.max(l.opens_at - position, 0);
  const total = Math.max(l.opens_at - l.position, 1);
  const pct = Math.min(1, 1 - left / total);

  const open = async () => {
    setBusy(true);
    setErr("");
    try {
      onReply(await nfApi.replyLetter(bookId, l.id, position, language));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Glass className="space-y-3">
      <div className="flex items-center justify-between">
        <Micro>Written at · {l.moment.replace(/^Chapter\s+[IVXLC\d]+\.\s*/i, "")}</Micro>
        {l.status === "sealed" ? <Lock size={12} className="text-[#e4572e]" /> : <MailOpen size={12} className="text-text-2" />}
      </div>
      <p className="whitespace-pre-line rounded-lg border border-[#e4572e]/20 bg-[#e4572e]/[0.04] px-3 py-2 text-[13px] leading-relaxed text-text-2">{l.text}</p>
      {l.status === "sealed" && (
        <div>
          <div className="h-px w-full bg-white/[0.08]">
            <div className="h-px bg-[#e4572e]" style={{ width: `${pct * 100}%` }} />
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-text-3">The reply arrives on the last page.</p>
        </div>
      )}
      {l.status === "ready" && (
        <Button variant="primary" onClick={open} disabled={busy} className="w-full">
          {busy ? "They're writing back…" : "Open the reply"}
        </Button>
      )}
      {l.reply && (
        <Appear>
          <div className="border-l border-white/[0.14] pl-3">
            <p className={cx("whitespace-pre-line font-serif text-[1rem] leading-relaxed text-text")}>{l.reply}</p>
            <p className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-text-3">Written in their voice from the book&apos;s record, not their real words</p>
          </div>
        </Appear>
      )}
      {err && <ErrorNote>{err}</ErrorNote>}
    </Glass>
  );
}
