import { motion } from "motion/react";
import { fictionApi, type Reaction } from "@/lib/api-fiction";
import { Block, Empty, Kicker, Loaded, PlayButton, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { lastName } from "./shared";
import { ShareMoment } from "../you/ShareMoment";

function ReactionCard({ r, i, bookId, position, language }: { r: Reaction; i: number; bookId: string; position: number; language: string }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 14, filter: "blur(10px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ ...spring, delay: i * 0.25 }}
      className="space-y-2 rounded-2xl border border-line-2 bg-room-2 p-4"
    >
      <Kicker decode>{`${r.correct ? "you called it" : "the knot is open"} · ${r.character} has something to say`}</Kicker>
      <p className="font-serif text-sm text-maroon-3 italic">You guessed: {r.guess}</p>
      <p className="font-serif text-xl leading-relaxed text-ivory">“{r.reaction}”</p>
      <div className="flex items-center justify-between">
        <span className="readout">{r.character}</span>
        <PlayButton audios={r.audios} label={`hear ${lastName(r.character)}`} />
      </div>
      {r.correct && <ShareMoment kind="called_it" label="Share: I called it" take={`I called it. My guess: ${r.guess}`} bookId={bookId} position={position} language={language} />}
    </motion.article>
  );
}

/** T5, for the reader page to mount at a reveal. Renders nothing unless there is a reaction. */
export function RevealMoment({ bookId, position, language }: FeatureProps) {
  const { data } = useLoad(() => fictionApi.revealReactions(bookId, position, language), [bookId, position, language]);
  if (!data?.reactions.length) return null;
  return (
    <div className="space-y-3">
      {data.reactions.map((r, i) => (
        <ReactionCard key={r.envelope_id} r={r} i={i} bookId={bookId} position={position} language={language} />
      ))}
    </div>
  );
}

/** T5: what characters said about your opened predictions. */
export default function RevealReactions({ bookId, position, language }: FeatureProps) {
  const state = useLoad(() => fictionApi.revealReactions(bookId, position, language), [bookId, position, language]);
  return (
    <Block kicker="REVEAL REACTIONS" title="They heard your guess">
      <Loaded state={state} label="opening your envelopes…">
        {(d) =>
          d.reactions.length ? (
            <div className="space-y-3">
              {d.reactions.map((r, i) => (
                <ReactionCard key={r.envelope_id} r={r} i={i} bookId={bookId} position={position} language={language} />
              ))}
            </div>
          ) : (
            <Empty>Seal a prediction about someone. When it opens, they answer you here.</Empty>
          )
        }
      </Loaded>
    </Block>
  );
}
