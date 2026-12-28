import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { useMemo } from "react";
import { Scramble } from "@/ui/fx";
import { cx, softSpring } from "@/ui/kit";

export type PersonMeta = { name: string; about: string; first_chapter: number; id: number };

/**
 * Who is in the room, as dossier tiles at the left edge (Farsight's intelligence tiles, for
 * people in a book): the name decoding into place and their state. The speaker's tile glows. Tap = talk.
 */
export function Dossiers({
  present,
  people,
  speaking,
  fresh,
  favourites = [],
  onTalk,
}: {
  present: string[];
  people: PersonMeta[];
  speaking: string | null;
  fresh: string | null;
  favourites?: string[];
  onTalk: (name: string) => void;
}) {
  const tiles = useMemo(
    () => present.slice(0, 4).map((name) => ({ name, first: people.find((p) => p.name === name)?.first_chapter ?? 0 })),
    [present, people],
  );

  return (
    <aside aria-label="In this scene" className="fixed top-24 left-5 z-20 hidden w-[208px] flex-col gap-2.5 xl:flex">
      <div className="readout mb-1 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-maroon-3 shadow-[0_0_8px_rgba(var(--glow),0.9)]" />
        IN THE ROOM · {tiles.length}
      </div>
      <AnimatePresence initial={false} mode="popLayout">
        {tiles.map((t, i) => {
          const live = speaking === t.name;
          return (
            <motion.button
              key={t.name}
              layout
              initial={{ opacity: 0, x: -60, clipPath: "inset(0 100% 0 0)" }}
              animate={{ opacity: 1, x: 0, clipPath: "inset(0 0% 0 0)" }}
              exit={{ opacity: 0, x: -40, clipPath: "inset(0 0 0 100%)" }}
              transition={{ ...softSpring, delay: i * 0.08 }}
              whileHover={{ x: 4 }}
              onClick={() => onTalk(t.name)}
              className={cx(
                "group relative overflow-hidden rounded-lg border bg-room-2/85 px-3.5 pt-2.5 pb-3 text-left backdrop-blur-xl transition-colors",
                live ? "border-maroon-3/70 shadow-[0_0_30px_-8px_rgba(var(--glow),0.7)]" : "border-line hover:border-line-2",
              )}
              aria-label={`Talk to ${t.name}`}
              title={`Talk to ${t.name}. First met in chapter ${t.first}.`}
            >
              {/* a scan line passes when the tile appears or the person is new */}
              {(fresh === t.name || live) && (
                <motion.span
                  className="pointer-events-none absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-[rgba(var(--glow),0.25)] to-transparent"
                  initial={{ x: -80 }}
                  animate={{ x: 260 }}
                  transition={{ duration: live ? 1.6 : 1.1, repeat: live ? Infinity : 0, ease: "easeInOut" }}
                />
              )}
              <div className="truncate font-serif text-[18px] leading-tight text-ivory">
                <Scramble text={t.name} duration={600} delay={i * 80} />
              </div>
              <div className="readout mt-1.5 flex items-center justify-between text-[9.5px]">
                <span className={live || favourites.includes(t.name) ? "text-maroon-3" : fresh === t.name ? "text-ivory" : ""}>{live ? "◉ SPEAKING" : fresh === t.name ? "NEW" : favourites.includes(t.name) ? "YOUR FOCUS" : "IN SCENE"}</span>
                <span className="flex items-center gap-0.5 text-ivory-3 opacity-0 transition group-hover:opacity-100">
                  talk <ArrowUpRight size={10} />
                </span>
              </div>
            </motion.button>
          );
        })}
      </AnimatePresence>
    </aside>
  );
}
