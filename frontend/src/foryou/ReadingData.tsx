import { Loading } from "@/ui/Slow";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { errorText } from "@/lib/api";
import { youApi, type Stats } from "@/lib/api-you";
import { Count } from "@/ui/fx";
import { ErrorLine, cx, spring } from "@/ui/kit";
import { ReadsYou } from "./ReadsYou";

/** Your numbers and the reader model, kept inside Settings. `show` opens it and scrolls there. */
export function ReadingData({ show, onLeave }: { show: number; onLeave: () => void }) {
  const [open, setOpen] = useState(show > 0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!show) return;
    setOpen(true);
    const t = setTimeout(() => box.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 500);
    return () => clearTimeout(t);
  }, [show]);
  return (
    <div ref={box} className="scroll-mt-2">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between text-sm text-ivory">
        Your reading, and how it reads you
        <ChevronDown size={15} className={cx("text-ivory-3 transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-4 space-y-6">
            <Numbers onLeave={onLeave} />
            <ReadsYou />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Numbers({ onLeave }: { onLeave: () => void }) {
  const nav = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const load = () => {
    setErr("");
    youApi.stats().then(setStats).catch((e) => setErr(errorText(e, "Couldn't load your reading.")));
  };
  useEffect(load, []);
  if (err) return <ErrorLine onRetry={load}>{err}</ErrorLine>;
  if (!stats) return <Loading />;
  const max = Math.max(1, ...stats.last_14_days.map((d) => d.minutes));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
        {(
          [
            ["Minutes", stats.minutes],
            ["Pages", stats.pages],
            ["Books finished", stats.books_finished],
            ["Days read", stats.days_read],
            ["Books started", stats.books_started],
            ["Words kept", stats.words_learned],
            ["Memories kept", stats.memories_kept],
            ["Min today", stats.today.minutes],
          ] as [string, number][]
        ).map(([k, v]) => (
          <div key={k} className="bg-room-2 px-4 py-3">
            <Count value={v} className="block font-mono text-2xl text-ivory" />
            <span className="readout text-[9px]">{k}</span>
          </div>
        ))}
      </div>
      <div>
        <div className="readout mb-3">LAST 14 DAYS</div>
        <div className="flex h-24 items-end gap-1">
          {stats.last_14_days.map((d, i) => (
            <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <motion.div
                className="w-full rounded-t-sm bg-gradient-to-t from-maroon to-maroon-3"
                initial={{ height: 0 }}
                animate={{ height: `${Math.max((d.minutes / max) * 100, d.minutes ? 4 : 1)}%` }}
                transition={{ ...spring, delay: i * 0.03 }}
                style={{ opacity: d.minutes ? 1 : 0.15 }}
                title={`${d.minutes} min`}
              />
              <span className="readout text-[8px]">{d.day.slice(-2)}</span>
            </div>
          ))}
        </div>
      </div>
      {stats.books.length > 0 && (
        <div className="space-y-2">
          <div className="readout">BOOKS</div>
          {stats.books.map((b) => (
            <button
              key={b.book_id}
              onClick={() => {
                onLeave();
                nav(`/read/${b.book_id}`);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-line px-3.5 py-2.5 text-left hover:border-line-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-lg text-ivory">{b.title}</span>
                <span className="readout text-[9px]">
                  {b.pages_read}/{b.pages_total} PAGES{b.minutes != null ? ` · ${b.minutes} MIN` : ""}
                  {b.finished ? " · FINISHED" : ""}
                </span>
              </span>
              <span className="font-mono text-sm text-ivory-2">{Math.round(b.progress * 100)}%</span>
            </button>
          ))}
        </div>
      )}
      {stats.minor_mode && <p className="readout">Young reader mode · Nothing about your reading is tracked beyond this device</p>}
    </div>
  );
}
