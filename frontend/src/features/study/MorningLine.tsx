import { studyApi } from "@/lib/api-study";
import { Button, Empty, Kicker, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Listen } from "./_shared";

/** Today card: one kept line, stable for the day. It comes from a page the reader already read. */
export default function MorningLine({ bookId, language, onJump }: FeatureProps) {
  const line = useLoad(() => studyApi.morningLine({ language, voice: true }), [language]);
  return (
    <Loaded state={line} label="Picking a line you kept…">
      {(d) =>
        !d.available ? (
          <Empty>Keep a line that hits you. It comes back one morning.</Empty>
        ) : (
          <Arrive className="space-y-3">
            <Kicker>Morning line</Kicker>
            <p className="font-serif text-2xl leading-snug text-ivory">{d.line}</p>
            <div className="readout">{d.role ? `${d.role} · ` : ""}{d.book_title} · {d.chapter_title}</div>
            {d.note && <p className="text-sm text-maroon-3">{d.note}</p>}
            <div className="flex items-center gap-4">
              <Listen audios={d.audios} />
              {/* the reader can only jump within the open book */}
              {d.book_id === bookId && <Button tone="quiet" onClick={() => onJump(d.position)}>Open the page</Button>}
            </div>
          </Arrive>
        )
      }
    </Loaded>
  );
}
