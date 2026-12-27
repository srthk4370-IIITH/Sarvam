import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { errorText } from "@/lib/api";
import { youApi, type Stats } from "@/lib/api-you";
import { Count, Scramble } from "@/ui/fx";
import { ErrorLine, Ink, softSpring, spring } from "@/ui/kit";
import { forSurface } from "@/features/registry";
import { Mount } from "@/features/Host";
import { lastSpot } from "@/lib/local";
import { ReadsYou } from "./ReadsYou";

/** You (PRD 6.3): your reading, as instrument readouts. Nothing to manage, just what's true. */
export function You() {
  const nav = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    youApi.stats().then(setStats).catch((e) => setErr(errorText(e, "Couldn't load your reading.")));
  }, []);

  const max = Math.max(1, ...(stats?.last_14_days.map((d) => d.minutes) ?? [1]));
  return (
    <div className="mx-auto w-full max-w-5xl px-6 pt-10 pb-24 sm:px-10">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={softSpring}>
        <div className="readout">
          <Scramble text="YOUR READING · ALL BOOKS" />
        </div>
        <h1 className="chrome chrome-sweep mt-3 font-serif text-6xl leading-none tracking-tight" data-text="You, reading">
          You, reading
        </h1>
      </motion.div>

      {err && (
        <div className="mt-8 max-w-lg">
          <ErrorLine>{err}</ErrorLine>
        </div>
      )}
      {!stats && !err && (
        <div className="mt-12">
          <Ink label="adding it up…" />
        </div>
      )}

      {stats && (
        <>
          <div className="mt-12 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-4">
            {[
              ["Minutes", stats.minutes],
              ["Pages", stats.pages],
              ["Books finished", stats.books_finished],
              ["Days read", stats.days_read],
              ["Books started", stats.books_started],
              ["Words kept", stats.words_learned],
              ["Memories kept", stats.memories_kept],
              ["Min today", stats.today.minutes],
            ].map(([k, v], i) => (
              <motion.div key={k as string} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.05 }} className="bg-room-2/90 px-5 py-5">
                <Count value={v as number} className="block font-mono text-3xl text-ivory" />
                <span className="readout text-[9.5px]">{k}</span>
              </motion.div>
            ))}
          </div>

          <section className="mt-12">
            <div className="readout mb-4">LAST 14 DAYS</div>
            <div className="flex h-32 items-end gap-2">
              {stats.last_14_days.map((d, i) => (
                <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <motion.div
                    className="w-full rounded-t-sm bg-gradient-to-t from-maroon to-maroon-3"
                    initial={{ height: 0 }}
                    animate={{ height: `${Math.max((d.minutes / max) * 100, d.minutes ? 4 : 1)}%` }}
                    transition={{ ...spring, delay: 0.2 + i * 0.03 }}
                    style={{ opacity: d.minutes ? 1 : 0.15 }}
                    title={`${d.minutes} min`}
                  />
                  <span className="readout text-[9px]">{d.day.slice(-2)}</span>
                </div>
              ))}
            </div>
          </section>

          {stats.books.length > 0 && (
            <section className="mt-14">
              <div className="readout mb-4">Books</div>
              <div className="space-y-3">
                {stats.books.map((b, i) => (
                  <motion.button key={b.book_id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: i * 0.05 }} whileHover={{ x: 4 }} onClick={() => nav(`/read/${b.book_id}`)} className="flex w-full items-center gap-5 rounded-xl border border-line bg-room-2/60 px-5 py-4 text-left hover:border-line-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-serif text-xl text-ivory">{b.title}</div>
                      <div className="readout text-[10px]">
                        {b.pages_read}/{b.pages_total} PAGES{b.minutes != null ? ` · ${b.minutes} MIN` : ""}
                        {b.finished ? " · FINISHED" : ""}
                      </div>
                    </div>
                    <div className="h-px w-40 overflow-hidden bg-white/[0.07]">
                      <motion.div className="h-full bg-maroon-3" initial={{ width: 0 }} animate={{ width: `${b.progress * 100}%` }} transition={{ duration: 1.2, delay: 0.3 }} />
                    </div>
                    <span className="w-10 text-right font-mono text-sm text-ivory-2">{Math.round(b.progress * 100)}%</span>
                  </motion.button>
                ))}
              </div>
            </section>
          )}
          {stats.minor_mode && <p className="readout mt-8">Young reader mode · Nothing about your reading is tracked beyond this device</p>}
        </>
      )}
      <ReadsYou />
      {forSurface("you", ["any"])
        .filter((d) => !["onboarding", "today", "streak", "add_book", "page_report", "export_book"].includes(d.id))
        .map((d, i) => (
          <motion.section key={d.id} initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ ...spring, delay: i * 0.03 }} className="mt-16">
            <div className="readout text-maroon-3">{d.prd} · {d.blurb.toUpperCase()}</div>
            <h2 className="mt-2 mb-5 font-serif text-4xl text-ivory">{d.title}</h2>
            <Mount def={d} props={{ bookId: lastSpot()?.bookId ?? "", book: null, position: lastSpot()?.spot.position ?? 0, chapter: lastSpot()?.spot.chapter ?? 0, page: lastSpot()?.spot.page ?? 0, language: "en-IN", onJump: (p) => { const b = lastSpot()?.bookId; if (b) nav(`/read/${b}?at=${p}`); }, onClose: () => {} }} />
          </motion.section>
        ))}
    </div>
  );
}
