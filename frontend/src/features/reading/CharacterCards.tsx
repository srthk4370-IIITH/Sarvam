import { PenLine } from "lucide-react";
import { useState } from "react";
import { readingApi, type Card as Person } from "@/lib/api-reading";
import { Button, Card, Empty, ErrorLine, Field, Kicker, Loaded, Reveal, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { useAction } from "./lib";

/** 2.16: confirm the people you've met and name them your way. Nobody from ahead is ever listed. */
export default function CharacterCards({ bookId, position }: FeatureProps) {
  const state = useLoad(() => readingApi.cards(bookId, position), [bookId, position]);
  const save = useAction<Person>();
  const [editing, setEditing] = useState("");
  const [nick, setNick] = useState("");
  const [note, setNote] = useState("");
  if (!bookId) return <Empty>Open a book; the people you meet line up here.</Empty>;
  const sign = async (c: Person, nickname = c.nickname, n = c.note) => {
    const r = await save.run(() => readingApi.signCard(bookId, c.name, position, { confirmed: true, nickname, note: n }));
    if (!r) return;
    state.setData((d) => d && { ...d, cards: d.cards.map((x) => (x.name === c.name ? { ...x, confirmed: r.confirmed, nickname: r.nickname, note: r.note } : x)) });
    setEditing("");
  };
  return (
    <Loaded state={state} label="gathering the people you've met…">
      {({ cards }) =>
        !cards.length ? (
          <Empty>No one yet. As you meet people, their cards appear here to sign.</Empty>
        ) : (
          <div className="space-y-2.5">
            <Kicker>{`${cards.filter((c) => c.confirmed || c.nickname).length} SIGNED · ${cards.length} MET`}</Kicker>
            {save.error && <ErrorLine>{save.error}</ErrorLine>}
            {cards.map((c, i) => (
              <Card key={c.name} i={i} tone={c.confirmed || c.nickname ? "yours" : undefined}>
                <div className="flex items-baseline gap-2">
                  <span className="font-serif text-lg text-ivory">{c.name}</span>
                  {c.nickname && <span className="font-serif text-maroon-3 italic">“{c.nickname}”</span>}
                  <span className="ml-auto flex items-center gap-2">
                    {!c.confirmed && <button onClick={() => void sign(c)} disabled={save.busy} className="readout hover:text-ivory">SIGN</button>}
                    <button aria-label={`Name ${c.name}`} onClick={() => (setEditing(editing === c.name ? "" : c.name), setNick(c.nickname ?? ""), setNote(c.note ?? ""))} className="text-ivory-3 hover:text-ivory">
                      <PenLine size={13} />
                    </button>
                  </span>
                </div>
                <p className="mt-1 text-sm text-ivory-2">{c.about}</p>
                {c.note && <p className="mt-1 font-serif text-sm text-maroon-3 italic">{c.note}</p>}
                <Reveal show={editing === c.name}>
                  <div className="mt-3 space-y-2">
                    <Field autoFocus value={nick} onChange={setNick} placeholder="Your nickname for them" />
                    <Field value={note} onChange={setNote} placeholder="A private note" onSubmit={() => void sign(c, nick.trim() || null, note.trim() || null)} />
                    <Button tone="wax" disabled={save.busy} onClick={() => void sign(c, nick.trim() || null, note.trim() || null)}>Keep</Button>
                  </div>
                </Reveal>
              </Card>
            ))}
          </div>
        )
      }
    </Loaded>
  );
}
