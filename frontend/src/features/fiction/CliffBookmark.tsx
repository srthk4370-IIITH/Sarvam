import { motion } from "motion/react";
import { CornerUpLeft } from "lucide-react";
import { fictionApi } from "@/lib/api-fiction";
import { Block, Button, Empty, Kicker, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** F6: call when listening stops (pause, app hidden, session end). Fire and forget. */
export function saveCliff(bookId: string, position: number) {
  return fictionApi.saveCliff(bookId, position).catch(() => null);
}

/** F6: resume one beat before where the audio stopped, with the lead-in shown. */
export default function CliffBookmark({ bookId, onJump, onClose }: FeatureProps) {
  const state = useLoad(() => fictionApi.cliff(bookId), [bookId]);
  return (
    <Block kicker="CLIFF BOOKMARK" title="Where you stopped listening">
      <Loaded state={state} label="finding your place…">
        {(c) =>
          c.stopped_at == null || c.resume_at == null ? (
            <Empty>Listen a while; when you stop, your place is kept here, one beat early.</Empty>
          ) : (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="space-y-3 rounded-2xl border border-maroon-3/40 bg-maroon/10 p-4">
              {c.chapter != null && <Kicker tone="accent">{`chapter ${c.chapter} · page ${c.page ?? 1}`}</Kicker>}
              {c.lead_in && <p className="font-serif text-lg leading-relaxed text-ivory italic">“{c.lead_in}”</p>}
              <Button
                tone="wax"
                onClick={() => {
                  onJump(c.resume_at!);
                  onClose();
                }}
              >
                <CornerUpLeft size={14} /> Pick up one beat before
              </Button>
            </motion.div>
          )
        }
      </Loaded>
    </Block>
  );
}
