import { motion } from "motion/react";
import { Lock } from "lucide-react";
import { useState } from "react";
import { social } from "@/lib/api-social";
import { local } from "@/lib/local";
import { errorText } from "@/lib/api";
import { youApi, type Recommendation } from "@/lib/api-you";
import type { FeatureProps } from "../types";
import { Button, Empty, ErrorLine, Field, Ink, Kicker, Outside, useLoad } from "../kit";
import { Select, target } from "./common";
import { FromFriends, SendToFriends, shareApi } from "./friends";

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

/** SH4: gift a sealed line with a hook question; or open one a friend sent. */
export default function Recommend(props: FeatureProps) {
  const here = target(props.bookId, props.position);
  const shelf = useLoad(() => youApi.stats().then((s) => s.books).catch(() => []), []);
  const friends = useLoad(() => social.friends().then((d) => d.friends.map((f) => f.handle ?? "").filter(Boolean)).catch(() => [] as string[]), []);
  const [picked, setPicked] = useState("");
  const [to, setTo] = useState("");
  const bookId = picked || here.bookId || shelf.data?.[0]?.book_id || "";
  const position = bookId === here.bookId ? here.position : (local.spot(bookId)?.position ?? 0);
  const [message, setMessage] = useState("");
  const [sealed, setSealed] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
  return (
    <div className="space-y-4">
      {!bookId ? (
        <Empty>Start a book, and you can gift a sealed line from it.</Empty>
      ) : !rec ? (
        <>
          {shelf.data && shelf.data.length > 0 && <Select label="Which book" value={bookId} onChange={setPicked} options={shelf.data.map((b) => ({ id: b.book_id, label: b.title }))} />}
          {friends.data && friends.data.length > 0 ? (
            <Select label="Who it is for" value={to} onChange={setTo} options={[{ id: "", label: "Choose after sealing" }, ...friends.data.map((h) => ({ id: h, label: `@${h}` }))]} />
          ) : (
            friends.data && <p className="text-sm text-ivory-3">Add a friend in Community to pick who it is for.</p>
          )}
          <Field value={message} onChange={setMessage} multiline placeholder="Why they should read it" />
          <Field value={sealed} onChange={setSealed} multiline placeholder="A line or note they open when they reach it (optional)" />
          <Button tone="wax" disabled={busy || !message.trim()} onClick={() => void run(youApi.recommend({ book_id: bookId, position, message: message.trim(), sealed_note: sealed.trim() || undefined }), (r) => {
            setRec(r);
            if (to) shareApi.share("gift", r.code, [to]).catch((e) => { setTo(""); setError(errorText(e)); });
          })}>{to ? `Seal and send to @${to}` : "Seal the gift"}</Button>
        </>
      ) : (
        <>
          <Hook rec={rec} />
          {to ? <p className="text-sm text-ivory-2">Sent to @{to}.</p> : <SendToFriends kind="gift" code={rec.code} label="Give it to" />}
        </>
      )}
      <div className="space-y-3 border-t border-line pt-4">
        <FromFriends kind="gift" verb="A gift" onOpen={(x) => void run(youApi.recommendation(x.code, x.book_id === bookId ? position : 0), setGot)} />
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
