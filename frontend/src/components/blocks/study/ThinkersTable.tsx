"use client";

/**
 * I4 Thinkers' table: an author from another book the reader has read answers this author. Each side speaks
 * only from pages the reader has read in their own book (quotes verified). Labelled as an imagined exchange.
 * The library comes from the `library` prop, or else from the reader's saved spots in this browser.
 */

import { motion } from "motion/react";
import { Users } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { local } from "@/lib/local";
import { studyApi, type Thinkers } from "@/lib/api-study";
import { Button, cx, ease } from "@/components/ui";
import { Failure, Outside, Panel, SourceChip, Thinking, useAsync, type StudyProps } from "./kit";

type Shelf = { book_id: string; position: number; title?: string };

export function ThinkersTable({
  bookId,
  position,
  language = "en-IN",
  onJump,
  library,
}: StudyProps & { library?: Shelf[] }) {
  const [fetched, setFetched] = useState<Shelf[]>([]);
  const shelf = library ?? fetched;
  const [other, setOther] = useState<string>("");
  const [topic, setTopic] = useState("");
  const table = useAsync<Thinkers>();

  useEffect(() => {
    if (library) return;
    let live = true;
    api
      .books()
      .then((books) => {
        if (!live) return;
        const s = books
          .filter((b) => b.id !== bookId)
          .map((b) => ({ book_id: b.id, title: b.title, position: local.spot(b.id)?.position ?? 0 }))
          .filter((b) => b.position > 0);
        setFetched(s);
      })
      .catch(() => null);
    return () => {
      live = false;
    };
  }, [bookId, library]);

  const chosen = other || shelf[0]?.book_id || "";
  const t = table.data;
  const options = shelf.slice(0, 3); // three choices at most (Hick's law)
  return (
    <Panel kicker="Thinkers' table" title="Two authors, one question" aside={<Users size={18} className="text-text-3" aria-hidden />}>
      {!shelf.length && <p className="py-3 text-sm text-text-3">Read a little of another book first: its author can only speak from pages you&apos;ve read.</p>}
      {shelf.length > 0 && (
        <>
          <div className="label mb-2">Who joins the table</div>
          <div className="mb-3 flex flex-wrap gap-2">
            {options.map((s) => (
              <button
                key={s.book_id}
                onClick={() => setOther(s.book_id)}
                aria-pressed={chosen === s.book_id}
                className={cx(
                  "rounded-full border px-3 py-1 text-sm transition",
                  chosen === s.book_id ? "border-[#e4572e]/60 text-text" : "border-line text-text-2 hover:border-line-2",
                )}
              >
                {s.title ?? s.book_id}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="On what? (optional: e.g. death, duty, love)"
              aria-label="Topic"
              className="min-w-0 flex-1 border-b border-line-2 bg-transparent py-1.5 font-serif text-[16px] text-text placeholder:text-text-3 focus:border-[#e4572e]/60 focus:outline-none"
            />
            <Button
              variant="primary"
              disabled={table.busy || !chosen}
              onClick={() =>
                void table.run(() =>
                  studyApi.thinkers(bookId, { position, others: shelf.map(({ book_id, position: p }) => ({ book_id, position: p })), other_book_id: chosen, topic: topic.trim() || undefined, language }),
                )
              }
            >
              Seat them
            </Button>
          </div>
        </>
      )}
      {table.busy && <Thinking label="Setting the table" steps={["Finding where both books touch the question", "Letting each author speak from their own pages", "Checking every quote"]} />}
      <Failure error={table.error} onRetry={table.retry} />
      {t && !t.available && <p className="mt-4 text-sm text-text-3">{t.reason}</p>}
      {t && t.available && (
        <div className="mt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="font-serif text-lg text-text italic">{t.topic}</p>
            <Outside>{t.label}</Outside>
          </div>
          <div className="relative">
            <span aria-hidden className="absolute top-0 bottom-0 left-1/2 hidden w-px bg-line sm:block" />
            <ol className="space-y-4">
              {t.turns.map((turn, i) => (
                <motion.li
                  key={i}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ ease, delay: i * 0.15 }}
                  className={cx("sm:w-[calc(50%-14px)]", turn.speaker === "B" && "sm:ml-auto")}
                >
                  <div className="label mb-1" style={{ color: turn.speaker === "A" ? "#7cc4ff" : "#5fd3b0" }}>
                    {turn.book}
                  </div>
                  <p className="font-serif text-[16.5px] leading-relaxed text-text">{turn.text}</p>
                  <SourceChip source={turn.source} onJump={turn.speaker === "A" ? onJump : undefined} compact />
                </motion.li>
              ))}
            </ol>
          </div>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {t.where_they_meet && (
              <div className="rounded-lg border border-line p-3">
                <div className="label mb-1">Where they meet</div>
                <p className="text-sm text-text-2">{t.where_they_meet}</p>
              </div>
            )}
            {t.where_they_split && (
              <div className="rounded-lg border border-line p-3">
                <div className="label mb-1">Where they split</div>
                <p className="text-sm text-text-2">{t.where_they_split}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
