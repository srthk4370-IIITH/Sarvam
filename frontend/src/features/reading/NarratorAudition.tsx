import { motion } from "motion/react";
import { Check, Pause, Play } from "lucide-react";
import { useState } from "react";
import { readingApi } from "@/lib/api-reading";
import { Button, Card, Empty, ErrorLine, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { useAction, usePlayer } from "./lib";

/** 2.2: three voices read the first line; the reader keeps one. */
export default function NarratorAudition({ bookId, language }: FeatureProps) {
  const state = useLoad(() => readingApi.audition(bookId, language), [bookId, language]);
  const player = usePlayer();
  const [playing, setPlaying] = useState("");
  const [picked, setPicked] = useState("");
  const save = useAction<{ voice: string }>();
  if (!bookId) return <Empty>Open a book and three voices will read you its first line.</Empty>;
  return (
    <Loaded state={state} label="three narrators are warming up…">
      {(a) => (
        <div className="space-y-3">
          <p className="font-serif text-lg leading-relaxed text-ivory-2 italic">“{a.text}”</p>
          {a.voices.map((v, i) => {
            const on = player.playing && playing === v.voice;
            const yours = (picked || a.chosen) === v.voice;
            return (
              <Card key={v.voice} i={i} tone={yours ? "yours" : undefined}>
                <div className="flex items-center gap-3">
                  <button aria-label={on ? `Stop ${v.label}` : `Play ${v.label}`} onClick={() => (on ? player.stop() : (setPlaying(v.voice), player.play([v.audio])))} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line-2 text-ivory">
                    {on ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                  <span className="flex-1 font-serif text-lg text-ivory">{v.label}</span>
                  {on && (
                    <span className="flex h-5 items-center gap-0.5" aria-hidden>
                      {[0, 1, 2, 3].map((k) => <motion.span key={k} className="w-0.5 rounded-full bg-ivory-2" animate={{ height: [4, 18, 7, 14, 4] }} transition={{ duration: 0.9, repeat: Infinity, delay: k * 0.12 }} />)}
                    </span>
                  )}
                  <Button tone={yours ? "wax" : "quiet"} disabled={save.busy} onClick={() => void save.run(() => readingApi.chooseNarrator(bookId, language, v.voice)).then((r) => r && setPicked(r.voice))}>
                    {yours ? <><Check size={13} /> Yours</> : "Choose"}
                  </Button>
                </div>
              </Card>
            );
          })}
          {a.note && <p className="text-xs text-ivory-3">{a.note}</p>}
          {save.error && <ErrorLine>{save.error}</ErrorLine>}
        </div>
      )}
    </Loaded>
  );
}
