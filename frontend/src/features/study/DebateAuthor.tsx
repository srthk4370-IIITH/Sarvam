import { useEffect, useRef, useState } from "react";
import { studyApi, type ChatTurn, type DebateReply } from "@/lib/api-study";
import { Mic } from "@/reader/Mic";
import { Button, Empty, ErrorLine, Field, Kicker, cx } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Listen, Src, Wait, useRun } from "./_shared";

type Line = ChatTurn & { reply?: DebateReply };

export default function DebateAuthor({ bookId, position, chapter, language, onJump }: FeatureProps) {
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [micErr, setMicErr] = useState("");
  const call = useRun<DebateReply>();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [lines.length, call.busy]);

  async function send() {
    const m = text.trim();
    if (!m || call.busy) return;
    // a turn whose reply failed stays out of the history
    const history: ChatTurn[] = lines.filter((l, i) => l.role === "assistant" || lines[i + 1]?.role === "assistant").map(({ role, content }) => ({ role, content }));
    setLines((l) => [...l, { role: "user", content: m }]);
    setText("");
    const push = (r: DebateReply) => setLines((l) => [...l, { role: "assistant", content: r.reply, reply: r }]);
    await call.run(async () => {
      const r = await studyApi.debate(bookId, { position, message: m, history, chapter, language });
      push(r);
      return r;
    });
  }
  const author = lines.find((l) => l.reply)?.reply?.author;

  return (
    <div className="space-y-4">
      <Kicker>{author ? `You vs ${author}` : "Make your case"}</Kicker>
      {!lines.length && <Empty>Disagree with something? Say it. The author answers only from what you have read, in their own words.</Empty>}
      {lines.map((l, i) => (
        <Arrive key={i} className={cx("rounded-xl border px-4 py-3", l.role === "user" ? "ml-8 border-maroon-3/40 bg-maroon/10" : "mr-6 border-line-2")}>
          <div className="readout mb-1 flex justify-between">
            <span>{l.role === "user" ? "You" : l.reply?.author}</span>
            {l.reply?.conceded && <span className="text-maroon-3">concedes your point</span>}
          </div>
          <p className={cx("text-ivory", l.role === "user" ? "text-[15px]" : "font-serif text-[17px] leading-relaxed")}>{l.content}</p>
          {l.reply && (
            <div className="mt-2 space-y-2">
              {l.reply.quotes.map((q, qi) => <Src key={qi} source={q} onJump={onJump} />)}
              <Listen audios={l.reply.audios} />
            </div>
          )}
        </Arrive>
      ))}
      <Wait state={call} steps={["The author is looking for their words…", "Weighing your point…"]} />
      <div ref={end} className="space-y-2">
        <Field multiline value={text} onChange={setText} placeholder="I'm not convinced, because…" />
        <div className="flex items-center gap-2">
          <Button tone="wax" disabled={!text.trim() || call.busy} onClick={() => void send()}>Argue</Button>
          <Mic language={language} onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} onError={setMicErr} />
        </div>
        {micErr && <ErrorLine>{micErr}</ErrorLine>}
      </div>
    </div>
  );
}
