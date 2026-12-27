"use client";

import type { ReactNode } from "react";
import type { Page } from "@/lib/api";
import type { Entity, Ponder } from "@/lib/api-living";
import { cx } from "@/components/ui";

type Seg = { s: number; e: number; ent: Entity };

/**
 * The page's text with the Brain woven in (PRD 6.4 "Living names"): names the reader has met
 * get a faint dotted underline; tapping one opens a presence card. The pondering-stop passage
 * glows from the margin, and the text after it dims while the question is open.
 */
export function LivingText({
  page,
  entities,
  ponder,
  dimAfter,
  openId,
  speaking,
  calling = [],
  onName,
  passageRef,
}: {
  page: Page;
  entities: Entity[];
  ponder: Ponder | null;
  dimAfter: boolean;
  openId: string | null;
  speaking: string | null;
  /** characters whose first-impression word is ready to be revisited: their names call softly */
  calling?: string[];
  onName: (e: Entity, el: HTMLElement) => void;
  passageRef: (start: number, el: HTMLElement | null) => void;
}) {
  const byPassage = new Map<number, Seg[]>();
  for (const ent of entities)
    for (const sp of ent.spans) {
      const list = byPassage.get(sp.passage_start) ?? [];
      list.push({ s: sp.char_start, e: sp.char_end, ent });
      byPassage.set(sp.passage_start, list);
    }
  const ponderAt = ponder ? page.passages.findIndex((p) => p.start === ponder.passage_start) : -1;
  return (
    <>
      {page.passages.map((p, i) => {
        const text = p.sentences.join(" ");
        const segs = (byPassage.get(p.start) ?? []).sort((a, b) => a.s - b.s);
        const isPonder = ponder?.passage_start === p.start;
        const dim = dimAfter && ponderAt >= 0 && i > ponderAt;
        const parts: ReactNode[] = [];
        let at = 0;
        for (const seg of segs) {
          if (seg.s < at) continue;
          if (seg.s > at) parts.push(...emphasis(text.slice(at, seg.s), `${p.start}-${at}`));
          const ent = seg.ent;
          parts.push(
            <button
              key={`${p.start}-n-${seg.s}`}
              type="button"
              className="living-name"
              data-kind={ent.kind}
              data-open={openId === ent.id}
              data-speaking={speaking != null && speaking === ent.name}
              data-calling={calling.some((c) => c.toLowerCase() === ent.name.toLowerCase())}
              onClick={(ev) => onName(ent, ev.currentTarget)}
              aria-label={`${text.slice(seg.s, seg.e)}: who is this so far`}
            >
              {text.slice(seg.s, seg.e)}
            </button>,
          );
          at = seg.e;
        }
        if (at < text.length) parts.push(...emphasis(text.slice(at), `${p.start}-${at}`));
        return (
          <p
            key={p.start}
            ref={(el) => passageRef(p.start, el)}
            data-start={p.start}
            className={cx(isPonder && "ponder-passage", "after-ponder")}
            data-dim={dim}
          >
            {parts}
          </p>
        );
      })}
    </>
  );
}

/** Plain-text e-books mark italics as _word_; show them as real emphasis. */
function emphasis(text: string, key: string): ReactNode[] {
  const parts = text.split(/_([^_\n]+)_/g);
  return parts.map((part, i) => (i % 2 ? <em key={`${key}-${i}`}>{part}</em> : <span key={`${key}-${i}`}>{part}</span>));
}
