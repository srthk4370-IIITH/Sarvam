import { motion } from "motion/react";
import { Pause, Play, Rewind } from "lucide-react";
import { useEffect, useState } from "react";
import { readingApi, type TimedSentence } from "@/lib/api-reading";
import { local } from "@/lib/local";
import { Button, Choice, Empty, Loaded, cx, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { usePlayer } from "./lib";

type Rate = "0.8" | "1" | "1.25" | "1.5";

/** 2.4 / 2.5: the page read aloud, sentence lit as spoken; speed, 10 s back, tap to jump. */
export default function SyncedNarration({ bookId, chapter, page, language, onJump }: FeatureProps) {
  const state = useLoad(() => readingApi.narrate(bookId, chapter, page, language), [bookId, chapter, page, language]);
  const player = usePlayer();
  const { stop, setRate } = player;
  const [rate, setR] = useState<Rate>(() => local.get<Rate>("pace", "1"));
  useEffect(() => {
    setRate(Number(rate));
  }, [rate, setRate]);
  useEffect(() => stop, [state.data, stop]);
  if (!bookId) return <Empty>Open a book to hear the page you are on.</Empty>;
  return (
    <Loaded state={state} label="voicing the page…">
      {(n) => {
        const sources = n.clips.map((c) => c.audio);
        const cur = player.clip >= 0 ? n.clips[player.clip] : undefined;
        const now: TimedSentence | undefined = cur?.sentences.find((s) => player.time >= s.start_s && player.time < s.end_s) ?? (cur ? cur.sentences.at(-1) : undefined);
        const jump = (ci: number, at: number) => player.playFrom(sources, ci, at);
        const back = () => {
          if (player.clip < 0) return;
          let ci = player.clip;
          let at = player.time - 10;
          while (at < 0 && ci > 0) at += n.clips[--ci].seconds ?? 0;
          jump(ci, Math.max(0, at));
        };
        return (
          <div className="space-y-4">
            <div className="sticky top-0 z-10 space-y-3 bg-room-2 pb-3">
              <div className="flex items-center gap-2">
                <Button tone="wax" disabled={!sources.length} onClick={() => (player.playing ? player.stop() : now && cur ? jump(player.clip, now.start_s) : jump(0, 0))}>
                  {player.playing ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Play</>}
                </Button>
                <Button tone="ghost" disabled={player.clip < 0} onClick={back} aria-label="Back 10 seconds">
                  <Rewind size={14} /> 10 s
                </Button>
                <span className="readout ml-auto text-[10px]">{n.clips.some((c) => c.approximate) ? "APPROX. SYNC" : n.voice.toUpperCase()}</span>
              </div>
              <Choice id="pace" value={rate} onChange={(v) => (setR(v), local.set("pace", v))} options={(["0.8", "1", "1.25", "1.5"] as const).map((r) => ({ id: r, label: `${r}×` }))} />
            </div>
            <p className="font-serif text-[17px] leading-loose">
              {n.clips.map((c, ci) =>
                c.sentences.map((s, si) => {
                  const on = now === s;
                  return (
                    <button key={`${ci}-${si}`} type="button" onClick={() => (jump(ci, s.start_s), onJump(s.position))} className={cx("relative inline text-left transition-colors", on ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                      {on && <motion.span layoutId="spoken" className="absolute inset-x-0 bottom-0 h-px bg-maroon-3" />}
                      {s.text}{" "}
                    </button>
                  );
                }),
              )}
            </p>
          </div>
        );
      }}
    </Loaded>
  );
}
