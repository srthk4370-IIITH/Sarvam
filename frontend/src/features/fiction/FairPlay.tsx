import { motion } from "motion/react";
import { Scale } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type FairPlay as Result } from "@/lib/api-fiction";
import { Count } from "@/ui/fx";
import { Block, BookQuote, Button, Card, Empty, ErrorLine, Ink, Kicker } from "../kit";
import type { FeatureProps } from "../types";

/** M4: after a reveal, which earlier passages really pointed there, and which of them you pinned. */
export default function FairPlay({ bookId, position, onJump }: FeatureProps) {
  const [fair, setFair] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function run() {
    setBusy(true);
    setErr("");
    try {
      setFair(await fictionApi.fairPlay(bookId, position));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block kicker="FAIR-PLAY CHECK" title="Did the book play fair?">
      {!fair && !busy && <Empty>Once something has been revealed, go back through what you read and see which clues were there all along.</Empty>}
      {busy && <Ink label="going back through what you read before the reveal…" />}
      {err && <ErrorLine onRetry={() => void run()}>{err}</ErrorLine>}
      {!busy && (
        <Button tone="wax" onClick={() => void run()}>
          <Scale size={14} /> {fair ? "Check again" : "Run the check"}
        </Button>
      )}
      {fair && !busy && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[
              { n: fair.pointed, label: "clues pointed here", c: "text-ivory" },
              { n: fair.you_pinned, label: "you pinned", c: "text-maroon-3" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-line-2 p-3 text-center">
                <Count value={s.n} className={`font-mono text-4xl ${s.c}`} />
                <Kicker>{s.label}</Kicker>
              </div>
            ))}
          </div>
          <p className="font-serif text-[17px] text-ivory">{fair.message}</p>
          <p className="font-serif text-sm text-ivory-3 italic">{fair.question}</p>
          {fair.outcome && <p className="font-serif text-[15px] text-ivory-2">{fair.outcome}</p>}
          <ol className="space-y-2">
            {fair.clues.map((c, i) => (
              <motion.li key={i} initial={{ opacity: 0, filter: "blur(6px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ delay: 0.3 + i * 0.25 }}>
                <Card tone={c.pinned ? "yours" : undefined}>
                  <Kicker tone={c.pinned ? "accent" : undefined}>{`${c.pinned ? "you pinned" : "slipped past"} · ch ${c.chapter} · ${c.chapter_title}`}</Kicker>
                  <div className="mt-2">
                    <BookQuote text={c.quote} position={c.position} onJump={onJump} />
                  </div>
                  {c.why && <p className="mt-2 text-sm text-ivory-2">{c.why}</p>}
                </Card>
              </motion.li>
            ))}
          </ol>
        </div>
      )}
    </Block>
  );
}
