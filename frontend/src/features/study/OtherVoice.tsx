import { motion } from "motion/react";
import { useState } from "react";
import { api } from "@/lib/api";
import { answerOtherVoice, getOtherVoice, getOtherVoiceAudio, type OtherVoiceAudio, type Voice } from "@/lib/api-genre";
import { Button, Empty, Kicker, Loaded, Reveal, cx, useLoad } from "../kit";
import { softSpring } from "@/ui/kit";
import type { FeatureProps } from "../types";
import { Arrive, Wait, useRun, useVoice } from "./_shared";

const WHO: Record<Voice, string> = { author: "The author", opponent: "The one the author answers", quoted_other: "Someone quoted" };

export default function OtherVoice({ bookId, position, chapter, page, language, onJump }: FeatureProps) {
  const data = useLoad(async () => {
    const [text, voices] = await Promise.all([api.page(bookId, chapter, page), getOtherVoice(bookId, chapter, page)]);
    return { passages: text.passages, voices };
  }, [bookId, chapter, page]);
  const answer = useRun<{ correct: boolean; passage_start: number; voice: Voice; evidence: string | null }>();
  const audio = useRun<OtherVoiceAudio>();
  const voice = useVoice();
  const [clips, setClips] = useState<OtherVoiceAudio["clips"]>([]);
  const speaking = voice.playing ? clips[voice.clip]?.passage_start : undefined;

  async function play() {
    if (voice.playing) return voice.stop();
    const a = audio.data?.language === language && audio.data.chapter === chapter && audio.data.page === page ? audio.data : await audio.run(() => getOtherVoiceAudio(bookId, chapter, page, language));
    if (!a) return;
    const seen = a.clips.filter((c) => c.passage_start <= position);
    setClips(seen);
    voice.play(seen.map((c) => c.audio));
  }

  return (
    <Loaded state={data} label="Listening for a second voice on this page…">
      {({ passages, voices }) => {
        const shown = passages.filter((p) => p.start <= position);
        const got = answer.data;
        const pending = voices.pretest && voices.pretest.passage_start <= position && got?.passage_start !== voices.pretest.passage_start ? voices.pretest : null;
        const label = (start: number) => (got?.passage_start === start ? got : voices.voices.find((v) => v.passage_start === start));
        const others = shown.filter((p) => (label(p.start)?.voice ?? "author") !== "author").length;
        return (
          <div className="space-y-4">
            <Kicker decode>{pending ? "Listen closely" : others ? `${others} passage${others === 1 ? "" : "s"} in another voice` : "Only the author on this page"}</Kicker>
            {!shown.length && <Empty>Nothing read on this page yet.</Empty>}
            {shown.map((p, i) => {
              const l = label(p.start);
              const who = l?.voice ?? "author";
              const asked = pending?.passage_start === p.start;
              const other = !asked && who !== "author";
              return (
                <Arrive key={p.start} i={i}>
                  <motion.div
                    animate={{ backgroundColor: speaking === p.start ? "rgba(255,248,246,0.09)" : "rgba(255,248,246,0)" }}
                    transition={softSpring}
                    className={cx("relative rounded-r-xl py-2 pr-3 pl-4", asked && "border border-maroon-3/40", other && (who === "opponent" ? "border-l-2 border-ivory-2" : "border-l border-dashed border-ivory-3"))}
                  >
                    {other && who === "opponent" && (
                      <motion.span aria-hidden initial={{ opacity: 0, scaleX: 0 }} animate={{ opacity: 1, scaleX: 1 }} transition={softSpring} style={{ originX: 0 }} className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-white/10 to-transparent" />
                    )}
                    {other && <div className="readout text-[9px]">{WHO[who]}</div>}
                    <button onClick={() => onJump(p.start)} className={cx("text-left font-serif text-[16px] leading-relaxed", other || asked ? "text-ivory" : "text-ivory-3")}>
                      {p.sentences.slice(0, position - p.start + 1).join(" ")}
                    </button>
                    {other && l?.evidence && <p className="readout mt-1 normal-case">{l.evidence}</p>}
                    {asked && (
                      <div className="mt-3 space-y-2">
                        <p className="font-serif text-[16px] text-ivory italic">{pending.question}</p>
                        <div className="flex flex-wrap gap-2">
                          {pending.options.map((g) => (
                            <Button key={g} disabled={answer.busy} onClick={() => void answer.run(() => answerOtherVoice(bookId, { chapter, page, passage_start: p.start, guess: g }))}>
                              {g === "author" ? "The author" : "The one they answer"}
                            </Button>
                          ))}
                        </div>
                        <Wait state={answer} steps={["Checking…"]} />
                      </div>
                    )}
                    <Reveal show={got?.passage_start === p.start}>
                      {got && <p className="mt-2 text-sm text-maroon-3">{got.correct ? "You heard it." : "Not this time."} It is {(WHO[got.voice] ?? "someone else").toLowerCase()}.</p>}
                    </Reveal>
                  </motion.div>
                </Arrive>
              );
            })}
            {/* audio waits for the guess: a second voice would give the answer away */}
            {!pending && shown.length > 0 && (
              <Button tone="wax" disabled={audio.busy} onClick={() => void play()}>{voice.playing ? "Stop" : "Hear it in two voices"}</Button>
            )}
            <Wait state={audio} steps={["Casting the second voice…", "Bulbul is reading the page…"]} />
          </div>
        );
      }}
    </Loaded>
  );
}
