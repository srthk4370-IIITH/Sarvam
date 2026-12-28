import { CloudDownload, WifiOff } from "lucide-react";
import { Button, ErrorLine } from "../kit";
import { readingLanguage, target, useBooks } from "./common";
import { useOfflinePack } from "./offline";

/** One chip that names the book it saves (the current one unless told otherwise). */
export default function OfflineTonightChip(props: { bookId?: string; position?: number; language?: string }) {
  const { bookId, position } = target(props.bookId ?? "", props.position ?? 0);
  const title = useBooks().find((b) => b.id === bookId)?.title ?? "this book";
  const { pack, done, state, error, download } = useOfflinePack(bookId, position, props.language ?? readingLanguage());
  if (!bookId) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-1">
      <Button tone="quiet" disabled={state !== "idle"} onClick={() => void download()}>
        {state === "ready" ? <WifiOff size={14} /> : <CloudDownload size={14} />}
        {state === "idle" ? `Save ${title} for offline tonight` : state === "ready" ? `${title} is ready offline` : pack ? `Saving ${title}: ${done} of ${pack.urls.length}` : `Preparing ${title}…`}
      </Button>
      {error && <ErrorLine onRetry={() => void download()}>{error}</ErrorLine>}
    </div>
  );
}
