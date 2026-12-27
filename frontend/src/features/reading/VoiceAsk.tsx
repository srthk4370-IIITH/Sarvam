import { Pin } from "lucide-react";
import { useState } from "react";
import { companionApi, errorText, type HelpLevel } from "@/lib/api";
import { readingApi, type AskInResponse } from "@/lib/api-reading";
import { local } from "@/lib/local";
import { BookQuote, Button, Choice, Empty, ErrorLine, Field, Ink, Kicker, Reveal } from "../kit";
import type { FeatureProps } from "../types";
import { HoldMic, LangPick, clip, langName, useAction, usePlayer } from "./lib";
import SpoilerUnlock from "./SpoilerUnlock";

/** 2.13: read in one language, ask and hear the answer in another. */
export default function VoiceAsk(props: FeatureProps) {
  const { bookId, position, language, onJump } = props;
  const [lang, setLang] = useState(() => local.get<string>("askLang", language));
  const [help, setHelp] = useState<HelpLevel>("companion");
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const [pinned, setPinned] = useState("");
  const call = useAction<AskInResponse>();
  const player = usePlayer();
  if (!bookId) return <Empty>Open a book, then ask about it in whichever language you think in.</Empty>;

  const show = async (fn: () => Promise<AskInResponse>, typed?: string) => {
    player.stop();
    setPinned("");
    const r = await call.run(fn);
    if (!r) return;
    setAsked(typed ?? r.heard?.text ?? "");
    if (r.audios?.length) player.play(r.audios);
  };
  const send = () => text.trim() && void show(() => readingApi.askIn(bookId, text.trim(), position, help, lang), text.trim());
  const r = call.busy ? null : call.data;
  return (
    <div className="space-y-4">
      <LangPick value={lang} onChange={(v) => (setLang(v), local.set("askLang", v))} label="Answer in" />
      <Choice id="ask-help" value={help} onChange={setHelp} options={[{ id: "explorer", label: "Explorer" }, { id: "companion", label: "Companion" }, { id: "guide", label: "Guide" }]} />
      <HoldMic label="Hold and ask in any language" disabled={call.busy} onAudio={(b) => void show(() => readingApi.voiceAsk(bookId, b, position, help, lang))} />
      <Field value={text} onChange={setText} onSubmit={send} placeholder="Or type it, Hinglish is fine" />
      {call.busy && <Ink label="listening, then reading back through your pages…" />}
      {call.error && <ErrorLine>{call.error}</ErrorLine>}
      {r && (
        <Reveal show>
          <div className="space-y-3">
            {r.heard && <p className="readout text-[10px]">HEARD ({langName(r.heard.language) || "?"}): “{r.heard.text}”</p>}
            <p className="font-serif text-[17px] leading-relaxed text-ivory">{r.text}</p>
            {r.audios?.length ? <Button tone="quiet" onClick={() => (player.playing ? player.stop() : player.play(r.audios!))}>{player.playing ? "Stop" : "Hear it again"}</Button> : null}
            {r.sources.slice(0, 2).map((s) => <BookQuote key={s.position} text={clip(s.text, 180)} position={s.position} onJump={onJump} label={`page ${s.page + 1}`} />)}
            {r.kind === "pin" && asked && (
              <>
                {r.pin?.id || pinned === "yes" ? (
                  <Kicker tone="accent">PINNED · THE BOOK WILL CALL YOU BACK</Kicker>
                ) : (
                  <Button tone="ghost" onClick={() => void companionApi.pin(bookId, asked, position).then(() => setPinned("yes"), (e) => setPinned(errorText(e)))}>
                    <Pin size={13} /> Keep it as my question
                  </Button>
                )}
                {pinned && pinned !== "yes" && <ErrorLine>{pinned}</ErrorLine>}
                <SpoilerUnlock key={asked} {...props} language={lang} question={asked} />
              </>
            )}
          </div>
        </Reveal>
      )}
    </div>
  );
}
