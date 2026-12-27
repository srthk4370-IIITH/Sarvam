import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { readerApi, type ReaderProfile } from "@/lib/api-living";
import { local, lastSpot } from "@/lib/local";
import { type Adaptation } from "@/ui/Adapted";
import { Count, Scramble } from "@/ui/fx";
import { cx, spring } from "@/ui/kit";

const PACE = ["slow", "steady", "fast"] as const;
const DEPTH = ["light", "medium", "deep"] as const;

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

/**
 * R3 made visible: the reader model the app built from how you read (pace, depth, how much you welcome
 * prompts, who you follow, what you wonder), drawn as live instruments, and the log of every place
 * it bent the book to you.
 */
export function ReadsYou() {
  const spot = lastSpot();
  const [p, setP] = useState<ReaderProfile | null>(null);
  const [log] = useState(() => local.get<Adaptation[]>("adaptations", []));
  useEffect(() => {
    if (spot) readerApi.profile(spot.bookId).then(setP).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (p && location.hash === "#reads-you") setTimeout(() => document.getElementById("reads-you")?.scrollIntoView({ behavior: "smooth" }), 600);
  }, [p]);
  if (!spot) return null;
  const interests = Object.entries(p?.interests ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const imax = Math.max(1, ...interests.map((x) => x[1]));
  return (
    <motion.section id="reads-you" initial={{ opacity: 0, y: 50 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={spring} className="relative mt-20 scroll-mt-24 overflow-hidden rounded-3xl border border-maroon-3/25 bg-[radial-gradient(120%_90%_at_10%_0%,rgba(110,18,34,0.55),rgba(14,5,8,0.9)_60%)] p-8 sm:p-10">
      <motion.div aria-hidden className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-maroon/40 blur-3xl" animate={{ scale: [1, 1.15, 1], opacity: [0.6, 1, 0.6] }} transition={{ duration: 6, repeat: Infinity }} />
      <div className="readout text-maroon-3">
        <Scramble text="R3 · THE READER MODEL · HOW IT READS YOU" />
      </div>
      <h2 className="chrome chrome-sweep mt-2 font-serif text-5xl leading-none" data-text="How it reads you">
        How it reads you
      </h2>
      <p className="mt-3 max-w-2xl font-serif text-lg text-ivory-2">Built only from how you read this book: what you ask, pin, guess, skip and linger on. It changes when and how things show, never what the book says.</p>

      {!p ? (
        <div className="readout mt-10 animate-pulse">LISTENING TO HOW YOU READ…</div>
      ) : (
        <div className="mt-10 grid gap-10 lg:grid-cols-2">
          <div className="space-y-8">
            <Dial label="PACE" options={PACE} value={p.pace} note={p.pace === "fast" ? "Fewer embers: one a chapter." : p.pace === "slow" ? "Room for an ember on every page." : "Embers when something matters."} />
            <Dial label="DEPTH" options={DEPTH} value={p.depth} note={p.depth === "deep" ? "Stops ask a follow-up." : p.depth === "light" ? "A stop every other chapter." : "One stop a chapter."} />
            <div>
              <div className="readout flex justify-between">
                <span>WELCOMES PROMPTS</span>
                <Count value={Math.round(p.prompt_appetite * 100)} className="text-ivory" />
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                <motion.div className="h-full rounded-full bg-gradient-to-r from-maroon to-maroon-3 shadow-[0_0_14px_rgba(226,100,120,0.8)]" initial={{ width: 0 }} whileInView={{ width: `${p.prompt_appetite * 100}%` }} viewport={{ once: true }} transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }} />
              </div>
              <p className="mt-1.5 text-xs text-ivory-3">{p.prompt_appetite < 0.35 ? "You let prompts pass, so guesses come every 2nd or 3rd chapter." : "Guesses are offered each chapter."}</p>
            </div>
            {interests.length > 0 && (
              <div>
                <div className="readout mb-2">WHAT PULLS YOU</div>
                {interests.map(([k, v], i) => (
                  <div key={k} className="mb-1.5 flex items-center gap-3">
                    <span className="w-28 truncate text-sm text-ivory-2">{k}</span>
                    <motion.span className="h-1.5 rounded-full bg-ivory-2/70" initial={{ width: 0 }} whileInView={{ width: `${(v / imax) * 60}%` }} viewport={{ once: true }} transition={{ delay: 0.1 * i, duration: 1 }} />
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-8">
            <div>
              <div className="readout mb-3">WHO YOU FOLLOW · THE WEB OPENS ON THE FIRST</div>
              <div className="flex flex-wrap gap-2">
                {p.favourite_people.length ? (
                  p.favourite_people.map((f, i) => (
                    <motion.span key={f} initial={{ opacity: 0, scale: 0.5 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ ...spring, delay: i * 0.1 }} className={cx("rounded-full border px-4 py-1.5 font-serif text-lg", i === 0 ? "border-maroon-3 bg-maroon/40 text-ivory shadow-[0_0_24px_-6px_rgba(226,100,120,0.9)]" : "border-line-2 text-ivory-2")}>
                      {f}
                    </motion.span>
                  ))
                ) : (
                  <span className="text-ivory-3 italic">Ask about someone and they show up here.</span>
                )}
              </div>
            </div>
            <div>
              <div className="readout mb-3">WHAT YOU'RE WONDERING · BECOMES YOUR SEALED GUESSES</div>
              <ul className="space-y-2">
                {p.open_curiosities.slice(0, 4).map((q, i) => (
                  <motion.li key={q} initial={{ opacity: 0, x: 20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.12 * i }} className="border-l-2 border-maroon-3/60 pl-3 font-serif text-[17px] text-ivory-2 italic">
                    “{q}”
                  </motion.li>
                ))}
                {!p.open_curiosities.length && <li className="text-ivory-3 italic">Nothing open yet.</li>}
              </ul>
            </div>
            <div>
              <div className="readout mb-3">WHERE IT ADAPTED · {log.length}</div>
              <div className="scroll-thin max-h-60 space-y-2 overflow-y-auto pr-2">
                <AnimatePresence>
                  {log.slice(0, 12).map((a, i) => (
                    <motion.div key={a.at} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.05 * i }} className="flex items-start gap-3">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-maroon-3 shadow-[0_0_8px_rgba(226,100,120,0.9)]" />
                      <span>
                        <span className="font-mono text-[10px] tracking-[0.16em] text-maroon-3 uppercase">{a.what}</span>
                        <span className="block text-sm text-ivory-2">{a.why}</span>
                        <span className="readout text-[9px]">{ago(a.at)}</span>
                      </span>
                    </motion.div>
                  ))}
                </AnimatePresence>
                {!log.length && <p className="text-ivory-3 italic">Read a little; the first adaptations show up here.</p>}
              </div>
            </div>
          </div>
        </div>
      )}
    </motion.section>
  );
}

function Dial<T extends string>({ label, options, value, note }: { label: string; options: readonly T[]; value: T; note: string }) {
  return (
    <div>
      <div className="readout mb-2">{label}</div>
      <div className="relative flex rounded-full border border-line-2 bg-black/30 p-1">
        {options.map((o) => (
          <span key={o} className={cx("relative flex-1 rounded-full py-1.5 text-center text-sm capitalize", o === value ? "text-ivory" : "text-ivory-3")}>
            {o === value && <motion.span layoutId={`dial-${label}`} className="absolute inset-0 rounded-full bg-maroon shadow-[0_0_20px_-4px_rgba(226,100,120,0.9)]" initial={false} transition={spring} />}
            <span className="relative">{o}</span>
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-ivory-3">{note}</p>
    </div>
  );
}
