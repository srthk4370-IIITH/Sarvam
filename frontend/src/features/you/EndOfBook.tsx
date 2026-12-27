import { motion } from "motion/react";
import { MailOpen, Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { playClips, youApi, type EndingMoment } from "@/lib/api-you";
import type { FeatureProps } from "../types";
import { Button, Card, Kicker, Loaded, useLoad, spring } from "../kit";
import { target } from "./common";
import Recommend from "./Recommend";

function Arrive({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 24, filter: "blur(8px)" }} whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }} viewport={{ once: true, amount: 0.3 }} transition={spring} className="space-y-3">
      {children}
    </motion.div>
  );
}

/** G10: no special screen. These arrive one after another, and render nothing until the reader is at the end. */
export function EndOfBookMoment(props: FeatureProps) {
  const { bookId, position } = target(props.bookId, props.position);
  const state = useLoad(() => (bookId ? youApi.ending(bookId, position) : Promise.resolve(null)), [bookId, position]);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  function moment(m: EndingMoment): ReactNode {
    switch (m.kind) {
      case "why_i_started":
        return (
          <>
            <Kicker>Why you started</Kicker>
            <p className="font-serif text-2xl leading-snug text-maroon-3 italic">“{m.text}”</p>
            {!!m.audios?.length && (
              <button onClick={() => { stop.current(); stop.current = playClips(m.audios ?? []); }} className="readout inline-flex items-center gap-1 hover:text-ivory"><Play size={11} /> HEAR IT</button>
            )}
          </>
        );
      case "envelopes":
        if (!m.total && !m.never_answered.length) return null;
        return (
          <>
            <Kicker>{`Your envelopes · called ${m.called_it} of ${m.total}`}</Kicker>
            {m.opened.map((e, i) => (
              <Card key={e.id} i={i} tone="yours">
                <p className="text-xs text-ivory-3">{e.question}</p>
                <p className="mt-1 font-serif text-lg text-ivory italic">“{e.guess}”</p>
                {e.outcome && <p className="mt-1 text-sm text-ivory-2">{e.outcome}</p>}
              </Card>
            ))}
            {m.never_answered.length > 0 && <p className="text-sm text-ivory-3">The book never answered: {m.never_answered.map((e) => e.question).join(" · ")}</p>}
          </>
        );
      case "pins":
        if (!m.answered.length) return null;
        return (
          <>
            <Kicker>Questions you carried, now closed</Kicker>
            {m.answered.map((p, i) => <Card key={p.id} i={i} tone="done"><p className="font-serif text-ivory">{p.question}</p></Card>)}
          </>
        );
      case "letters":
        if (!m.letters.length) return null;
        return (
          <>
            <Kicker>Your letters, answered</Kicker>
            {m.letters.map((l, i) => (
              <Card key={i} i={i}>
                <p className="text-sm text-maroon-3">{l.text}</p>
                <p className="mt-2 flex gap-2 font-serif text-[16px] text-ivory"><MailOpen size={14} className="mt-1 shrink-0 text-ivory-3" />{l.reply}</p>
              </Card>
            ))}
          </>
        );
      case "journey":
        return <p className="readout">{m.days} {m.days === 1 ? "DAY" : "DAYS"} WITH THIS BOOK{m.minutes != null ? ` · ${m.minutes} MIN` : ""}</p>;
      case "recommend":
        return <Recommendable {...props} />;
    }
  }

  return (
    <Loaded state={state} label="gathering what you carried…">
      {(d) =>
        d?.at_end ? (
          <div className="space-y-10">
            {d.moments.map((m) => {
              const body = moment(m);
              return body ? <Arrive key={m.kind}>{body}</Arrive> : null;
            })}
          </div>
        ) : null
      }
    </Loaded>
  );
}

function Recommendable(props: FeatureProps) {
  const [open, setOpen] = useState(false);
  return open ? <Recommend {...props} /> : <Button onClick={() => setOpen(true)}>Pass it on to someone</Button>;
}
