import { Pause, Play } from "lucide-react";
import { useState } from "react";
import { companionApi } from "@/lib/api";
import { readingApi, type DepthRecap, type RecapDepth } from "@/lib/api-reading";
import { BookQuote, Button, Choice, Empty, ErrorLine, Field, Ink, Kicker, Reveal } from "../kit";
import type { FeatureProps } from "../types";
import { HoldMic, useAction, usePlayer } from "./lib";

/** 1.14 / 2.20: tell what you remember first, or just hear it; depth by time away or by choice. */
function Previously({ bookId, book, position, language, onClose, onJump, awayMs }: FeatureProps & { awayMs?: number }) {
  const days = awayMs === undefined ? null : awayMs / 86_400_000;
  const auto: RecapDepth | null = days === null ? null : days > 3 ? "full" : "short";
  const lineOnly = days !== null && days < 1;
  const [mode, setMode] = useState<"choose" | "tell" | "recap">("choose");
  const [depth, setDepth] = useState<RecapDepth>(auto ?? "short");
  const [said, setSaid] = useState("");
  const recap = useAction<DepthRecap>();
  const check = useAction<{ missed: string[]; message: string }>();
  const player = usePlayer();

  const fetchRecap = async (d: RecapDepth) => {
    setMode("recap");
    setDepth(d);
    player.stop();
    const r = await recap.run(() => readingApi.recapDepth(bookId, position, d, language, !lineOnly && d !== "full"));
    if (r?.audios.length) player.play(r.audios);
  };
  const tell = () => said.trim() && void check.run(() => companionApi.recapCheck(bookId, said.trim(), position));
  const hear = (audio: Blob) =>
    void check.run(async () => {
      const t = (await companionApi.stt(audio, language)).text.trim();
      setSaid(t);
      return companionApi.recapCheck(bookId, t, position);
    });
  if (!bookId) return <Empty>Open a book; when you come back to it, this remembers for you.</Empty>;
  const d = recap.busy ? null : recap.data;
  return (
    <div className="space-y-4">
      <div>
        <Kicker decode>{days === null ? "Where you are" : "Welcome back"}</Kicker>
        <h3 className="mt-1 font-serif text-2xl text-ivory">Previously in <em>{book?.title ?? "your book"}</em></h3>
      </div>
      {mode === "choose" && (
        <div className="space-y-2">
          <Button tone="wax" onClick={() => setMode("tell")}>Let me tell you first</Button>
          <p className="text-sm text-ivory-3">Say what you remember; the gaps get filled.</p>
          <Button tone="ghost" onClick={() => void fetchRecap(depth)}>{lineOnly ? "Just show my last line" : "Just recap"}</Button>
        </div>
      )}
      {mode === "tell" && !check.data && (
        <div className="space-y-3">
          <Field multiline value={said} onChange={setSaid} placeholder="Last time…" />
          <HoldMic label="Or hold and say it" disabled={check.busy} onAudio={hear} />
          <Button tone="wax" disabled={!said.trim() || check.busy} onClick={tell}>That's what I remember</Button>
        </div>
      )}
      {check.busy && <Ink label="comparing with what you read…" />}
      {check.error && <ErrorLine>{check.error}</ErrorLine>}
      {mode === "tell" && check.data && (
        <Reveal show>
          <div className="space-y-3">
            <p className="font-serif text-maroon-3 italic">{said}</p>
            <p className="font-serif text-[17px] text-ivory">{check.data.message}</p>
            <ul className="space-y-1.5">
              {check.data.missed.map((m, i) => <li key={i} className="border-l border-ivory-3/30 pl-3 font-serif text-ivory-2">{m}</li>)}
            </ul>
          </div>
        </Reveal>
      )}
      {mode === "recap" && (
        <div className="space-y-3">
          {!lineOnly && <Choice id="recap" value={depth} onChange={(v) => void fetchRecap(v)} options={[{ id: "short", label: "30 s" }, { id: "medium", label: "1 min" }, { id: "full", label: "Everything" }]} />}
          {recap.busy && <Ink label="remembering where you were…" />}
          {recap.error && <ErrorLine onRetry={() => void fetchRecap(depth)}>{recap.error}</ErrorLine>}
          {d && (
            <Reveal show>
              <div className="space-y-3">
                {!lineOnly &&
                  (d.chapters.length ? (
                    d.chapters.map((c) => (
                      <div key={c.title}>
                        <Kicker>{c.title}</Kicker>
                        <p className="mt-1 font-serif text-[16px] text-ivory">{c.recap}</p>
                      </div>
                    ))
                  ) : (
                    <p className="font-serif text-[17px] leading-relaxed text-ivory">{d.recap}</p>
                  ))}
                {d.last_line && (
                  <>
                    <Kicker tone="accent">WHERE YOU STOPPED</Kicker>
                    <BookQuote text={d.last_line} position={position} onJump={(p) => (onJump(p), onClose())} />
                  </>
                )}
                {d.audios.length > 0 && (
                  <Button tone="ghost" onClick={() => (player.playing ? player.stop() : player.play(d.audios))}>
                    {player.playing ? <><Pause size={13} /> Pause</> : <><Play size={13} /> Listen</>}
                  </Button>
                )}
              </div>
            </Reveal>
          )}
        </div>
      )}
      <Button tone={mode === "choose" ? "quiet" : "wax"} onClick={() => (player.stop(), onClose())}>
        {mode === "choose" ? "Skip, take me to my page" : "Back to the book"}
      </Button>
    </div>
  );
}

export function PreviouslyMoment(props: FeatureProps & { awayMs: number }) {
  return <Previously {...props} />;
}
export default function Recap(props: FeatureProps) {
  return <Previously {...props} />;
}
