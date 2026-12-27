import { motion } from "motion/react";
import { Download, Link2, Pause, Play, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { abs, youApi, type TakeCard as Card } from "@/lib/api-you";
import type { FeatureProps } from "../types";
import { Button, ErrorLine, Field, Ink, Kicker, cx } from "../kit";
import { Switch } from "./common";

const MAX_WORDS = 25;

export function Preview({ card }: { card: Card }) {
  const [playing, setPlaying] = useState(false);
  const [note, setNote] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  function toggle() {
    if (!card.clip) return;
    if (!audio.current) {
      audio.current = new Audio(abs(card.clip));
      audio.current.onended = () => setPlaying(false);
    }
    if (playing) audio.current.pause();
    else void audio.current.play().catch(() => setNote("Couldn't play the clip."));
    setPlaying(!playing);
  }
  async function png(): Promise<Blob> {
    let url = "";
    try {
      // Rasterising the SVG in the browser shapes every Indian script correctly.
      url = URL.createObjectURL(new Blob([await (await fetch(abs(card.svg))).text()], { type: "image/svg+xml" }));
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = 1080;
      c.height = 1350;
      c.getContext("2d")?.drawImage(img, 0, 0, 1080, 1350);
      return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
    } catch {
      return (await fetch(abs(card.png))).blob();
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
  async function out(share: boolean) {
    setNote("");
    try {
      const b = await png();
      const file = new File([b], `take-${card.code}.png`, { type: "image/png" });
      const text = `“${card.quote}” — ${card.title}\n\n${card.take}`;
      if (share && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], text });
      if (share) {
        await navigator.clipboard.writeText(text);
        return setNote("Words copied.");
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setNote(errorText(e));
    }
  }
  return (
    <motion.div initial={{ opacity: 0, rotateX: -18, y: 16 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} className="space-y-3">
      <img src={abs(card.svg)} alt={`“${card.quote}” — ${card.title}. ${card.take}`} className="w-full rounded-xl border border-line-2" />
      <div className="flex flex-wrap gap-2">
        {card.clip && <Button onClick={toggle}>{playing ? <Pause size={13} /> : <Play size={13} />} {card.speaker && card.speaker !== "narrator" ? card.speaker : "10 s clip"}</Button>}
        <Button tone="wax" onClick={() => void out(true)}><Share2 size={13} /> Share</Button>
        <Button onClick={() => void out(false)}><Download size={13} /> Save image</Button>
        <Button tone="quiet" onClick={() => navigator.clipboard.writeText(abs(card.png)).then(() => setNote("Link copied.")).catch(() => setNote("Couldn't copy."))}><Link2 size={13} /> Copy link</Button>
      </div>
      <p className="readout">{card.quote_words} WORDS · CARD {card.code}{note && ` · ${note}`}</p>
    </motion.div>
  );
}

/** SH1: a capped quote from pages already read, your take, and a clip in the cast voice. */
export default function TakeCard({ bookId, position, language, selection }: FeatureProps) {
  const [quote, setQuote] = useState(selection?.text ?? "");
  const [take, setTake] = useState("");
  const [clip, setClip] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [card, setCard] = useState<Card | null>(null);
  useEffect(() => {
    setQuote(selection?.text ?? "");
    setCard(null);
  }, [selection?.text]);
  const words = quote.trim() ? quote.trim().split(/\s+/).length : 0;
  async function make() {
    setBusy(true);
    setError("");
    try {
      // the wall is the furthest sentence read, which always covers the selection
      setCard(await youApi.createCard({ book_id: bookId, position: Math.max(position, selection?.position ?? 0), take: take.trim(), quote: quote.trim() || undefined, clip, language }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (card)
    return (
      <div className="space-y-3">
        <Preview card={card} />
        <Button tone="quiet" onClick={() => setCard(null)}>Change it</Button>
      </div>
    );
  return (
    <div className="space-y-4">
      <div>
        <Kicker>The line</Kicker>
        <Field value={quote} onChange={setQuote} multiline placeholder="Leave empty and one is picked from your page" />
        <p className={cx("readout mt-1 text-right", words > MAX_WORDS && "text-maroon-3")}>{words}/{MAX_WORDS} WORDS</p>
      </div>
      <div>
        <Kicker tone="accent">Your take</Kicker>
        <Field value={take} onChange={setTake} multiline placeholder="What did it do to you?" />
      </div>
      <Switch checked={clip} onChange={setClip} label="Add a ten second clip" />
      {error && <ErrorLine>{error}</ErrorLine>}
      {busy ? <Ink label="setting the card…" /> : <Button tone="wax" disabled={!take.trim() || words > MAX_WORDS} onClick={() => void make()}>Make the card</Button>}
    </div>
  );
}
