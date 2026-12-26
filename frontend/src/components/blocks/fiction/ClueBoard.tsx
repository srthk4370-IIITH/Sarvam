"use client";

import type { BlockProps } from "@/components/BlockHost";
import { Bare } from "./instrument";
import { ClueBoard, SuspectBoard } from "./MysteryBlocks";

/** BlockHost entry for `clue_board` (M1 clue tracker + M4 fair-play, M2 suspect board + replay). */
export default function ClueBoardBlock({ bookId, position }: BlockProps) {
  return (
    <Bare>
      <div className="space-y-8">
        <ClueBoard bookId={bookId} position={position} />
        <SuspectBoard bookId={bookId} position={position} />
      </div>
    </Bare>
  );
}
