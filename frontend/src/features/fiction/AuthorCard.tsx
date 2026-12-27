import { motion } from "motion/react";
import { fictionApi } from "@/lib/api-fiction";
import { Scramble } from "@/ui/fx";
import { Block, Empty, Loaded, Outside, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** C4: the author's own world, clearly outside the book. */
export default function AuthorCard({ bookId, language }: FeatureProps) {
  const state = useLoad(() => fictionApi.authorCard(bookId, language), [bookId, language]);
  return (
    <Block kicker="THE AUTHOR'S WORLD" aside={<Outside />}>
      <Loaded state={state} label="stepping into the author's time…">
        {(d) => (
          <motion.article initial={{ opacity: 0, rotateX: -12 }} animate={{ opacity: 1, rotateX: 0 }} transition={spring} className="space-y-3 rounded-2xl border border-line-2 bg-room-2 p-5">
            {d.author ? <h3 className="font-serif text-3xl text-ivory">{d.author}</h3> : <Empty>Nothing is known about this author yet.</Empty>}
            <p className="readout">{[d.lived, d.place].filter(Boolean).join(" · ")}</p>
            {d.era && <p className="font-serif text-[17px] text-ivory-2">{d.era}</p>}
            <ul className="space-y-2 border-l border-line-2 pl-4">
              {d.world?.map((w, i) => (
                <motion.li key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.1 }} className="text-sm text-ivory-2">
                  <Scramble text={String(i + 1).padStart(2, "0")} className="readout mr-2" />
                  {w}
                </motion.li>
              ))}
            </ul>
            {d.life && <p className="text-sm text-ivory-2">{d.life}</p>}
            {d.read_with && <p className="font-serif text-[15px] text-ivory italic">{d.read_with}</p>}
          </motion.article>
        )}
      </Loaded>
    </Block>
  );
}
