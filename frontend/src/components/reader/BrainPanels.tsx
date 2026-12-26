"use client";

import { AnimatePresence, motion } from "motion/react";
import { Users, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { BrainView } from "@/lib/api";
import type { BrainHandle } from "./useBrain";
import { ErrorNote, LAYER_COLOR, LAYER_LABEL, Narrated, Toggle, cx, ease, type Layer } from "@/components/ui";

type BrainPlus = BrainView & {
  ideas?: { name?: string; term?: string; idea?: string; about?: string; definition?: string; chapter?: number }[];
};

function names(p: BrainView["people"][number]): string[] {
  const aliases = Array.isArray(p.aliases) ? p.aliases : p.aliases ? p.aliases.split(/,\s*/) : [];
  return [p.name, ...aliases].filter((n) => n && n.length > 2);
}

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1180px)");
    const f = () => setWide(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return wide;
}

/**
 * Book Brain as floating glass panels at the screen edges, one per layer, each toggled on its own.
 * People and Places float left; Open questions and Ideas float right. On narrower screens the
 * same panels stack in one edge drawer. Only what the reader has met (the Brain view is cut at
 * the reader's position).
 */
export function BrainPanels({
  open,
  onClose,
  layers,
  setLayers,
  chapter,
  position,
  pageText,
  handle,
}: {
  open: boolean;
  onClose: () => void;
  layers: Record<Layer, boolean>;
  setLayers: (l: Record<Layer, boolean>) => void;
  chapter: number;
  position: number;
  pageText: string;
  handle: BrainHandle;
}) {
  const wide = useWide();
  const [scene, setScene] = useState(false);
  const { brain, state, error, load } = handle;
  const b = brain as BrainPlus | null;
  const lower = pageText.toLowerCase();
  const inScene = new Set(
    (b?.people ?? []).filter((p) => names(p).some((n) => lower.includes(n.toLowerCase()))).map((p) => p.name),
  );
  const openThreads = b?.threads.filter((t) => !t.resolved) ?? [];
  const ideas = (b?.ideas ?? []).map((i) => ({ name: i.name ?? i.term ?? i.idea ?? "", about: i.about ?? i.definition ?? "" })).filter((i) => i.name);
  const counts: Record<Layer, number> = {
    people: b?.people.length ?? 0,
    places: b?.places.length ?? 0,
    threads: openThreads.length,
    ideas: ideas.length,
  };

  const loading = state === "loading" && !b && (
    <div className="p-4">
      <Narrated lines={[`Remembering everything up to chapter ${chapter}…`, "Only what you've read…", "Lighting the people you've met…"]} />
    </div>
  );
  const failed = state === "error" && (
    <div className="p-3">
      <ErrorNote onRetry={() => load(chapter, position, true)}>{error}</ErrorNote>
    </div>
  );

  const body: Record<Layer, ReactNode> = {
    people: (
      <>
        <div className="flex items-center justify-between gap-2 px-4 pb-2">
          <span className="flex items-center gap-1.5 text-[12px] text-text-2">
            <Users size={12} /> Who&apos;s in this scene?
          </span>
          <Toggle on={scene} onChange={setScene} label="Highlight who's in this scene" color={LAYER_COLOR.people} />
        </div>
        <ul className="divide-y divide-line">
          {(b?.people ?? [])
            .slice()
            .sort((x, y) => (scene ? Number(inScene.has(y.name)) - Number(inScene.has(x.name)) : 0))
            .map((p) => {
              const here = scene && inScene.has(p.name);
              return (
                <li key={p.name} className={cx("transition-opacity", scene && !here && "opacity-40")}>
                  <details className="group px-4 py-2.5">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: LAYER_COLOR.people, boxShadow: here ? `0 0 8px ${LAYER_COLOR.people}` : undefined }}
                        />
                        <span className={cx("font-serif text-[16px]", here ? "text-text" : "text-text")}>{p.name}</span>
                      </span>
                      <span className="readout text-[10px] text-text-3">ch {p.first_chapter}</span>
                    </summary>
                    <p className="mt-1.5 pl-3.5 text-[13px] leading-relaxed text-text-2">{p.about}</p>
                  </details>
                </li>
              );
            })}
        </ul>
        {b && !b.people.length && <Empty>No one yet. Keep reading.</Empty>}
      </>
    ),
    places: (
      <>
        <ul className="divide-y divide-line">
          {(b?.places ?? []).map((p) => (
            <li key={p.name} className="px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5" style={{ background: LAYER_COLOR.places }} />
                <span className="font-serif text-[16px] text-text">{p.name}</span>
              </div>
              {p.description && <p className="mt-1 pl-3.5 text-[13px] text-text-2">{p.description}</p>}
            </li>
          ))}
        </ul>
        {b && !b.places.length && <Empty>No places yet.</Empty>}
        {b && b.events.length > 0 && (
          <div className="border-t border-line px-4 pt-3 pb-2">
            <div className="label mb-2">What&apos;s happened</div>
            <ol className="space-y-1.5">
              {b.events.slice(-6).map((e, i) => (
                <li key={i} className="flex gap-2 text-[12px] text-text-2">
                  <span className="readout shrink-0 text-[10px] text-text-3">ch {e.chapter}</span>
                  {e.summary}
                </li>
              ))}
            </ol>
          </div>
        )}
      </>
    ),
    threads: (
      <>
        <p className="px-4 pb-2 text-[11px] text-text-3">Questions the book has raised. Never the answers.</p>
        <ul className="space-y-2 px-3 pb-1">
          {openThreads.map((t, i) => (
            <li key={i} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
              <p className="font-serif text-[15px] leading-snug text-text italic">{t.question}</p>
              <span className="readout text-[10px] text-text-3">raised in ch {t.chapter}</span>
            </li>
          ))}
        </ul>
        {b && !openThreads.length && <Empty>Nothing open right now.</Empty>}
      </>
    ),
    ideas: (
      <>
        <ul className="divide-y divide-line">
          {ideas.map((i) => (
            <li key={i.name} className="px-4 py-2.5">
              <div className="font-serif text-[16px] text-text">{i.name}</div>
              {i.about && <p className="mt-1 text-[13px] text-text-2">{i.about}</p>}
            </li>
          ))}
        </ul>
        {b && !ideas.length && <Empty>No key ideas or terms yet.</Empty>}
      </>
    ),
  };

  const switcher = (
    <div className="flex items-center gap-1 px-2 py-1.5">
      {(Object.keys(LAYER_LABEL) as Layer[]).map((l) => (
        <button
          key={l}
          role="switch"
          aria-checked={layers[l]}
          onClick={() => setLayers({ ...layers, [l]: !layers[l] })}
          className={cx(
            "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] transition",
            layers[l] ? "bg-white/[0.07] text-text" : "text-text-3 hover:text-text-2",
          )}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: LAYER_COLOR[l], opacity: layers[l] ? 1 : 0.35, boxShadow: layers[l] ? `0 0 6px ${LAYER_COLOR[l]}` : undefined }}
          />
          {l === "threads" ? "Questions" : LAYER_LABEL[l]}
          <span className="readout text-[10px] text-text-3">{b ? counts[l] : "–"}</span>
        </button>
      ))}
      <button onClick={onClose} aria-label="Close Book Brain" className="ml-1 rounded-full p-1 text-text-3 hover:text-text">
        <X size={13} />
      </button>
    </div>
  );

  const panel = (l: Layer, i: number) => (
    <motion.section
      key={l}
      layout
      initial={{ opacity: 0, x: l === "people" || l === "places" ? -18 : 18, filter: "blur(4px)" }}
      animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, x: l === "people" || l === "places" ? -18 : 18 }}
      transition={{ duration: 0.4, ease, delay: 0.04 * i }}
      className="glass flex min-h-0 flex-col rounded-2xl"
      aria-label={LAYER_LABEL[l]}
    >
      <header className="flex items-center justify-between px-4 pt-3 pb-2">
        <h3 className="flex items-center gap-2 text-[12px] font-medium text-text">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: LAYER_COLOR[l] }} />
          {LAYER_LABEL[l]}
        </h3>
        <span className="readout text-text-3">
          {counts[l]} {state === "loading" && b ? "· updating" : ""}
        </span>
      </header>
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto pb-2">{loading || failed || body[l]}</div>
    </motion.section>
  );

  const left = (["people", "places"] as Layer[]).filter((l) => layers[l]);
  const right = (["threads", "ideas"] as Layer[]).filter((l) => layers[l]);

  if (!wide)
    return (
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} aria-hidden />
            <motion.aside
              role="dialog"
              aria-label="Book Brain"
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              transition={{ duration: 0.35, ease }}
              onKeyDown={(e) => e.key === "Escape" && onClose()}
              className="fixed inset-x-2 top-14 bottom-2 z-50 flex flex-col gap-2"
            >
              <div className="glass scrollbar-thin overflow-x-auto rounded-full">{switcher}</div>
              <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
                {[...left, ...right].map((l, i) => panel(l, i))}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    );

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="switcher"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="glass fixed top-12 left-1/2 z-40 -translate-x-1/2 rounded-full"
            role="toolbar"
            aria-label="Book Brain layers"
            onKeyDown={(e) => e.key === "Escape" && onClose()}
          >
            {switcher}
          </motion.div>
          <div key="left" className="pointer-events-none fixed top-24 bottom-24 left-3 z-30 flex w-[min(300px,calc((100vw-42rem)/2-24px))] flex-col gap-2">
            <AnimatePresence>{left.map((l, i) => <div key={l} className="pointer-events-auto flex min-h-0 flex-1 flex-col">{panel(l, i)}</div>)}</AnimatePresence>
          </div>
          <div key="right" className="pointer-events-none fixed top-24 right-3 bottom-24 z-30 flex w-[min(300px,calc((100vw-42rem)/2-24px))] flex-col gap-2">
            <AnimatePresence>{right.map((l, i) => <div key={l} className="pointer-events-auto flex min-h-0 flex-1 flex-col">{panel(l, i)}</div>)}</AnimatePresence>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 py-5 text-center font-serif text-[14px] text-text-3 italic">{children}</p>;
}
