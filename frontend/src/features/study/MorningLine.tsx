import { studyApi } from "@/lib/api-study";
import { t, useT } from "@/i18n";
import { Button, Kicker, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Listen } from "./_shared";

/** Today card: one kept line, stable for the day. It comes from a page the reader already read. */
export default function MorningLine({ bookId, language, onJump }: FeatureProps) {
  useT();
  const line = useLoad(() => studyApi.morningLine({ language, voice: true }), [language]);
  return (
    <Loaded state={line} label="Picking a line you kept…">
      {(d) =>
        !d.available ? (
          <p className="font-serif text-xl text-ivory-3 italic">{t("you.morning_empty", "Keep a line that hits you. It comes back one morning.")}</p>
        ) : (
          <Arrive className="space-y-3">
            <Kicker>{t("today.morning_line", "Morning line")}</Kicker>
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
