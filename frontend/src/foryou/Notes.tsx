import { Loading } from "@/ui/Slow";
import { motion } from "motion/react";
import { Feather, Mail, Mic, Pin, Play, Square } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { forYouApi, loadError, type NotesBook } from "@/lib/api-foryou";
import { readingApi } from "@/lib/api-reading";
import { t, useT } from "@/i18n";
import { ErrorLine, spring } from "@/ui/kit";
import { playClip, stopClip } from "./audio";

/** Pins, sealed guesses, journal and voice notes, book by book. */
export function Notes() {
  useT();
  const [books, setBooks] = useState<NotesBook[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    setErr("");
    forYouApi.notes().then((r) => setBooks(r.books ?? [])).catch((e) => setErr(loadError(e, "Your notes didn't load.")));
  }, []);
  useEffect(() => {
    load();
    return stopClip;
  }, [load]);
  const full = books?.filter((b) => b.pins?.length || b.guesses?.length || b.journal?.length || b.voice_notes?.length);

  return (
    <section className="mt-14">
      <div className="readout text-maroon-3">{t("notes.kicker", "IN YOUR OWN WORDS")}</div>
      <h2 className="mt-2 font-serif text-4xl text-ivory">{t("notes.title", "Your notes and voice")}</h2>
      {err && <div className="mt-6"><ErrorLine onRetry={load}>{err}</ErrorLine></div>}
      {!books && !err && <div className="mt-6"><Loading /></div>}
      {full && !full.length && <p className="mt-6 font-serif text-xl text-ivory-3 italic">{t("notes.empty", "Pin a question, make a prediction or speak a note while you read; it waits here.")}</p>}
      <div className="mt-6 space-y-5">
        {full?.map((b, i) => (
          <motion.div key={`${b.book_id}:${b.work?.work_id}`} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ ...spring, delay: (i % 4) * 0.05 }} className="rounded-2xl border border-line bg-room-2/70 p-6">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-serif text-2xl text-ivory">{b.work?.title ?? "A book"}</h3>
              <Link to={`/read/${b.book_id}`} className="readout hover:text-ivory">{t("notes.open", "OPEN")}</Link>
            </div>
            <ul className="mt-4 space-y-3">
              {b.pins?.map((p) => (
                <Row key={p.id} icon={<Pin size={13} />} tag={p.answered ? t("notes.pinned_answered", "PINNED · ANSWERED") : t("notes.pinned", "PINNED")} book={b.book_id} at={p.answer_position ?? p.position}>
                  {p.question}
                </Row>
              ))}
              {b.guesses?.map((g) => (
                <Row key={g.id} icon={<Mail size={13} />} tag={g.status === "sealed" ? t("notes.sealed", "SEALED GUESS") : g.correct ? t("feed.called", "YOU CALLED IT") : t("notes.opened", "OPENED GUESS")} book={b.book_id} at={g.position}>
                  {g.question}
                  <span className="block text-ivory italic">{t("feed.you_said", "You said:")} “{g.guess}”</span>
                  {g.status === "opened" && g.outcome && <span className="block">{g.outcome}</span>}
                </Row>
              ))}
              {b.journal?.map((j) => (
                <Row key={j.id} icon={<Feather size={13} />} tag={`JOURNAL · CH ${j.chapter}`} book={b.book_id} at={j.position}>
                  {j.text || j.transcript}
                  {j.has_audio && <Voice src={readingApi.journalAudioUrl(b.book_id, j.id)} />}
                </Row>
              ))}
              {b.voice_notes?.map((v) => (
                <Row key={v.id} icon={<Mic size={13} />} tag={v.chapter != null ? `VOICE NOTE · CH ${v.chapter}` : "VOICE NOTE"} book={b.book_id}>
                  {v.transcript || v.text}
                  {v.audio_url && <Voice src={v.audio_url} />}
                </Row>
              ))}
            </ul>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function Row({ icon, tag, book, at, children }: { icon: ReactNode; tag: string; book: string; at?: number; children: ReactNode }) {
  return (
    <li className="flex gap-3 border-t border-line pt-3">
      <span className="mt-1 text-maroon-3">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="readout flex justify-between gap-3 text-[9px]">
          <span>{tag}</span>
          {at != null && <Link to={`/read/${book}?at=${at}`} className="hover:text-ivory">{t("notes.see_page", "SEE THE PAGE")}</Link>}
        </div>
        <div className="mt-1 font-serif text-[17px] leading-snug text-ivory-2">{children}</div>
      </div>
    </li>
  );
}

function Voice({ src }: { src: string }) {
  const [on, setOn] = useState(false);
  const [err, setErr] = useState("");
  return (
    <span className="mt-1.5 flex items-center gap-2">
      <button
        onClick={() => {
          if (on) return (stopClip(), setOn(false));
          setErr("");
          setOn(true);
          // another clip taking over pauses this one silently, so reset when it ends or fails
          playClip(src, () => setOn(false)).catch((e) => {
            setOn(false);
            setErr(loadError(e, "Couldn't play it."));
          });
        }}
        className="readout inline-flex items-center gap-1.5 rounded-full border border-line-2 px-3 py-1 text-maroon-3 hover:border-maroon-3"
      >
        {on ? <Square size={10} /> : <Play size={10} />} {on ? "STOP" : "PLAY"}
      </button>
      {err && <span className="text-xs text-ivory-3">{err}</span>}
    </span>
  );
}
