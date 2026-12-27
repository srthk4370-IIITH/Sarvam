import { motion } from "motion/react";
import { Armchair } from "lucide-react";
import { useState } from "react";
import { brainApi, errorText } from "@/lib/api";
import { fictionApi, type HotSeatAnswer } from "@/lib/api-fiction";
import { Block, Button, Empty, ErrorLine, Field, Ink, Kicker, Loaded, PlayButton, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { lastName, Pill } from "./shared";

/** T4: one question, two people you've met; the second hears the first. */
export default function HotSeat({ bookId, position, language, selection }: FeatureProps) {
  const people = useLoad(() => brainApi.view(bookId, position), [bookId, position]);
  // offered from the page: "A|B" are already in the chairs
  const [pair, setPair] = useState<string[]>(() => selection?.text.split("|").slice(0, 2) ?? []);
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<HotSeatAnswer[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ready = pair.length === 2 && !!question.trim() && !busy;
  const toggle = (n: string) => setPair((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < 2 ? [...p, n] : [p[1], n]));

  async function ask() {
    if (!ready) return;
    setBusy(true);
    setErr("");
    setAnswers(null);
    try {
      setAnswers((await fictionApi.hotSeat(bookId, [pair[0], pair[1]], question.trim(), position, language)).answers);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block kicker="HOT SEAT" title="Two chairs, one question">
      <Loaded state={people} label="finding who you've met…">
        {(d) =>
          d.people.length < 2 ? (
            <Empty>Once you've met two people, you can sit them down together.</Empty>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {[0, 1].map((i) => (
                  <motion.div key={pair[i] ?? i} initial={{ scale: 0.95 }} animate={{ scale: 1 }} transition={spring} className={`flex h-20 flex-col items-center justify-center rounded-2xl border ${pair[i] ? "border-maroon-3/60 bg-maroon/15" : "border-dashed border-line-2"}`}>
                    <Armchair size={18} className="text-ivory-3" />
                    <span className="font-serif text-ivory">{pair[i] ?? "empty chair"}</span>
                  </motion.div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {d.people.map((p) => (
                  <Pill key={p.name} on={pair.includes(p.name)} onClick={() => toggle(p.name)}>
                    {p.name}
                  </Pill>
                ))}
              </div>
              <Field value={question} onChange={setQuestion} placeholder={pair.length === 2 ? lastName(pair[0]) === lastName(pair[1]) ? `Ask ${pair[0]} and ${pair[1]}…` : `Ask ${lastName(pair[0])} and ${lastName(pair[1])}…` : "Your question"} onSubmit={() => void ask()} />
              <Button tone="wax" disabled={!ready} onClick={() => void ask()}>
                Ask both
              </Button>
            </div>
          )
        }
      </Loaded>
      {busy && <Ink label={`${pair[0]} answers first, then ${pair[1]} hears it…`} />}
      {err && <ErrorLine onRetry={() => void ask()}>{err}</ErrorLine>}
      {answers?.map((a, i) => (
        <motion.div key={a.character} initial={{ opacity: 0, x: i ? 24 : -24 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: i * 0.5 }} className={`rounded-xl border border-line-2 p-4 ${i ? "ml-6" : "mr-6"}`}>
          <div className="flex items-center justify-between">
            <Kicker decode>{a.character}</Kicker>
            <PlayButton audios={a.audios} />
          </div>
          <p className="mt-2 font-serif text-[17px] leading-relaxed text-ivory">{a.reply}</p>
          {a.refused_spoiler && <p className="readout mt-2">KEPT A SECRET · THE BOOK TELLS YOU LATER</p>}
        </motion.div>
      ))}
    </Block>
  );
}
