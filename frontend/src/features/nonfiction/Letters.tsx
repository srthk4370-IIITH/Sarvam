import { motion } from "motion/react";
import { Lock, MailOpen } from "lucide-react";
import { useState } from "react";
import { nfApi, type Letter } from "@/lib/api-nonfiction";
import { errorText } from "@/lib/api";
import type { FeatureProps } from "../types";
import { Button, Card, Empty, ErrorLine, Field, Kicker, Loaded, Reveal, useLoad } from "../kit";
import { chapterName } from "./bits";

export default function Letters({ bookId, position, language }: FeatureProps) {
  const state = useLoad(() => nfApi.letters(bookId, position), [bookId, position]);
  const [writing, setWriting] = useState(false);
  const replaced = (l: Letter) => state.setData((d) => d && d.map((x) => (x.id === l.id ? l : x)));
  return (
    <div className="space-y-3">
      {writing ? (
        <Card tone="yours">
          <Kicker tone="accent">Your letter · sealed until the last page</Kicker>
          <div className="mt-2"><LetterComposer bookId={bookId} position={position} who="them" onSent={() => { setWriting(false); state.reload(); }} /></div>
        </Card>
      ) : (
        <Button onClick={() => setWriting(true)}>Write a letter from this moment</Button>
      )}
      <Loaded state={state} label="fetching your letters…">
        {(letters) =>
          letters.length ? (
            <>{[...letters].reverse().map((l, i) => <LetterCard key={l.id} i={i} l={l} bookId={bookId} position={position} language={language} onReply={replaced} />)}</>
          ) : (
            <Empty>No letters yet. Write one when a moment moves you; the reply comes when you finish.</Empty>
          )
        }
      </Loaded>
    </div>
  );
}

export function LetterComposer({ bookId, position, decisionId, who, onSent }: { bookId: string; position: number; decisionId?: string; who: string; onSent?: () => void }) {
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
  if (sent) return <Reveal show><p className="font-serif text-[15px] text-ivory-2 italic">Sealed and kept. The reply comes when you reach the last page.</p></Reveal>;
  return (
    <div className="space-y-2">
      <Field multiline value={text} onChange={(v) => setText(v.slice(0, 3000))} placeholder={who === "them" ? "Dear …" : `Dear ${who}, …`} />
      {err && <ErrorLine onRetry={send}>{err}</ErrorLine>}
      <Button tone="wax" onClick={send} disabled={busy || text.trim().length < 5}>{busy ? "Sealing…" : "Seal the letter"}</Button>
    </div>
  );
}

function LetterCard({ l, i, bookId, position, language, onReply }: { l: Letter; i: number; bookId: string; position: number; language: string; onReply: (l: Letter) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pct = Math.min(1, Math.max(0, 1 - (l.opens_at - position) / Math.max(l.opens_at - l.position, 1)));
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
    <Card i={i} tone="yours">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Kicker>{`Written at · ${chapterName(l.moment, l.chapter)}`}</Kicker>
          {l.status === "sealed" ? <Lock size={12} className="text-ivory-3" /> : <MailOpen size={12} className="text-maroon-3" />}
        </div>
        <p className="font-serif text-[15px] leading-relaxed whitespace-pre-line text-ivory">{l.text}</p>
        {l.status === "sealed" && (
          <>
            <div className="h-px bg-line-2"><motion.div className="h-px bg-maroon-3" initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.9 }} /></div>
            <p className="readout">The reply arrives on the last page.</p>
          </>
        )}
        {l.status === "ready" && <Button tone="wax" onClick={open} disabled={busy}>{busy ? "They're writing back…" : "Open the reply"}</Button>}
        {l.reply && (
          <Reveal show>
            <div className="border-t border-line pt-3">
              <p className="font-serif text-[16px] leading-relaxed whitespace-pre-line text-ivory-2">{l.reply}</p>
              <p className="readout mt-2">Written in their voice from the book's record, not their real words</p>
            </div>
          </Reveal>
        )}
        {err && <ErrorLine onRetry={open}>{err}</ErrorLine>}
      </div>
    </Card>
  );
}
