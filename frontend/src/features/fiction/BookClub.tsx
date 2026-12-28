import { motion } from "motion/react";
import { MessagesSquare, Pause, Play, Send } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type BookClub as Club, type ClubTurn } from "@/lib/api-fiction";
import { Mic } from "@/reader/Mic";
import { Block, Button, Empty, ErrorLine, Field, Ink, Kicker, spring } from "../kit";
import type { FeatureProps } from "../types";
import { Speaking, useVoice } from "./shared";

const WHO: Record<ClubTurn["who"], { name: string; tag: string }> = {
  fan: { name: "The fan", tag: "loves it" },
  critic: { name: "The critic", tag: "pushes back" },
  theorist: { name: "The theorist", tag: "guesses, only guesses" },
};

/** F11: three voices who've read exactly as far as you talk it over; you can join in. */
export default function BookClub({ bookId, chapter, position, language }: FeatureProps) {
  const [club, setClub] = useState<Club | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [mine, setMine] = useState("");
  const [said, setSaid] = useState("");
  const v = useVoice();
  const clipTurn = club?.turns.flatMap((t, i) => t.audios.map(() => i)) ?? [];
  const speaking = v.clip >= 0 ? clipTurn[v.clip] : -1;
  const all = club?.turns.flatMap((t) => t.audios) ?? [];

  async function start(says = "") {
    if (busy) return;
    setBusy(true);
    setErr("");
    setSaid(says);
    v.stop();
    try {
      setClub(await fictionApi.bookClub(bookId, chapter, position, language, says || undefined));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const send = () => {
    if (!mine.trim()) return;
    void start(mine.trim());
    setMine("");
  };

  return (
    <Block
      kicker="BOOK CLUB"
      title={club ? `On ${club.chapter_title}` : "Talk it over"}
      aside={
        all.length > 0 && (
          <Button onClick={() => (v.playing ? v.stop() : v.play(all))}>
            {v.playing ? <Pause size={13} /> : <Play size={13} />} {v.playing ? "Stop" : "Listen"}
          </Button>
        )
      }
    >
      {!club && !busy && (
        <>
          <Empty>Three readers who've read exactly as far as you. One loves it, one pushes back, one makes guesses.</Empty>
          <Button tone="wax" onClick={() => void start()}>
            <MessagesSquare size={14} /> Start the club
          </Button>
        </>
      )}
      {said && <p className="ml-8 rounded-xl border border-maroon-3/40 bg-maroon/10 px-4 py-2 font-serif text-ivory">{said}</p>}
      {busy && <Ink label={said ? "they're thinking about what you said…" : "gathering the club, finding their voices…"} />}
      {err && <ErrorLine onRetry={() => void start(said)}>{err}</ErrorLine>}
      {club && !busy && (
        <>
          <ol className="space-y-2">
            {club.turns.map((t, i) => (
              <motion.li
                key={`${i}-${t.text}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: speaking >= 0 && speaking !== i ? 0.45 : 1, y: 0 }}
                transition={{ ...spring, delay: speaking >= 0 ? 0 : i * 0.12 }}
                className={`rounded-xl border px-4 py-3 ${speaking === i ? "border-ivory-3/60 bg-white/[0.05]" : "border-line-2"}`}
              >
                <div className="flex items-center gap-2">
                  <Kicker>{`${WHO[t.who]?.name ?? "A reader"} · ${WHO[t.who]?.tag ?? ""}`}</Kicker>
                  {speaking === i && <Speaking />}
                </div>
                <p className="mt-1 font-serif text-[16px] leading-relaxed text-ivory-2">{t.text}</p>
              </motion.li>
            ))}
          </ol>
          {club.question_for_you && <p className="font-serif text-lg text-ivory italic">{club.question_for_you}</p>}
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Field value={mine} onChange={setMine} placeholder="Join in…" onSubmit={send} />
            </div>
            <Mic language={language} onText={(t) => void start(t)} onError={setErr} />
            <Button aria-label="Send" disabled={!mine.trim()} onClick={send}>
              <Send size={14} />
            </Button>
          </div>
        </>
      )}
    </Block>
  );
}
