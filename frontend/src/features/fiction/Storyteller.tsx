import { motion } from "motion/react";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi } from "@/lib/api-fiction";
import { Mic } from "@/reader/Mic";
import { Block, Button, Card, ErrorLine, Field, Ink, Kicker, Loaded, PlayButton, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { useVoice } from "./shared";

/** K2: the child says what happens next; the sound shelf keeps each idea. Never graded. */
export default function Storyteller({ bookId, position, language }: FeatureProps) {
  const shelf = useLoad(() => fictionApi.storyteller(bookId, position), [bookId, position]);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<{ reply: string; audios: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const v = useVoice();

  async function answer(call: () => Promise<{ reply: string; audios: string[] }>) {
    if (busy) return false;
    setBusy(true);
    setErr("");
    try {
      const r = await call();
      setReply(r);
      v.play(r.audios);
      shelf.reload();
      return true;
    } catch (e) {
      setErr(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function tell(idea: string) {
    if (!idea.trim()) return;
    if (await answer(() => fictionApi.storytellerAdd(bookId, idea.trim(), position, language))) setText("");
  }

  return (
    <Block kicker="YOUR TURN" title="What happens next, storyteller?">
      <div className="flex flex-col items-center gap-3">
        <Mic language={language} size={72} onText={(t) => void tell(t)} onError={setErr} />
        <Field value={text} onChange={setText} placeholder="Tap the mic, or type your idea" onSubmit={() => void tell(text)} />
        {text.trim() && (
          <Button tone="wax" disabled={busy} onClick={() => void tell(text)}>
            Tell it
          </Button>
        )}
      </div>
      {busy && <Ink label="the storyteller is listening…" />}
      {err && <ErrorLine>{err}</ErrorLine>}
      {reply && (
        <motion.div key={reply.reply} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={spring} className="space-y-2 rounded-2xl border border-line-2 bg-room-2 p-4 text-center">
          <Sparkles size={20} className="mx-auto text-ivory" />
          <p className="font-serif text-xl text-ivory">{reply.reply}</p>
          <PlayButton audios={reply.audios} label="again" />
        </motion.div>
      )}
      <Loaded state={shelf} label="dusting the sound shelf…">
        {(d) =>
          d.shelf.length ? (
            <div className="space-y-2">
              <Kicker>your sound shelf</Kicker>
              {d.shelf.map((s, i) => (
                <Card key={s.id} i={i} tone="yours">
                  <p className="font-serif text-[16px] text-ivory">“{s.prediction}”</p>
                  <div className="mt-1">
                    {s.reveal_ready ? (
                      <Button disabled={busy} onClick={() => void answer(() => fictionApi.storytellerReveal(bookId, s.id, position, language))}>
                        See what happened
                      </Button>
                    ) : (
                      <span className="readout">{s.revealed ? (s.revealed.close ? "close!" : "a fun idea") : "keep reading"}</span>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          ) : null
        }
      </Loaded>
    </Block>
  );
}
