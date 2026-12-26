"use client";

/**
 * SH4 recommend with a sealed hook: the recommendation carries an early open question from the
 * book (one the friend meets in the first chapters) and your sealed note, which opens only when
 * the friend reaches the page that answers it.
 *
 * Send (from the end of a book or the share menu): <Recommend bookId={id} position={pos} />
 * Receive (a /r/[code] page or a "have a code?" field): <RecommendationView code={code} position={pos} onOpen={...} />
 */
import { motion } from "motion/react";
import { BookOpen, Copy, Lock, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { youApi, type Recommendation } from "@/lib/api-you";
import { Alert, Btn, Field, Kicker, Loading, Panel, errorText } from "./kit";

export function Recommend({ bookId, position, className }: { bookId: string; position: number; className?: string }) {
  const { t } = useT();
  const [message, setMessage] = useState("");
  const [sealed, setSealed] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [copied, setCopied] = useState(false);

  async function make() {
    setBusy(true);
    setError(null);
    try {
      setRec(await youApi.recommend({ book_id: bookId, position, message: message.trim(), sealed_note: sealed.trim() || undefined, to_name: to.trim() || undefined }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel kicker={t("recommend.kicker")} title={t("recommend.title")} className={className}>
      {!rec ? (
        <div className="space-y-3">
          <Field value={to} onChange={setTo} placeholder={t("recommend.to_placeholder")} maxLength={40} />
          <Field value={message} onChange={setMessage} multiline placeholder={t("recommend.message_placeholder")} maxLength={600} />
          <Field value={sealed} onChange={setSealed} multiline placeholder={t("recommend.sealed_placeholder")} maxLength={600} />
          {error && <Alert>{error}</Alert>}
          <Btn variant="primary" disabled={busy || !message.trim()} onClick={() => void make()}>
            {busy ? <Loading label={t("common.loading")} /> : <><Mail size={14} /> {t("recommend.make")}</>}
          </Btn>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          <HookCard rec={rec} />
          <div className="flex flex-wrap gap-2">
            <Btn
              variant="primary"
              onClick={() => {
                const text = rec.share_text ?? `${rec.title}: ${rec.hook} (${rec.code})`;
                if (navigator.share) void navigator.share({ text }).catch(() => {});
                else void navigator.clipboard.writeText(text).then(() => setCopied(true));
              }}
            >
              {t("common.share")}
            </Btn>
            <Btn variant="ghost" onClick={() => navigator.clipboard.writeText(rec.code).then(() => setCopied(true))}>
              <Copy size={14} /> {copied ? t("common.copied") : rec.code}
            </Btn>
          </div>
        </motion.div>
      )}
    </Panel>
  );
}

export function RecommendationView({
  code,
  position = 0,
  onOpen,
  className,
}: {
  code: string;
  position?: number;
  onOpen?: (bookId: string) => void;
  className?: string;
}) {
  const { t } = useT();
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    youApi
      .recommendation(code.toUpperCase(), position)
      .then(setRec)
      .catch((e: unknown) => setError(errorText(e)));
  }, [code, position]);

  return (
    <Panel kicker={t("recommend.kicker")} className={className}>
      {error && <Alert>{error}</Alert>}
      {!rec && !error && <Loading label={t("common.loading")} />}
      {rec && (
        <div className="space-y-4">
          <div>
            <Kicker>{rec.from}</Kicker>
            <h3 className="mt-1 font-serif text-2xl italic text-text">{rec.title}</h3>
            {rec.author && <p className="text-sm text-text-3">{rec.author}</p>}
            <p className="mt-3 text-sm leading-relaxed text-text-2">“{rec.message}”</p>
          </div>
          <HookCard rec={rec} />
          {rec.available && onOpen && (
            <Btn variant="primary" onClick={() => onOpen(rec.book_id)}>
              <BookOpen size={14} /> {t("classics.open")}
            </Btn>
          )}
        </div>
      )}
    </Panel>
  );
}

function HookCard({ rec }: { rec: Recommendation }) {
  const { t } = useT();
  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
      <Kicker>{t("recommend.hook")}</Kicker>
      <p className="mt-1.5 font-serif text-lg italic leading-snug text-text">{rec.hook}</p>
      {rec.has_sealed_note && (
        <div className="mt-4 border-t border-white/[0.06] pt-3">
          <Kicker>{t("recommend.sealed_note", { name: rec.from })}</Kicker>
          {rec.sealed ? (
            <p className="mt-1.5 flex items-center gap-2 text-sm text-text-3">
              <Lock size={13} className="text-glow" /> {t("recommend.opens_at")}
            </p>
          ) : (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1.5 text-sm text-glow-2">
              {rec.sealed_note}
            </motion.p>
          )}
        </div>
      )}
    </div>
  );
}
