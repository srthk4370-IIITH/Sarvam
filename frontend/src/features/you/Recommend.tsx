import { motion } from "motion/react";
import { Copy, Lock } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { youApi, type Recommendation } from "@/lib/api-you";
import type { FeatureProps } from "../types";
import { Button, Empty, ErrorLine, Field, Ink, Kicker, Outside } from "../kit";
import { target } from "./common";

function Hook({ rec }: { rec: Recommendation }) {
  return (
    <motion.div initial={{ opacity: 0, rotate: -1.5, y: 14 }} animate={{ opacity: 1, rotate: 0, y: 0 }} className="space-y-3 rounded-xl border border-line-2 bg-white/[0.02] p-4">
      <Kicker>A question to carry in</Kicker>
      <p className="font-serif text-xl leading-snug text-ivory">{rec.hook}</p>
      {rec.has_sealed_note && (
        <div className="border-t border-line pt-3">
          <Kicker tone="accent">{`Sealed note from ${rec.from}`}</Kicker>
          {rec.sealed ? (
            <p className="mt-1 flex gap-2 text-sm text-ivory-3"><Lock size={13} className="mt-0.5" /> Opens at the page that answers it.</p>
          ) : (
            <p className="mt-1 font-serif text-lg text-maroon-3 italic">{rec.sealed_note}</p>
          )}
        </div>
      )}
    </motion.div>
  );
}

/** SH4: pass a book on with a hook and a sealed note; or open one a friend sent. */
export default function Recommend(props: FeatureProps) {
  const { bookId, position } = target(props.bookId, props.position);
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [sealed, setSealed] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [got, setGot] = useState<Recommendation | null>(null);
  async function run(p: Promise<Recommendation>, set: (r: Recommendation) => void) {
    setBusy(true);
    setError("");
    try {
      set(await p);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => setCopied("COPIED")).catch(() => setCopied("COULDN'T COPY"));
  return (
    <div className="space-y-4">
      {!bookId ? (
        <Empty>Start a book, and you can pass it on with a question sealed inside.</Empty>
      ) : !rec ? (
        <>
          <Field value={to} onChange={setTo} placeholder="Their name" />
          <Field value={message} onChange={setMessage} multiline placeholder="Why they should read it" />
          <Field value={sealed} onChange={setSealed} multiline placeholder="A note they can open later (optional)" />
          <Button tone="wax" disabled={busy || !message.trim()} onClick={() => void run(youApi.recommend({ book_id: bookId, position, message: message.trim(), sealed_note: sealed.trim() || undefined, to_name: to.trim() || undefined }), setRec)}>Seal the recommendation</Button>
        </>
      ) : (
        <>
          <Hook rec={rec} />
          <div className="flex gap-2">
            <Button tone="wax" onClick={() => { const text = rec.share_text ?? `${rec.title}: ${rec.hook} (${rec.code})`; if (navigator.share) void navigator.share({ text }).catch(() => {}); else void copy(text); }}>Share</Button>
            <Button onClick={() => void copy(rec.code)}><Copy size={13} /> {copied || rec.code}</Button>
          </div>
        </>
      )}
      <div className="space-y-3 border-t border-line pt-4">
        <Kicker>Got a code from a friend?</Kicker>
        <div className="flex gap-2">
          <div className="flex-1"><Field value={code} onChange={(v) => setCode(v.toUpperCase())} placeholder="code" /></div>
          <Button disabled={busy || code.trim().length < 4} onClick={() => void run(youApi.recommendation(code.trim(), 0).then(async (r) => (r.book_id === bookId ? youApi.recommendation(r.code, position) : r)), setGot)}>Open</Button>
        </div>
        {got && (
          <div className="space-y-3">
            <Kicker>{`From ${got.from}`}</Kicker>
            <h3 className="font-serif text-2xl text-ivory">{got.title}</h3>
            {got.author && <p className="text-sm text-ivory-3">{got.author}</p>}
            <p className="font-serif text-lg text-ivory-2 italic">“{got.message}”</p>
            <Hook rec={got} />
            {got.available ? <Button tone="wax" onClick={() => window.location.assign(`/read/${got.book_id}`)}>Open the book</Button> : <Outside>not on this shelf</Outside>}
          </div>
        )}
      </div>
      {busy && <Ink />}
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}
