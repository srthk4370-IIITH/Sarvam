import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { fictionApi, type MoneyItem } from "@/lib/api-fiction";
import { Scramble } from "@/ui/fx";
import { Block, Card, Empty, Kicker, Loaded, Outside, useLoad } from "../kit";
import type { FeatureProps } from "../types";

function Sum({ m, i, yours }: { m: MoneyItem; i: number; yours?: boolean }) {
  return (
    <Card i={i} tone={yours ? "yours" : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-serif text-lg text-ivory-2 italic">“{m.phrase}”</span>
        <motion.span animate={{ x: [0, 4, 0] }} transition={{ duration: 2, repeat: Infinity }}>
          <ArrowRight size={14} className="text-ivory-3" />
        </motion.span>
        <span className="font-mono text-lg text-ivory">
          ≈ <Scramble text={m.today} />
        </span>
      </div>
      {m.comparison && <p className="mt-1 font-serif text-[15px] text-ivory-2">{m.comparison}</p>}
      {m.basis && <p className="readout mt-1">{m.basis}</p>}
    </Card>
  );
}

/** C3: a sum or measure from the selected line in today's terms, plus the chapter's others. */
export default function ThenAndNow({ bookId, chapter, position, selection }: FeatureProps) {
  const phrase = selection?.text.trim().slice(0, 200) ?? "";
  const mine = useLoad(
    () => (phrase ? fictionApi.convert(bookId, phrase, selection?.position ?? position) : Promise.resolve(null)),
    [bookId, phrase, position],
  );
  const rest = useLoad(() => fictionApi.thenAndNow(bookId, chapter, position), [bookId, chapter, position]);
  return (
    <Block kicker="THEN AND NOW · APPROXIMATE" title="What that's worth today" aside={<Outside />}>
      {phrase && (
        <Loaded state={mine} label="converting your line…">
          {(m) => (m ? <Sum m={m} i={0} yours /> : null)}
        </Loaded>
      )}
      <Kicker>in this chapter</Kicker>
      <Loaded state={rest} label="converting the sums…">
        {(d) =>
          d.items.length ? (
            <div className="space-y-2">
              {d.items.map((m, i) => (
                <Sum key={`${m.phrase}-${i}`} m={m} i={i} />
              ))}
            </div>
          ) : (
            <Empty>No sums of money or measures in this chapter.</Empty>
          )
        }
      </Loaded>
    </Block>
  );
}
