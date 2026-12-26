"use client";

/**
 * SH1 take card: the reader's words around a capped quote (≤ 25 words, verified to be from pages
 * they've read) plus a 10 s clip of that line in the cast voice. Shares the reader's words, never pages.
 *
 * Mount from the reader's selection menu or the wrap-up:
 *   <TakeCardComposer bookId={id} position={pos} defaultQuote={selectedText} onClose={...} />
 */
import { AnimatePresence, motion } from "motion/react";
import { Download, Link2, Pause, Play, Share2, Wand2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { abs, youApi, type TakeCard } from "@/lib/api-you";
import { Alert, Btn, Field, Kicker, Loading, Panel, Switch, cn, easeOut, errorText } from "./kit";

const MAX_WORDS = 25;

export function TakeCardComposer({
  bookId,
  position,
  defaultQuote = "",
  language,
  onCreated,
  className,
}: {
  bookId: string;
  position: number;
  defaultQuote?: string;
  language?: string;
  onCreated?: (card: TakeCard) => void;
  className?: string;
}) {
  const { t } = useT();
  const [quote, setQuote] = useState(defaultQuote);
  const [take, setTake] = useState("");
  const [clip, setClip] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<TakeCard | null>(null);

  useEffect(() => setQuote(defaultQuote), [defaultQuote]);
  const words = quote.trim() ? quote.trim().split(/\s+/).length : 0;

  async function make() {
    setBusy(true);
    setError(null);
    try {
      const c = await youApi.createCard({ book_id: bookId, position, take: take.trim(), quote: quote.trim() || undefined, clip, language });
      setCard(c);
      onCreated?.(c);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel kicker={t("card.kicker")} title={t("card.title")} className={className}>
      <AnimatePresence mode="wait">
        {!card ? (
          <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
            <div>
              <Field label={t("card.quote")} value={quote} onChange={setQuote} multiline maxLength={400} />
              <div className="mt-1.5 flex items-start justify-between gap-3 text-xs">
                <span className="text-text-3">{t("card.quote_hint")}</span>
                <span className={cn("shrink-0 font-mono tabular-nums", words > MAX_WORDS ? "text-glow" : "text-text-3")}>
                  {words}/{MAX_WORDS}
                </span>
              </div>
            </div>
            <Field label={t("card.take")} value={take} onChange={setTake} multiline placeholder={t("card.take_placeholder")} maxLength={400} />
            <Switch checked={clip} onChange={setClip} label={t("card.clip")} />
            {error && <Alert>{error}</Alert>}
            <Btn variant="primary" disabled={busy || !take.trim()} onClick={() => void make()}>
              {busy ? <Loading label={t("card.making")} /> : <><Wand2 size={15} /> {t("card.make")}</>}
            </Btn>
          </motion.div>
        ) : (
          <motion.div key="card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: easeOut }}>
            <CardPreview card={card} />
            <button onClick={() => setCard(null)} className="mt-3 text-xs text-text-3 hover:text-text">
              ← {t("common.back")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </Panel>
  );
}

/** Shows a finished card with its clip and share actions. Usable on its own: <CardPreview card={c} /> */
export function CardPreview({ card }: { card: TakeCard }) {
  const { t } = useT();
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);

  function toggle() {
    if (!card.clip) return;
    if (!audio.current) {
      audio.current = new Audio(abs(card.clip));
      audio.current.onended = () => setPlaying(false);
    }
    if (playing) {
      audio.current.pause();
      setPlaying(false);
    } else {
      void audio.current.play();
      setPlaying(true);
    }
  }

  async function pngBlob(): Promise<Blob> {
    // Rasterise the SVG in the browser: it shapes every Indian script correctly.
    const svg = await fetch(abs(card.svg)).then((r) => r.text());
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = 1080;
      c.height = 1350;
      c.getContext("2d")?.drawImage(img, 0, 0, 1080, 1350);
      return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
    } catch {
      return await fetch(abs(card.png)).then((r) => r.blob()); // server PNG fallback
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function download() {
    const b = await pngBlob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = `take-${card.code}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  async function share() {
    const b = await pngBlob();
    const file = new File([b], `take-${card.code}.png`, { type: "image/png" });
    const text = `“${card.quote}” — ${card.title}\n\n${card.take}`;
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text }).catch(() => {});
    else await navigator.clipboard.writeText(text).then(() => setCopied(true));
  }

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border border-white/[0.08]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={abs(card.svg)} alt={`“${card.quote}” — ${card.title}. ${card.take}`} className="block w-full" />
        {card.clip && (
          <button
            onClick={toggle}
            aria-label={playing ? t("common.pause") : t("common.play")}
            className="absolute right-4 bottom-4 flex items-center gap-2 rounded-full border border-glow/40 bg-black/60 px-3 py-1.5 text-xs text-glow-2 backdrop-blur"
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {card.speaker && card.speaker !== "narrator" ? card.speaker : "10 s"}
          </button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn variant="primary" onClick={() => void share()}>
          <Share2 size={14} /> {t("common.share")}
        </Btn>
        <Btn variant="ghost" onClick={() => void download()}>
          <Download size={14} /> {t("card.save_png")}
        </Btn>
        <Btn
          variant="quiet"
          onClick={() => navigator.clipboard.writeText(abs(card.png)).then(() => setCopied(true))}
        >
          <Link2 size={14} /> {copied ? t("common.copied") : t("card.copy_link")}
        </Btn>
      </div>
      <Kicker className="mt-3">
        {card.quote_words} words · card {card.code}
      </Kicker>
    </div>
  );
}
