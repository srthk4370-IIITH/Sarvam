"use client";

/**
 * SH2 guess duel: seal a guess on one of the book's own open questions, send a friend the code.
 * Each person sees the answer only when THEY reach the resolving page. Free classics only.
 * No points or leaderboard: just who called it (PRD rule 9).
 *
 * Mount in the reader's envelope drawer or share menu:
 *   <GuessDuel bookId={id} position={pos} isClassic={book.public} initialCode={codeFromUrl} />
 */
import { motion } from "motion/react";
import { Copy, Lock, Swords } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { youApi, type Duel } from "@/lib/api-you";
import { Alert, Btn, Field, Kicker, Loading, Panel, Pills, cn, errorText } from "./kit";

const SURE = [
  { value: "0.3", label: "Hunch" },
  { value: "0.6", label: "Fairly sure" },
  { value: "0.9", label: "Certain" },
] as const;

export function GuessDuel({
  bookId,
  position,
  isClassic = true,
  initialCode,
  className,
}: {
  bookId: string;
  position: number;
  isClassic?: boolean;
  initialCode?: string;
  className?: string;
}) {
  const { t } = useT();
  const [duel, setDuel] = useState<Duel | null>(null);
  const [code, setCode] = useState(initialCode ?? "");
  const [guess, setGuess] = useState("");
  const [sure, setSure] = useState<(typeof SURE)[number]["value"]>("0.6");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = async (p: Promise<Duel>) => {
    setBusy(true);
    setError(null);
    try {
      setDuel(await p);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialCode) void run(youApi.duel(initialCode.toUpperCase(), position));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  if (!isClassic) {
    return (
      <Panel kicker={t("duel.kicker")} title={t("duel.title")} className={className}>
        <p className="text-sm text-text-3">{t("duel.classics_only")}</p>
      </Panel>
    );
  }

  return (
    <Panel
      kicker={t("duel.kicker")}
      title={t("duel.title")}
      className={className}
      actions={duel && <span className="font-mono text-[10px] text-text-3">{t("duel.players", { n: duel.players })}</span>}
    >
      {!duel && (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-2">{t("duel.intro")}</p>
          <Field label={t("duel.your_guess")} value={guess} onChange={setGuess} multiline maxLength={500} placeholder={t("envelopes.placeholder")} />
          <Pills label={t("envelopes.how_sure")} value={sure} onChange={setSure} options={SURE.map((s) => ({ ...s }))} />
          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="primary" disabled={busy || !guess.trim()} onClick={() => void run(youApi.createDuel({ book_id: bookId, position, guess: guess.trim(), confidence: Number(sure) }))}>
              <Swords size={14} /> {t("duel.start")}
            </Btn>
          </div>
          <div className="flex items-end gap-2 border-t border-white/[0.06] pt-4">
            <div className="w-36">
              <Field label={t("duel.join")} value={code} onChange={(v) => setCode(v.toUpperCase())} placeholder={t("duel.code_placeholder")} maxLength={8} />
            </div>
            <Btn variant="ghost" disabled={busy || code.length < 4} onClick={() => void run(youApi.duel(code, position))}>
              {t("common.next")}
            </Btn>
          </div>
        </div>
      )}

      {busy && <Loading label={t("common.loading")} />}

      {duel?.locked && (
        <div className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <Lock size={16} className="mt-0.5 text-text-3" />
          <p className="text-sm text-text-2">{t("duel.locked", { where: duel.where })}</p>
        </div>
      )}

      {duel && !duel.locked && (
        <div className="space-y-4">
          <div>
            <Kicker>{t("envelopes.the_question")}</Kicker>
            <p className="mt-1 font-serif text-lg italic leading-snug text-text">{duel.question}</p>
          </div>

          <ul className="space-y-2">
            {duel.entries?.map((e, i) => (
              <motion.li
                key={i}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.06 }}
                className={cn("rounded-xl border p-3", e.mine ? "border-glow/40 bg-glow/[0.06]" : "border-white/[0.07]")}
              >
                <div className="flex items-center justify-between">
                  <span className={cn("text-sm", e.mine ? "text-glow-2" : "text-text")}>{e.name}</span>
                  <span className="font-mono text-[10px] text-text-3">{Math.round(e.confidence * 100)}%</span>
                </div>
                <p className="mt-1 text-sm text-text-2">{e.guess ?? <span className="font-mono text-xs text-text-3">▒▒▒▒▒▒ {t("duel.sealed")}</span>}</p>
                {e.result && (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <motion.span className="block h-full bg-glow" initial={{ width: 0 }} animate={{ width: `${e.result.closeness * 100}%` }} transition={{ duration: 0.9 }} />
                    </span>
                    {e.result.correct && <span className="font-mono text-[10px] text-glow-2">{t("duel.called_it")}</span>}
                  </div>
                )}
              </motion.li>
            ))}
          </ul>

          {duel.open ? (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
              <p className="text-sm leading-relaxed text-text">{duel.outcome}</p>
              <p className="mt-2 font-serif italic text-glow-2">{duel.summary}</p>
            </div>
          ) : (
            <p className="text-xs text-text-3">{t("duel.waiting")}</p>
          )}

          {!duel.joined && !duel.open && (
            <div className="space-y-3 border-t border-white/[0.06] pt-4">
              <Field label={t("duel.your_guess")} value={guess} onChange={setGuess} multiline maxLength={500} />
              <Pills label={t("envelopes.how_sure")} value={sure} onChange={setSure} options={SURE.map((s) => ({ ...s }))} />
              <Btn variant="primary" disabled={busy || !guess.trim()} onClick={() => void run(youApi.joinDuel(duel.code, position, guess.trim(), Number(sure)))}>
                {t("duel.join")}
              </Btn>
            </div>
          )}

          <button
            onClick={() => navigator.clipboard.writeText(duel.code).then(() => setCopied(true))}
            className="flex items-center gap-2 font-mono text-xs text-text-2 hover:text-glow-2"
          >
            <Copy size={12} /> {copied ? t("common.copied") : t("duel.share", { code: duel.code })}
          </button>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </Panel>
  );
}
