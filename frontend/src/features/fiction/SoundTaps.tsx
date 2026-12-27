import { motion } from "motion/react";
import { useState } from "react";
import { fictionApi } from "@/lib/api-fiction";
import { a11y } from "../you/a11y";
import { Block, Empty, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { playSfx } from "./sfx";

/** K4: words on this page that make a sound. Tap to hear. */
export default function SoundTaps({ bookId, chapter, page }: FeatureProps) {
  const state = useLoad(() => fictionApi.sfx(bookId, chapter, page), [bookId, chapter, page]);
  const [hit, setHit] = useState({ word: "", sound: "", n: 0 });
  return (
    <Block kicker="SOUND TAPS" title="Tap it, hear it">
      <Loaded state={state} label="listening for sounds on this page…">
        {(d) =>
          d.taps.length ? (
            <div className="flex flex-wrap gap-2">
              {d.taps.map((t, i) => (
                <motion.button
                  key={t.word}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  whileTap={{ scale: 0.9 }}
                  transition={{ ...spring, delay: i * 0.05 }}
                  onClick={() => {
                    playSfx(t.sound);
                    setHit((h) => ({ word: t.word, sound: t.sound, n: h.n + 1 }));
                  }}
                  className="relative min-h-14 rounded-2xl border border-line-2 px-6 font-serif text-2xl text-ivory hover:border-ivory-3"
                >
                  {t.word}
                  {hit.word === t.word && (
                    <motion.span key={hit.n} initial={{ opacity: 0.9, scale: 1 }} animate={{ opacity: 0, scale: 1.5 }} transition={{ duration: 0.7 }} className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-ivory" />
                  )}
                </motion.button>
              ))}
            </div>
          ) : (
            <Empty>No sounds on this page. Turn the page and listen.</Empty>
          )
        }
      </Loaded>
      {a11y().captions && hit.sound && (
        <p role="status" className="text-center text-[15px] text-ivory-2">[sound: {hit.sound.replace(/_/g, " ")}]</p>
      )}
    </Block>
  );
}
