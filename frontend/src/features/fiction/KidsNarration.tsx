import { motion } from "motion/react";
import { Play, Square } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type NarrationClip } from "@/lib/api-fiction";
import { Block, Button, Card, ErrorLine, Ink, Kicker, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import ReadAlong from "./ReadAlong";
import { Speaking, useVoice } from "./shared";

const FACE = { wonder: "🤔", feel: "💛", spot: "🔍" } as const;

/** K1: expressive read-to-me, picture words and fun questions. Nothing is graded. */
export default function KidsNarration(props: FeatureProps) {
  const { bookId, chapter, page, language } = props;
  const extras = useLoad(() => fictionApi.kidsPage(bookId, chapter, page, language), [bookId, chapter, page, language]);
  const [clips, setClips] = useState<NarrationClip[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const v = useVoice();
  const now = v.clip >= 0 ? clips[v.clip] : undefined;

  async function read() {
    if (v.playing) return v.stop();
    setBusy(true);
    setErr("");
    try {
      const r = await fictionApi.kidsNarrate(bookId, chapter, page, language);
      setClips(r.clips);
      v.play(r.clips.map((c) => c.audio));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block kicker="STORY CORNER" title="Let's read together">
      <Button tone="wax" className="h-14 w-full text-lg" disabled={busy} onClick={() => void read()}>
        {v.playing ? <Square size={18} /> : <Play size={18} />}
        {v.playing ? "Stop" : "Read it to me"}
      </Button>
      {busy && <Ink label="warming up the storyteller…" />}
      {err && <ErrorLine onRetry={() => void read()}>{err}</ErrorLine>}
      {now && (
        <motion.div key={v.clip} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="rounded-2xl border border-line-2 p-4">
          <div className="flex items-center gap-2">
            <Kicker>{now.speaker}</Kicker>
            <Speaking />
          </div>
          <p className="mt-1 font-serif text-xl leading-relaxed text-ivory">{now.text}</p>
        </motion.div>
      )}
      <Loaded state={extras} label="looking for tricky words…">
        {(d) => (
          <div className="space-y-3">
            {d.words.length > 0 && <Kicker>picture words</Kicker>}
            <div className="grid grid-cols-2 gap-2">
              {d.words.map((w, i) => (
                <motion.div key={w.word} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} whileTap={{ scale: 0.94, rotate: -2 }} transition={{ ...spring, delay: i * 0.05 }} className="rounded-2xl border border-line-2 p-3 text-center">
                  <div aria-hidden className="text-4xl">{w.emoji}</div>
                  <div className="font-serif text-xl text-ivory">{w.word}</div>
                  <div className="text-sm text-ivory-3">{w.meaning}</div>
                </motion.div>
              ))}
            </div>
            <Kicker>let's wonder</Kicker>
            {d.questions.map((q, i) => (
              <Card key={i} i={i}>
                <p className="font-serif text-lg text-ivory">
                  <span aria-hidden className="mr-2">{FACE[q.kind]}</span>
                  {q.q}
                </p>
              </Card>
            ))}
          </div>
        )}
      </Loaded>
      <Kicker>read along</Kicker>
      <ReadAlong {...props} />
    </Block>
  );
}
