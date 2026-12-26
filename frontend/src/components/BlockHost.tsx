"use client";

/**
 * BlockHost: mounts genre/trait feature components ("blocks") built under components/blocks/**.
 *
 * CONTRACT for block authors
 * - One file per feature, DEFAULT export, client component ("use client").
 * - Props: BlockProps below. Read the Brain/text only through the spoiler wall (pass `position`).
 * - Render content only (no outer panel, no close button): the host gives you a glass panel
 *   with your label, the "why this is on" chip and a close button. Width is ~360px; scroll is handled.
 * - Handle your own loading/errors visibly (use Narrated / ErrorNote from components/ui).
 * - Feature ids come from GET /traits/registry (`features[].feature`) and
 *   GET /books/{id}/traits?chapter= (`active[].feature`, `available[].feature`).
 *
 * To wire a block: a default export taking BlockProps → one lazyBlock(...) line in BLOCKS;
 * a named export with other props → an adapter in blockAdapters.tsx + adapted("id").
 * Built-in features (BUILTIN_FEATURES) are handed back to the reader instead.
 */

import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "motion/react";
import { Layers3, X } from "lucide-react";
import { Component, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { isComingSoon } from "@/lib/api";
import { worldApi, type ActiveFeature } from "@/lib/api-world";
import { ErrorNote, Narrated, cx, ease } from "@/components/ui";
import type { AdaptedId } from "./blockAdapters";

export type BlockProps = {
  bookId: string;
  /** reader's position (last sentence index on the page): the spoiler wall */
  position: number;
  chapter: number;
  page: number;
  /** reading/listening language code, e.g. "hi-IN" */
  language: string;
  /** jump the reader to a chapter/page (e.g. "where did this happen?") */
  onJump: (chapter: number, page: number) => void;
  /** jump the reader to a sentence position (study blocks and evidence quotes use this) */
  onJumpTo: (position: number) => void;
};

function Loading() {
  return <Narrated lines={["Opening the lens…", "Reading only up to your page…"]} />;
}

/** Lazy-load one block with the narrated fallback. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lazyBlock = (load: () => Promise<{ default: ComponentType<any> }>) => dynamic(load, { loading: Loading }) as ComponentType<BlockProps>;

/** One adapter from blockAdapters.tsx, loaded lazily (all adapters share one chunk). */
const adapted = (id: AdaptedId) =>
  lazyBlock(() => import("./blockAdapters").then((m) => ({ default: m.A[id] as ComponentType<BlockProps> })));

/** feature id → lazily loaded component. Ids from GET /traits/registry. */
const BLOCKS: Partial<Record<string, ComponentType<BlockProps>>> = {
  // fiction: default exports that already take BlockProps
  clue_board: lazyBlock(() => import("./blocks/fiction/ClueBoard")),
  lore_codex: lazyBlock(() => import("./blocks/fiction/LoreCodex")),
  relationship_map: lazyBlock(() => import("./blocks/fiction/RelationshipMap")),
  threads_board: lazyBlock(() => import("./blocks/fiction/ThreadsBoard")),
  // nonfiction: default exports (NonfictionBlockProps ⊂ BlockProps)
  life_timeline: lazyBlock(() => import("./blocks/nonfiction/LifeTimeline")),
  era_card: lazyBlock(() => import("./blocks/nonfiction/EraCard")),
  decision_points: lazyBlock(() => import("./blocks/nonfiction/DecisionPoints")),
  takeaways: lazyBlock(() => import("./blocks/nonfiction/Takeaways")),
  try_it: lazyBlock(() => import("./blocks/nonfiction/TryIt")),
  interview_at_age: lazyBlock(() => import("./blocks/nonfiction/Interview")),
  letters_across_time: lazyBlock(() => import("./blocks/nonfiction/Letters")),
  where_it_happened: lazyBlock(() => import("./blocks/nonfiction/WhereItHappened")),
  research_behind: lazyBlock(() => import("./blocks/nonfiction/ResearchBehind")),
  my_rulebook: lazyBlock(() => import("./blocks/nonfiction/Rulebook")),
  // named exports, via adapters
  book_club: adapted("book_club"),
  soundscape: adapted("soundscape"),
  scene_light: adapted("scene_light"),
  world_map: adapted("world_map"),
  world_rules: adapted("world_rules"),
  farewells: adapted("farewells"),
  word_bank: adapted("word_bank"),
  kids_corner: adapted("kids_corner"),
  storyteller: adapted("storyteller"),
  old_words: adapted("old_words"),
  fold_descriptions: adapted("fold_descriptions"),
  read_along: adapted("read_along"),
  argument_map: adapted("argument_map"),
  formula_sheet: adapted("formula_sheet"),
  jargon_explainer: adapted("jargon_explainer"),
  line_meanings: adapted("line_meanings"),
  many_readings: adapted("many_readings"),
  mind_shift_meter: adapted("mind_shift_meter"),
  guess_next_step: adapted("guess_next_step"),
  teach_kid: adapted("teach_kid"),
  confusion_pin: adapted("confusion_pin"),
  exam_mode: adapted("exam_mode"),
  debate_author: adapted("debate_author"),
  steelman: adapted("steelman"),
  thinkers_table: adapted("thinkers_table"),
  recital: adapted("recital"),
  play_roles: adapted("play_roles"),
  anthology: adapted("anthology"),
};

/** Features the reader already implements natively; the host hands these back to the reader. */
export const BUILTIN_FEATURES = ["full_cast", "talk_to_character", "sealed_envelopes", "predict_twist", "who_is_this"] as const;

export function hasBlock(feature: string) {
  return Boolean(BLOCKS[feature]);
}

class BlockBoundary extends Component<{ children: ReactNode; name: string }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : "This lens hit a problem." };
  }
  render() {
    if (this.state.error)
      return (
        <ErrorNote onRetry={() => this.setState({ error: null })}>
          {this.props.name} couldn&apos;t open: {this.state.error}
        </ErrorNote>
      );
    return this.props.children;
  }
}

/** Renders one block by feature id, or a quiet "coming soon". */
export function BlockSlot({ feature, label, ...props }: BlockProps & { feature: string; label?: string }) {
  const C = BLOCKS[feature];
  if (!C)
    return (
      <div className="rounded-xl border border-dashed border-line-2 px-4 py-5 text-center">
        <div className="label mb-1">Coming soon</div>
        <p className="text-sm text-text-2">{label ?? feature} is still being built.</p>
      </div>
    );
  return (
    <BlockBoundary name={label ?? feature}>
      <C {...props} />
    </BlockBoundary>
  );
}

/**
 * The lenses tray: the features the system switched on for this chapter, with "why this is on".
 * Summon-only: nothing opens by itself. Built-in features are handed to the reader via onBuiltin.
 */
export function LensTray({
  open,
  onClose,
  onBuiltin,
  ...props
}: BlockProps & {
  open: boolean;
  onClose: () => void;
  /** return true if the reader handled this feature itself (e.g. opens Talk) */
  onBuiltin: (feature: string) => boolean;
}) {
  const { bookId, chapter } = props;
  const [active, setActive] = useState<ActiveFeature[] | null>(null);
  const [available, setAvailable] = useState<ActiveFeature[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "soon" | "error">("idle");
  const [mounted, setMounted] = useState<ActiveFeature | null>(null);

  useEffect(() => {
    if (!open) return;
    let off = false;
    queueMicrotask(() => setState("loading"));
    worldApi
      .traits(bookId, chapter)
      .then((t) => {
        if (off) return;
        setActive(t.active ?? []);
        setAvailable(t.available ?? []);
        setState("idle");
      })
      .catch((e) => !off && setState(isComingSoon(e) ? "soon" : "error"));
    return () => {
      off = true;
    };
  }, [open, bookId, chapter]);

  function pick(f: ActiveFeature) {
    if (onBuiltin(f.feature)) {
      onClose();
      return;
    }
    setMounted(f);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="tray"
          role="dialog"
          aria-label="Lenses"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.35, ease }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              if (mounted) setMounted(null);
              else onClose();
            }
          }}
          className="glass fixed top-14 right-3 bottom-24 z-40 flex w-[min(380px,calc(100vw-24px))] flex-col rounded-2xl"
        >
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <Layers3 size={14} className="text-glow" />
              <h2 className="text-[13px] font-medium text-text">{mounted ? mounted.label ?? mounted.feature : "Lenses for this chapter"}</h2>
            </div>
            <button
              onClick={() => (mounted ? setMounted(null) : onClose())}
              aria-label={mounted ? "Back to lenses" : "Close lenses"}
              className="rounded-full p-1.5 text-text-3 hover:bg-surface-2 hover:text-text"
            >
              <X size={15} />
            </button>
          </header>
          <div className="scrollbar-thin flex-1 overflow-y-auto p-4">
            {mounted ? (
              <>
                {mounted.why && <WhyChip why={mounted.why} />}
                <div className="mt-3">
                  <BlockSlot feature={mounted.feature} label={mounted.label} {...props} />
                </div>
              </>
            ) : state === "loading" && !active ? (
              <Narrated lines={["Reading this chapter's shape…", "Choosing what fits here…"]} />
            ) : state === "soon" ? (
              <p className="text-sm text-text-3">Lenses are still being built on the server.</p>
            ) : state === "error" ? (
              <ErrorNote onRetry={() => setActive(null)}>Couldn&apos;t read this chapter&apos;s traits.</ErrorNote>
            ) : (
              <>
                <p className="mb-3 text-xs text-text-3">Switched on because of what this chapter is like. Open one only if you want it.</p>
                <ul className="space-y-2">
                  {(active ?? []).map((f) => (
                    <LensRow key={f.feature} f={f} onPick={() => pick(f)} />
                  ))}
                  {active && !active.length && <p className="text-sm text-text-3">Nothing special here. Just read.</p>}
                </ul>
                {available.length > 0 && (
                  <details className="mt-5">
                    <summary className="label cursor-pointer list-none hover:text-text-2">More for this book ({available.length})</summary>
                    <ul className="mt-2 space-y-2">
                      {available.map((f) => (
                        <LensRow key={f.feature} f={f} onPick={() => pick(f)} quiet />
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function WhyChip({ why }: { why: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line-2 bg-white/[0.03] px-2.5 py-1 text-[11px] text-text-2">
      <span className="h-1 w-1 rounded-full bg-glow" />
      {why}
    </span>
  );
}

function LensRow({ f, onPick, quiet }: { f: ActiveFeature; onPick: () => void; quiet?: boolean }) {
  const builtin = (BUILTIN_FEATURES as readonly string[]).includes(f.feature);
  const ready = builtin || hasBlock(f.feature);
  return (
    <li>
      <button
        onClick={onPick}
        className={cx(
          "w-full rounded-xl border px-3 py-2.5 text-left transition",
          quiet ? "border-line hover:border-line-2" : "border-line-2 bg-white/[0.02] hover:border-glow/40",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-text">{f.label ?? f.feature}</span>
          <span className="readout text-[10px] text-text-3">{ready ? f.prd ?? "" : "soon"}</span>
        </div>
        {f.why && <p className="mt-1 text-[11px] leading-snug text-text-3">{f.why}</p>}
      </button>
    </li>
  );
}

