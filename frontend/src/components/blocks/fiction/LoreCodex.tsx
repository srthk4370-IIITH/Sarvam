"use client";

import type { BlockProps } from "@/components/BlockHost";
import { Bare } from "./instrument";
import { LoreCodex } from "./WorldBlocks";

/** BlockHost entry for `lore_codex` (FS1). */
export default function LoreCodexBlock({ bookId, position, language }: BlockProps) {
  return (
    <Bare>
      <LoreCodex bookId={bookId} position={position} language={language} />
    </Bare>
  );
}
