import { Feather, Play } from "lucide-react";
import { useState } from "react";
import { readingApi, type JournalEntry, type JournalSummary } from "@/lib/api-reading";
import { Button, Card, Empty, ErrorLine, Field, Ink, Kicker, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { HoldMic, useAction, usePlayer } from "./lib";

/** 2.19: voice or typed notes per chapter, and a summary in the reader's own words. */
export default function BookJournal({ bookId, position, language, onJump }: FeatureProps) {
  const state = useLoad(() => readingApi.journal(bookId, position), [bookId]);
  const add = useAction<JournalEntry>();
  const sum = useAction<JournalSummary>();
  const [text, setText] = useState("");
  const player = usePlayer();
  if (!bookId) return <Empty>Open a book; what you say about it collects here.</Empty>;
  const save = async (input: { audio?: Blob; text?: string }) => {
    const e = await add.run(() => readingApi.journalAdd(bookId, position, input));
    if (!e) return;
    state.setData((d) => ({ summary: d?.summary ?? null, entries: [...(d?.entries ?? []), e] }));
    setText("");
  };
  return (
    <div className="space-y-4">
      <HoldMic label="Hold to record a note" disabled={add.busy} onAudio={(audio) => void save({ audio })} />
      <Field value={text} onChange={setText} onSubmit={() => text.trim() && void save({ text })} placeholder="Or type a thought" />
      {text.trim() && <Button tone="wax" disabled={add.busy} onClick={() => void save({ text })}>Keep it</Button>}
      {add.busy && <Ink label="writing down what you said…" />}
      {add.error && <ErrorLine>{add.error}</ErrorLine>}
      <Loaded state={state} label="opening your journal…">
        {(j) => {
          const summary = sum.data ?? j.summary;
          if (!j.entries.length) return <Empty>Say one thing you thought on this page. It waits here, under its chapter.</Empty>;
          return (
            <div className="space-y-3">
              {[...j.entries].reverse().map((e, i) => (
                <Card key={e.id} tone="yours" i={i}>
                  <div className="flex items-center justify-between gap-2">
                    <button onClick={() => onJump(e.position)} className="readout text-[10px] hover:text-ivory">{e.chapter_title.toUpperCase()}</button>
                    {e.has_audio && (
                      <button aria-label="Play your note" onClick={() => player.play([readingApi.journalAudioUrl(bookId, e.id)])} className="text-maroon-3">
                        <Play size={13} />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 font-serif text-[16px] text-ivory">{e.text}</p>
                </Card>
              ))}
              {summary && (
                <div className="space-y-1 border-t border-line pt-3">
                  <Kicker>YOUR SUMMARY</Kicker>
                  <p className="font-serif text-[17px] leading-relaxed text-ivory">{summary.text}</p>
                </div>
              )}
              <Button tone="ghost" disabled={sum.busy} onClick={() => void sum.run(() => readingApi.journalSummary(bookId, language))}>
                <Feather size={13} /> {summary ? "Rewrite my summary" : "Make my summary"}
              </Button>
              {sum.busy && <Ink label="gathering your words…" />}
              {sum.error && <ErrorLine>{sum.error}</ErrorLine>}
            </div>
          );
        }}
      </Loaded>
    </div>
  );
}
