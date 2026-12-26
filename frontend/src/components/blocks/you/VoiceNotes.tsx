"use client";

/**
 * SH3 page-locked voice notes ("margin voices"): leave a spoken note at this page; friends in your
 * circle hear it only when they reach the page, translated into their language (Saaras → Translate
 * → Bulbul). Notes further on show only as a count. Free classics only.
 *
 * Mount in the reader margin / share menu:
 *   <VoiceNotes bookId={id} position={pos} isClassic={book.public} language={profile.talk_language} />
 * The circle code is remembered per book in localStorage.
 */
import { Languages, Lock, Pause, Play, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { fileUrl, playClips, youApi, type Circle, type VoiceNote } from "@/lib/api-you";
import { Alert, Btn, Field, HoldMic, Kicker, Loading, Panel, errorText } from "./kit";

const key = (bookId: string) => `bb:circle:${bookId}`;

export function VoiceNotes({
  bookId,
  position,
  isClassic = true,
  language = "en-IN",
  className,
}: {
  bookId: string;
  position: number;
  isClassic?: boolean;
  language?: string;
  className?: string;
}) {
  const { t } = useT();
  const [circle, setCircle] = useState<string>("");
  const [data, setData] = useState<Circle | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setCircle(localStorage.getItem(key(bookId)) ?? "");
    } catch {}
  }, [bookId]);

  const refresh = (c = circle) => {
    if (!c) return;
    youApi
      .notes(c, position, language)
      .then(setData)
      .catch((e: unknown) => setError(errorText(e)));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => refresh(), [circle, position, language]);

  const remember = (c: string) => {
    setCircle(c);
    try {
      localStorage.setItem(key(bookId), c);
    } catch {}
  };

  async function record(b: Blob) {
    setBusy(true);
    setError(null);
    try {
      const r = await youApi.createNote(bookId, position, b, circle || undefined);
      remember(r.circle);
      refresh(r.circle);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!isClassic) {
    return (
      <Panel kicker={t("notes.kicker")} title={t("notes.title")} className={className}>
        <p className="text-sm text-text-3">{t("notes.classics_only")}</p>
      </Panel>
    );
  }

  return (
    <Panel
      kicker={t("notes.kicker")}
      title={t("notes.title")}
      className={className}
      actions={circle && <span className="flex items-center gap-1.5 font-mono text-[11px] text-text-2"><Users size={12} />{circle}</span>}
    >
      <p className="text-sm leading-relaxed text-text-2">{t("notes.intro")}</p>
      <div className="mt-4 flex items-center gap-4">
        <HoldMic onBlob={(b) => void record(b)} onError={setError} label={t("notes.record")} busy={busy} />
        <span className="text-sm text-text-3">{busy ? <Loading label={t("common.listening")} /> : t("notes.record")}</span>
      </div>

      {data && (
        <div className="mt-5 space-y-2">
          {data.unlocked.map((n) => (
            <NoteRow key={n.id} n={n} circle={data.circle} position={position} language={language} />
          ))}
          {data.waiting_ahead > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/[0.1] px-3 py-2.5 text-xs text-text-3">
              <Lock size={12} /> {t("notes.waiting_ahead", { n: data.waiting_ahead })}
            </div>
          )}
        </div>
      )}

      {!circle && (
        <div className="mt-5 flex items-end gap-2 border-t border-white/[0.06] pt-4">
          <div className="w-44">
            <Field label={t("notes.circle")} value={joinCode} onChange={(v) => setJoinCode(v.toUpperCase())} placeholder={t("notes.circle_placeholder")} maxLength={8} />
          </div>
          <Btn variant="ghost" disabled={joinCode.length < 4} onClick={() => remember(joinCode)}>
            {t("common.next")}
          </Btn>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </Panel>
  );
}

function NoteRow({ n, circle, position, language }: { n: VoiceNote; circle: string; position: number; language: string }) {
  const { t } = useT();
  const [playing, setPlaying] = useState<"orig" | "tr" | null>(null);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  async function original() {
    stop.current();
    if (playing === "orig") return setPlaying(null);
    const url = await fileUrl(n.audio);
    const a = new Audio(url);
    a.onended = () => setPlaying(null);
    void a.play();
    stop.current = () => a.pause();
    setPlaying("orig");
  }
  async function translated() {
    stop.current();
    if (playing === "tr") return setPlaying(null);
    setPlaying("tr");
    const r = await youApi.noteVoice(circle, n.id, position, language);
    stop.current = playClips(r.audios, () => setPlaying(null));
  }

  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <div className="flex items-center justify-between">
        <Kicker>
          {n.name} · p.{n.page + 1}
        </Kicker>
        <div className="flex gap-1">
          <button onClick={() => void original()} className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-text-2 hover:text-glow-2" aria-label={t("notes.listen_original")}>
            {playing === "orig" ? <Pause size={12} /> : <Play size={12} />} {t("notes.listen_original")}
          </button>
          {n.translated && (
            <button onClick={() => void translated()} className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-text-2 hover:text-glow-2" aria-label={t("notes.listen_translated")}>
              {playing === "tr" ? <Pause size={12} /> : <Languages size={12} />} {t("notes.listen_translated")}
            </button>
          )}
        </div>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-text">{n.translated ?? n.text}</p>
      {n.translated && <p className="mt-1 text-xs text-text-3">{n.text}</p>}
    </div>
  );
}
