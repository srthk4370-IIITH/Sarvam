"use client";

/**
 * I3 Steelman me: the reader states a view; the app builds the strongest author-side case against it from
 * the pages read (with verified quotes); the reader rebuts; Prism shows which points the rebuttal answered
 * and which still stand. Feedback on the argument, not a score to chase.
 */

import { motion } from "motion/react";
import { Check, Shield } from "lucide-react";
import { useState } from "react";
import { studyApi, type Rebuttal, type Steelman as Steel } from "@/lib/api-study";
import { Button, cx, ease } from "@/components/ui";
import { Failure, Panel, SourceChip, TextBox, Thinking, useAsync, type StudyProps } from "./kit";

export function Steelman({ bookId, position, chapter, language = "en-IN", onJump }: StudyProps) {
  const [view, setView] = useState("");
  const [reb, setReb] = useState("");
  const steel = useAsync<Steel>();
  const rebut = useAsync<Rebuttal>();
  const s = steel.data;
  const r = rebut.data;

  return (
    <Panel kicker="Steelman me" title="The strongest case against you" aside={<Shield size={18} className="text-text-3" aria-hidden />}>
      {!s && (
        <>
          <TextBox label="Your view" value={view} onChange={setView} rows={2} placeholder="What do you believe about this? e.g. ‘Ambition is worth the cost.’" />
          <Button variant="primary" className="mt-2" disabled={!view.trim() || steel.busy} onClick={() => void steel.run(() => studyApi.steelman(bookId, position, view.trim(), chapter, language))}>
            Build the case against me
          </Button>
        </>
      )}
      {steel.busy && <Thinking label="Building the author's best case" steps={["Finding passages that bear on your view", "Building the most charitable case", "Checking quotes against the text"]} />}
      <Failure error={steel.error} onRetry={steel.retry} />
      {s && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ease }}>
          <div className="mb-3 rounded-xl border border-[#e4572e]/30 px-4 py-2">
            <div className="label mb-0.5">Your view</div>
            <p className="text-[15px] text-text">{s.view}</p>
          </div>
          <p className="font-serif text-[18px] leading-relaxed text-text">{s.case}</p>
          <ol className="mt-4 space-y-3">
            {s.points.map((p, i) => {
              const standing = r?.standing.includes(p.point);
              const answered = r?.addressed.includes(p.point);
              return (
                <li key={i} className={cx("rounded-xl border p-3", answered ? "border-line-2 bg-surface" : "border-line", standing && "border-dashed")}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm text-text">
                      <span className="readout mr-2 text-text-3">{i + 1}</span>
                      {p.point}
                    </p>
                    {r && (
                      <span className={cx("label shrink-0", answered ? "text-[#e4572e]" : "text-text-3")}>
                        {answered ? (
                          <span className="flex items-center gap-1">
                            <Check size={11} /> answered
                          </span>
                        ) : (
                          "still stands"
                        )}
                      </span>
                    )}
                  </div>
                  <SourceChip source={p.source} onJump={onJump} compact />
                </li>
              );
            })}
          </ol>
          {!r && (
            <div className="mt-4">
              <TextBox label="Your rebuttal" value={reb} onChange={setReb} rows={3} placeholder="Answer the strongest point, not the weakest…" />
              <Button variant="primary" className="mt-2" disabled={!reb.trim() || rebut.busy} onClick={() => void rebut.run(() => studyApi.rebut(bookId, s.id, reb.trim(), language))}>
                Rebut
              </Button>
            </div>
          )}
          {rebut.busy && <Thinking label="Prism is weighing your rebuttal against each point" />}
          <Failure error={rebut.error} onRetry={rebut.retry} />
          {r && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ease }} className="mt-4 border-t border-line pt-4">
              <div className="flex items-center gap-3">
                <div className="flex gap-1" aria-label={r.label}>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span key={i} className={cx("h-1 w-6 rounded-full", i <= r.level ? "bg-[#e4572e]" : "bg-line-2")} />
                  ))}
                </div>
                <span className="label text-[#e4572e]">{r.label}</span>
              </div>
              {r.reply && <p className="mt-3 font-serif text-[17px] text-text-2 italic">“{r.reply}”</p>}
              <Button
                variant="quiet"
                className="mt-3"
                onClick={() => {
                  steel.setData(null);
                  rebut.setData(null);
                  setReb("");
                }}
              >
                Try another view
              </Button>
            </motion.div>
          )}
        </motion.div>
      )}
    </Panel>
  );
}
