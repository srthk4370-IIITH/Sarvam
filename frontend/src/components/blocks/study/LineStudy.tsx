"use client";

/**
 * P1 line meanings + P2 many readings of a line, for one line of poetry or drama.
 * Meaning: plain sense, tone, devices, hard words (never what happens later).
 * Readings: 3-4 interpretations through different lenses, unranked; the reader picks one or writes their own
 * (their choice is marked in vermilion: it is theirs).
 */

import { BookOpenText, Check, Layers } from "lucide-react";
import { useEffect, useState } from "react";
import { studyApi, type LineMeaning, type MyReading, type Readings } from "@/lib/api-study";
import { Button, Segmented, cx } from "@/components/ui";
import { Failure, Panel, SourceChip, TextBox, Thinking, useAsync, type StudyProps } from "./kit";

export function LineStudy({
  bookId,
  position,
  language = "en-IN",
  onJump,
  linePosition,
  initialTab = "meaning",
}: StudyProps & { linePosition: number; initialTab?: "meaning" | "readings" }) {
  const [tab, setTab] = useState<"meaning" | "readings">(initialTab);
  const meaning = useAsync<LineMeaning>();
  const readings = useAsync<Readings>();
  const [mine, setMine] = useState<MyReading | null>(null);
  const [own, setOwn] = useState("");
  const [saveErr, setSaveErr] = useState<unknown>(null);
  const loadM = meaning.run;
  const loadR = readings.run;

  useEffect(() => {
    if (tab === "meaning") void loadM(() => studyApi.line(bookId, linePosition, position, language));
    else
      void loadR(async () => {
        const r = await studyApi.readings(bookId, linePosition, position, language);
        setMine(r.mine);
        return r;
      });
  }, [tab, bookId, linePosition, position, language, loadM, loadR]);

  async function pick(p: { lens?: string; reading?: string; own?: string }) {
    setSaveErr(null);
    try {
      setMine((await studyApi.pickReading(bookId, linePosition, p)).mine);
      setOwn("");
    } catch (e) {
      setSaveErr(e);
    }
  }

  const line = meaning.data?.line ?? readings.data?.line;
  const role = meaning.data?.role ?? readings.data?.role;
  return (
    <Panel kicker={role ? `${role} · line` : "This line"} title={undefined}>
      {line && <blockquote className="mb-4 font-serif text-[21px] leading-snug text-text">{line}</blockquote>}
      <Segmented
        label="Line view"
        value={tab}
        onChange={setTab}
        options={[
          { value: "meaning", label: "Meaning" },
          { value: "readings", label: "Many readings" },
        ]}
      />
      <div className="mt-4">
        {tab === "meaning" && (
          <>
            {meaning.busy && <Thinking label="Reading the line in its place" />}
            <Failure error={meaning.error} onRetry={meaning.retry} />
            {meaning.data && !meaning.busy && (
              <div>
                <p className="text-[15.5px] leading-relaxed text-text">{meaning.data.meaning}</p>
                {meaning.data.tone && (
                  <p className="mt-2">
                    <span className="label mr-2">Tone</span>
                    <span className="font-serif text-text-2 italic">{meaning.data.tone}</span>
                  </p>
                )}
                {meaning.data.devices.length > 0 && (
                  <div className="mt-4">
                    <div className="label mb-1.5">Devices</div>
                    <ul className="flex flex-wrap gap-2">
                      {meaning.data.devices.map((d, i) => (
                        <li key={i} className="rounded-full border border-line px-3 py-1 text-xs text-text-2">
                          <span className="text-ideas">{d.name}</span> · <span className="font-serif italic">{d.where}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {meaning.data.words.length > 0 && (
                  <dl className="mt-4 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                    {meaning.data.words.map((w, i) => (
                      <div key={i}>
                        <dt className="font-serif text-text">{w.word}</dt>
                        <dd className="text-xs text-text-3">{w.meaning}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}
          </>
        )}
        {tab === "readings" && (
          <>
            {readings.busy && <Thinking label="Gathering different ways to read it" />}
            <Failure error={readings.error} onRetry={readings.retry} />
            {readings.data && !readings.busy && (
              <div>
                <p className="label mb-3 flex items-center gap-1.5">
                  <Layers size={11} /> {readings.data.label}
                </p>
                <ul className="space-y-2">
                  {readings.data.readings.map((r, i) => {
                    const chosen = mine && !mine.own && mine.reading === r.reading;
                    return (
                      <li key={i}>
                        <button
                          onClick={() => void pick({ lens: r.lens, reading: r.reading })}
                          aria-pressed={Boolean(chosen)}
                          className={cx(
                            "w-full rounded-xl border p-3 text-left transition",
                            chosen ? "border-[#e4572e]/60 bg-[#e4572e]/[0.06]" : "border-line hover:border-line-2",
                          )}
                        >
                          <div className="label mb-1 flex items-center justify-between">
                            <span>{r.lens}</span>
                            {chosen && (
                              <span className="flex items-center gap-1 text-[#e4572e]">
                                <Check size={11} /> your reading
                              </span>
                            )}
                          </div>
                          <p className="text-[15px] text-text">{r.reading}</p>
                        </button>
                        {r.source && r.source.text !== line && <SourceChip source={r.source} onJump={onJump} compact />}
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-4">
                  {mine?.own ? (
                    <div className="rounded-xl border border-[#e4572e]/60 bg-[#e4572e]/[0.06] p-3">
                      <div className="label mb-1 text-[#e4572e]">Your own reading</div>
                      <p className="font-serif text-[16px] text-text">{mine.reading}</p>
                    </div>
                  ) : null}
                  <div className="mt-3">
                    <TextBox label="Your own reading" value={own} onChange={setOwn} rows={2} placeholder="Or read it your own way…" onSubmit={() => own.trim() && void pick({ own: own.trim() })} />
                    <Button variant="ghost" className="mt-2" disabled={!own.trim()} onClick={() => void pick({ own: own.trim() })}>
                      <BookOpenText size={14} /> Keep my reading
                    </Button>
                  </div>
                  <Failure error={saveErr} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
