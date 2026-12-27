import { Check } from "lucide-react";
import { useState } from "react";
import { readingApi, type MetaSuggestion } from "@/lib/api-reading";
import { Button, ErrorLine, Field, Kicker, Loaded, useLoad } from "../kit";
import { useAction } from "./lib";

/** 1.7: one-tap confirm of the title and author read from the title page. */
export function MetaConfirm({ bookId, onConfirmed }: { bookId: string; onConfirmed?: () => void }) {
  const state = useLoad(() => readingApi.metaSuggest(bookId), [bookId]);
  return <Loaded state={state} label="reading the title page…">{(m) => <Form key={bookId} bookId={bookId} m={m} onConfirmed={onConfirmed} />}</Loaded>;
}

function Form({ bookId, m, onConfirmed }: { bookId: string; m: MetaSuggestion; onConfirmed?: () => void }) {
  const [title, setTitle] = useState(m.suggested.title ?? m.current.title);
  const [author, setAuthor] = useState(m.suggested.author ?? m.current.author ?? "");
  const [cover, setCover] = useState(true);
  const save = useAction<unknown>();
  return (
    <div className="space-y-3">
      <Kicker>IS THIS RIGHT?</Kicker>
      <div className="flex gap-3">
        {cover && <img src={readingApi.coverUrl(bookId)} alt="" onError={() => setCover(false)} className="h-32 w-24 rounded-md border border-line object-cover" />}
        <div className="flex-1 space-y-2">
          <Field value={title} onChange={setTitle} placeholder="Title" />
          <Field value={author} onChange={setAuthor} placeholder="Author" />
        </div>
      </div>
      {m.evidence && <p className="text-xs text-ivory-3">Found: “{m.evidence}”</p>}
      <Button tone={save.data ? "ghost" : "wax"} disabled={!title.trim() || save.busy} onClick={() => void save.run(() => readingApi.metaConfirm(bookId, title, author || null)).then((r) => r && onConfirmed?.())}>
        {save.data ? <><Check size={13} /> Saved</> : "Looks right"}
      </Button>
      {save.error && <ErrorLine>{save.error}</ErrorLine>}
    </div>
  );
}
