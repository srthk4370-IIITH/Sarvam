"use client";

/**
 * G9 free classics shelf: public-domain books we pre-processed; open instantly, no sign-in.
 * A "voices ready" mark shows when the Brain and chapter-1 cast audio are pre-built (warm).
 *
 * Mount on Library / first visit: <ClassicsShelf onOpen={(bookId) => router.push(`/read/${bookId}`)} />
 */
import { motion } from "motion/react";
import { AudioLines, BookOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { youApi, type ClassicBook } from "@/lib/api-you";
import { Alert, Kicker, Loading, cn, easeOut } from "./kit";

function hue(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function ClassicsShelf({ onOpen, className }: { onOpen: (bookId: string) => void; className?: string }) {
  const { t } = useT();
  const [books, setBooks] = useState<ClassicBook[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => {
    setError(null);
    youApi
      .classics()
      .then(setBooks)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load the shelf."));
  };
  useEffect(load, []);

  return (
    <section className={className} aria-label={t("classics.title")}>
      <div className="mb-4 flex items-end justify-between">
        <div>
          <Kicker>{t("classics.kicker")}</Kicker>
          <h2 className="mt-1 font-serif text-2xl italic text-text">{t("classics.title")}</h2>
        </div>
        {books && <span className="font-mono text-[11px] tabular-nums text-text-3">{books.length}</span>}
      </div>
      {error && <Alert onRetry={load}>{error}</Alert>}
      {!books && !error && <Loading label={t("common.loading")} />}
      {books?.length === 0 && <p className="text-sm text-text-3">{t("classics.empty")}</p>}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {books?.map((b, i) => {
          const h = hue(b.title);
          return (
            <motion.button
              key={b.id}
              onClick={() => onOpen(b.book_id)}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06, duration: 0.6, ease: easeOut }}
              className="group text-left"
              aria-label={`${t("classics.open")}: ${b.title}`}
            >
              <div
                className="relative aspect-[2/3] overflow-hidden rounded-md border border-white/10 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)] transition duration-500 group-hover:-translate-y-1 group-hover:border-glow/50"
                style={{ background: `radial-gradient(120% 80% at 30% 0%, hsl(${h} 30% 20%), hsl(${(h + 40) % 360} 25% 7%) 70%)` }}
              >
                <div className="absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/50 to-transparent" />
                <div className="absolute inset-3 rounded-[3px] border border-white/10" />
                <div className="absolute inset-0 flex flex-col justify-between p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/40">{b.source ?? "classic"}</span>
                    {b.warm && (
                      <span className="flex items-center gap-1 rounded-full bg-glow/15 px-1.5 py-0.5 font-mono text-[9px] text-glow-2" title={t("classics.warm")}>
                        <AudioLines size={10} />
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="font-serif text-xl leading-tight text-white/90 italic">{b.title}</div>
                    {b.author && <div className="mt-1.5 text-xs text-white/50">{b.author}</div>}
                  </div>
                </div>
                <div className="absolute inset-0 grid place-items-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                  <span className="flex items-center gap-2 rounded-full bg-glow px-4 py-2 text-sm font-medium text-ink">
                    <BookOpen size={14} /> {t("classics.open")}
                  </span>
                </div>
              </div>
              {b.blurb && <p className={cn("mt-2.5 line-clamp-2 text-xs leading-relaxed text-text-3")}>{b.blurb}</p>}
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
