"use client";

/**
 * I2 Debate the author: the author argues back from the pages the reader has read (quotes verified),
 * concedes when the reader lands a point, and refuses to argue from chapters not yet read.
 */

import { motion } from "motion/react";
import { CornerDownLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { studyApi, type ChatTurn, type DebateReply } from "@/lib/api-study";
import { MicButton } from "@/components/reader/MicButton";
import { Button, ease } from "@/components/ui";
import { Failure, ListenButton, Panel, SourceChip, TextBox, Thinking, useAsync, type StudyProps } from "./kit";

type Line = ChatTurn & { reply?: DebateReply };

export function DebateAuthor({ bookId, position, chapter, language = "en-IN", onJump, voice = false }: StudyProps & { voice?: boolean }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [micErr, setMicErr] = useState("");
  const call = useAsync<DebateReply>();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), [lines.length, call.busy]);

  async function send() {
    const m = text.trim();
    if (!m || call.busy) return;
    const history: ChatTurn[] = lines.map(({ role, content }) => ({ role, content }));
    setLines((l) => [...l, { role: "user", content: m }]);
    setText("");
    const r = await call.run(() => studyApi.debate(bookId, { position, message: m, history, chapter, language, voice }));
    if (r) setLines((l) => [...l, { role: "assistant", content: r.reply, reply: r }]);
  }

  const author = lines.find((l) => l.reply)?.reply?.author;
  return (
    <Panel kicker="Debate the author" title={author ? `You vs ${author}` : "Make your case"}>
      {!lines.length && (
        <p className="mb-3 text-sm text-text-2">
          Disagree with something? Say it. The author answers only from what you&apos;ve read, quoting their own words.
        </p>
      )}
      <ul className="space-y-3">
        {lines.map((l, i) => (
          <motion.li
            key={i}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ease }}
            className={l.role === "user" ? "ml-10 rounded-xl border border-[#e4572e]/30 px-4 py-3" : "mr-6 rounded-xl border border-line bg-surface px-4 py-3"}
          >
            <div className="label mb-1 flex items-center justify-between">
              <span>{l.role === "user" ? "You" : l.reply?.author ?? "Author"}</span>
              {l.reply?.conceded && <span className="text-text-2">concedes a point</span>}
            </div>
            <p className={l.role === "user" ? "text-[15px] text-text" : "font-serif text-[17px] leading-relaxed text-text"}>{l.content}</p>
            {l.reply?.quotes.map((q, qi) => <SourceChip key={qi} source={q} onJump={onJump} compact />)}
            {l.reply && l.reply.audios.length > 0 && (
              <div className="mt-2">
                <ListenButton clips={l.reply.audios} />
              </div>
            )}
          </motion.li>
        ))}
      </ul>
      {call.busy && (
        <Thinking label="The author is looking for their words" steps={["Searching the pages you've read", "Weighing your point", "Checking nothing comes from later chapters"]} />
      )}
      <Failure error={call.error} onRetry={call.retry} />
      <div ref={end} className="mt-4">
        <TextBox label="Your argument" value={text} onChange={setText} rows={2} placeholder="I'm not convinced, because…" onSubmit={send} />
        <div className="mt-2 flex items-center gap-2">
          <Button variant="primary" disabled={!text.trim() || call.busy} onClick={send}>
            <CornerDownLeft size={14} /> Argue
          </Button>
          <MicButton language={language} onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} onError={setMicErr} />
          {micErr && <span className="text-xs text-text-3">{micErr}</span>}
        </div>
      </div>
    </Panel>
  );
}
