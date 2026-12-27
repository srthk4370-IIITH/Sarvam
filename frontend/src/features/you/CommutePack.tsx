import { motion } from "motion/react";
import { CloudDownload, WifiOff } from "lucide-react";
import { useState } from "react";
import { local } from "@/lib/local";
import type { FeatureProps } from "../types";
import { Button, Empty, ErrorLine, Kicker, cx } from "../kit";
import { Select, readingLanguage, target, useBooks } from "./common";
import { useOfflinePack } from "./offline";

/** G8 "Offline tonight": the next stretch's pages and narration, saved for where the signal drops. */
export default function CommutePack(props: FeatureProps) {
  const current = target(props.bookId, props.position);
  const books = useBooks();
  const [picked, setPicked] = useState("");
  const bookId = picked || current.bookId;
  const position = bookId === current.bookId ? current.position : (local.spot(bookId)?.position ?? 0);
  const { pack, done, state, error, download } = useOfflinePack(bookId, position, props.language || readingLanguage());

  if (!bookId) return <Empty>Start a book and its next stretch can travel with you.</Empty>;
  const total = pack?.urls.length ?? 0;
  return (
    <div className="space-y-4">
      {books.length > 1 && <Select label="Book" value={bookId} onChange={setPicked} options={books.map((b) => ({ id: b.id, label: b.title }))} />}
      <p className="font-serif text-lg text-ivory-2">The next stretch, up to the end of the chapter, with the narrator's voice. For where the signal drops.</p>
      {state !== "ready" && (
        <Button tone="wax" disabled={state === "saving"} onClick={() => void download()}>
          <CloudDownload size={14} />
          {state !== "saving" ? `Save ${books.find((b) => b.id === bookId)?.title ?? "it"} for tonight` : pack ? `Saving ${done} of ${total}` : "Starting: recording the voice…"}
        </Button>
      )}
      {state === "saving" && (
        <div className="flex gap-1">
          {Array.from({ length: total }, (_, i) => <span key={i} className={cx("h-1 flex-1 rounded-full", i < done ? "bg-maroon-3" : "bg-white/10")} />)}
        </div>
      )}
      {state === "ready" && pack && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-maroon-3/40 bg-maroon/10 p-4">
          <p className="flex items-center gap-2 text-sm text-ivory"><WifiOff size={14} /> Ready offline: {pack.pages.length} pages, {Math.round(pack.minutes_listening)} minutes of listening.</p>
          <Kicker>{`${pack.pages[0]?.chapter_title ?? pack.title} · ${Math.round(pack.minutes_reading)} min reading`}</Kicker>
        </motion.div>
      )}
      {error && <ErrorLine onRetry={() => void download()}>{error}</ErrorLine>}
    </div>
  );
}
