"use client";

import { AnimatePresence, motion } from "motion/react";
import { Users } from "lucide-react";
import { useState } from "react";
import type { BrainView } from "@/lib/api";
import type { BrainHandle } from "./useBrain";
import { Button, Dots, ErrorNote, Segmented, Sheet, cx, ease } from "@/components/ui";

type Tab = "people" | "places" | "threads";

function names(p: BrainView["people"][number]): string[] {
  const aliases = Array.isArray(p.aliases) ? p.aliases : p.aliases ? p.aliases.split(/,\s*/) : [];
  return [p.name, ...aliases].filter((n) => n && n.length > 2);
}

/** Book Brain: only what the reader has already met. Built on demand, never past the reader's chapter. */
export function BrainSheet({
  open,
  onClose,
  chapter,
  position,
  pageText,
  handle,
}: {
  open: boolean;
  onClose: () => void;
  chapter: number;
  position: number;
  pageText: string;
  handle: BrainHandle;
}) {
  const [tab, setTab] = useState<Tab>("people");
  const [scene, setScene] = useState(false);
  const { brain, state, error, load } = handle;

  const lower = pageText.toLowerCase();
  const inScene = brain?.people.filter((p) => names(p).some((n) => lower.includes(n.toLowerCase()))) ?? [];
  const openThreads = brain?.threads.filter((t) => !t.resolved) ?? [];

  return (
    <Sheet open={open} onClose={onClose} side="left" title="Book Brain" kicker="Only what you've read">
      {state === "loading" && !brain && (
        <div className="py-10">
          <Dots label={`Remembering everything up to chapter ${chapter}…`} />
        </div>
      )}
      {state === "error" && (
        <ErrorNote onRetry={() => load(chapter, position, true)}>{error}</ErrorNote>
      )}
      {brain && (
        <>
          <div className="mb-5 flex items-center justify-between gap-3">
            <Segmented
              label="Book Brain section"
              value={tab}
              onChange={setTab}
              options={[
                { value: "people", label: `People ${brain.people.length}` },
                { value: "places", label: `Places ${brain.places.length}` },
                { value: "threads", label: `Questions ${openThreads.length}` },
              ]}
            />
            {state === "loading" && <span className="label breathe">updating</span>}
          </div>

          {tab === "people" && (
            <>
              <Button variant={scene ? "primary" : "ghost"} onClick={() => setScene((s) => !s)} className="mb-4 w-full">
                <Users size={14} />
                {scene ? "Showing who's on this page" : "Who's in this scene?"}
              </Button>
              <AnimatePresence initial={false}>
                {scene && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.35, ease }}
                    className="overflow-hidden"
                  >
                    <div className="mb-6 rounded-xl border border-glow/25 bg-glow/5 p-4">
                      {inScene.length ? (
                        <div className="flex flex-wrap gap-2">
                          {inScene.map((p) => (
                            <span key={p.name} className="rounded-full border border-glow/30 px-3 py-1 text-sm text-glow-2">
                              {p.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-text-2">No one you&apos;ve met is named on this page.</p>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <ul className="divide-y divide-line">
                {brain.people.map((p) => (
                  <li key={p.name}>
                    <details className="group py-3">
                      <summary
                        className={cx(
                          "flex cursor-pointer list-none items-center justify-between",
                          scene && inScene.includes(p) ? "text-glow-2" : "text-text",
                        )}
                      >
                        <span className="font-serif text-lg">{p.name}</span>
                        <span className="font-mono text-[10px] text-text-3">ch {p.first_chapter}</span>
                      </summary>
                      <p className="mt-2 text-sm leading-relaxed text-text-2">{p.about}</p>
                    </details>
                  </li>
                ))}
                {!brain.people.length && <Empty>No one yet. Keep reading.</Empty>}
              </ul>
            </>
          )}

          {tab === "places" && (
            <ul className="divide-y divide-line">
              {brain.places.map((p) => (
                <li key={p.name} className="py-3">
                  <div className="font-serif text-lg text-text">{p.name}</div>
                  {p.description && <p className="mt-1 text-sm text-text-2">{p.description}</p>}
                </li>
              ))}
              {!brain.places.length && <Empty>No places yet.</Empty>}
            </ul>
          )}

          {tab === "threads" && (
            <>
              <p className="mb-4 text-xs text-text-3">Questions the book has raised so far. Never the answers.</p>
              <ul className="space-y-3">
                {openThreads.map((t, i) => (
                  <li key={i} className="rounded-xl border border-line bg-surface px-4 py-3">
                    <p className="font-serif text-[17px] text-text italic">{t.question}</p>
                    <span className="font-mono text-[10px] text-text-3">raised in ch {t.chapter}</span>
                  </li>
                ))}
                {!openThreads.length && <Empty>Nothing open right now.</Empty>}
              </ul>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center font-serif text-text-3 italic">{children}</p>;
}
