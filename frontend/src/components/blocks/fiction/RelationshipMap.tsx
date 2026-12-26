"use client";

import type { BlockProps } from "@/components/BlockHost";
import { Bare } from "./instrument";
import { RelationshipWeb } from "./RelationshipWeb";

/** BlockHost entry for `relationship_map` (RD1 / F10, with RD2 weather). Weather on by default for romance. */
export default function RelationshipMapBlock({ bookId, position }: BlockProps) {
  return (
    <Bare>
      <RelationshipWeb bookId={bookId} position={position} weatherDefault />
    </Bare>
  );
}
