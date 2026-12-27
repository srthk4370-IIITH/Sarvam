import { useState } from "react";
import { api } from "@/lib/api";
import { local } from "@/lib/local";
import { studyApi, type Thinkers } from "@/lib/api-study";
import { Button, Empty, Field, Kicker, Loaded, Outside, cx, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Src, Wait, useRun } from "./_shared";

export default function ThinkersTable({ bookId, position, language, onJump }: FeatureProps) {
  const shelf = useLoad(async () => {
    const books = await api.books();
    return books
      .filter((b) => b.id !== bookId)
      .map((b) => ({ book_id: b.id, title: b.title, position: local.spot(b.id)?.position ?? 0 }))
      .filter((b) => b.position > 0);
  }, [bookId]);
  const [other, setOther] = useState("");
  const [topic, setTopic] = useState("");
  const table = useRun<Thinkers>();
  const t = table.data;

  return (
    <div className="space-y-4">
      <Loaded state={shelf} label="Looking along your shelf…">
        {(list) => {
          if (!list.length) return <Empty>Read a little of another book first. Its author can only speak from pages you have read.</Empty>;
          const chosen = other || list[0].book_id;
          const seat = () =>
            void table.run(() =>
              studyApi.thinkers(bookId, { position, others: list.map(({ book_id, position: p }) => ({ book_id, position: p })), other_book_id: chosen, topic: topic.trim() || undefined, language }),
            );
          return (
            <div className="space-y-3">
              <Kicker>Who joins the table</Kicker>
              <div className="flex flex-wrap gap-2">
                {list.slice(0, 3).map((s) => (
                  <button key={s.book_id} onClick={() => setOther(s.book_id)} aria-pressed={chosen === s.book_id} className={cx("rounded-full border px-3 py-1 font-serif text-sm", chosen === s.book_id ? "border-maroon-3 bg-maroon/10 text-ivory" : "border-line-2 text-ivory-2 hover:text-ivory")}>
                    {s.title}
                  </button>
                ))}
              </div>
              <Field value={topic} onChange={setTopic} onSubmit={seat} placeholder="On what? (optional: death, duty, love)" />
              <Button tone="wax" disabled={table.busy} onClick={seat}>Seat them</Button>
            </div>
          );
        }}
      </Loaded>
      <Wait state={table} steps={["Setting the table…", "Finding where both books touch the question…", "Letting each author speak from their own pages…", "Checking every quote…"]} />
      {t && !t.available && <Empty>{t.reason}</Empty>}
      {t?.available && (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="font-serif text-xl text-ivory italic">{t.topic}</p>
            <Outside>{t.label}</Outside>
          </div>
          {t.turns.map((turn, i) => (
            <Arrive key={i} i={i * 3} className={cx("space-y-2 rounded-xl border p-3", turn.speaker === "A" ? "mr-6 border-line-2" : "ml-6 border-line-2 bg-white/[0.04]")}>
              <div className="readout">{turn.name} · {turn.book}</div>
              <p className="font-serif text-[16px] leading-relaxed text-ivory">{turn.text}</p>
              <Src source={turn.source} onJump={turn.speaker === "A" ? onJump : undefined} />
            </Arrive>
          ))}
          {t.where_they_meet && <p className="text-sm text-ivory-2"><span className="readout mr-2">WHERE THEY MEET</span>{t.where_they_meet}</p>}
          {t.where_they_split && <p className="text-sm text-ivory-2"><span className="readout mr-2">WHERE THEY SPLIT</span>{t.where_they_split}</p>}
        </div>
      )}
    </div>
  );
}
