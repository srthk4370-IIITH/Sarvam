"use client";

/**
 * PE5 your-world analogies: a concept as the book defines it (up to your page), then an example
 * from your city, job or interests. Always labelled "outside the book" for the analogy part.
 *
 * Mount next to a term (glossary, Ask answer, selection menu):
 *   <AnalogyCard concept="entailment" bookId={id} position={pos} />
 * Other features can call the endpoint directly: youApi.analogy(concept, bookId, position).
 */
import { Lightbulb } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { youApi, type Analogy } from "@/lib/api-you";
import { Alert, Btn, Kicker, Loading, OutsideTheBook, errorText } from "./kit";

export function AnalogyCard({ concept, bookId, position, auto = false }: { concept: string; bookId: string; position?: number; auto?: boolean }) {
  const { t } = useT();
  const [a, setA] = useState<Analogy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(auto);

  async function go() {
    setStarted(true);
    setBusy(true);
    setError(null);
    try {
      setA(await youApi.analogy(concept, bookId, position));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!started || (!a && !busy && !error)) {
    return (
      <Btn variant="quiet" className="!px-0 text-xs" onClick={() => void go()}>
        <Lightbulb size={13} /> {t("analogy.button")}
      </Btn>
    );
  }
  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
      {busy && <Loading label={t("analogy.loading")} />}
      {error && <Alert onRetry={() => void go()}>{error}</Alert>}
      {a && (
        <>
          <Kicker>{t("analogy.meaning")}</Kicker>
          <p className="mt-1 text-sm leading-relaxed text-text">{a.meaning}</p>
          <div className="mt-4 flex items-center gap-2">
            <Kicker>{t("analogy.your_world")}</Kicker>
            <OutsideTheBook text={t("common.outside_the_book")} />
          </div>
          <p className="mt-1.5 font-serif text-base italic leading-relaxed text-glow-2">{a.analogy}</p>
        </>
      )}
    </div>
  );
}
