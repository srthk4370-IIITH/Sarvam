import { companionApi, type PhotoMatch } from "@/lib/api";
import { Button, Card, Empty, ErrorLine, Ink, Kicker, Reveal } from "../kit";
import type { FeatureProps } from "../types";
import { CaptureCheckCard } from "./CaptureCheck";
import { useAction } from "./lib";

/** 1.4: snap the paper page you're on; it becomes your place. */
export function SnapMyPage({ bookId, onJump, onClose }: FeatureProps) {
  const call = useAction<PhotoMatch>();
  if (!bookId) return <Empty>Open a book, then photograph the paper page you are on.</Empty>;
  const m = call.busy ? null : call.data;
  return (
    <div className="space-y-3">
      <CaptureCheckCard acceptLabel="Find my page" onAccept={(f) => void call.run(() => companionApi.positionFromPhoto(bookId, f))} />
      {call.busy && <Ink label="reading your page and finding it in the book…" />}
      {call.error && <ErrorLine>{call.error}</ErrorLine>}
      {m && (
        <Reveal show>
          <Card tone="yours">
            <Kicker>{m.confidence < 0.6 ? "BEST GUESS" : "FOUND YOU"}</Kicker>
            <p className="mt-1 font-serif text-lg text-ivory">{m.chapter_title}, page {m.page + 1}</p>
            <div className="mt-2">
              <Button tone="wax" onClick={() => (onJump(m.position), onClose())}>Take me there</Button>
            </div>
          </Card>
        </Reveal>
      )}
    </div>
  );
}
export default SnapMyPage;
