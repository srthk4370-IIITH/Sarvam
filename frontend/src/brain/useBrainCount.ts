import { useEffect, useState } from "react";
import { worldApi, type BrainCount } from "@/lib/api-world";

/** What the reader has so far. Asks again (a few times) while the Brain is still reading. */
export function useBrainCount(bookId: string, position: number) {
  const [count, setCount] = useState<BrainCount | null>(null);
  useEffect(() => {
    let off = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const ask = () =>
      worldApi
        .brainCount(bookId, position)
        .then((c) => {
          if (off) return;
          setCount(c);
          if (c.working && ++tries < 6) timer = setTimeout(ask, 6000);
        })
        .catch(() => {});
    if (bookId) timer = setTimeout(ask, 600);
    return () => {
      off = true;
      clearTimeout(timer);
    };
  }, [bookId, position]);
  return count;
}

export const countParts = (c: BrainCount) =>
  (
    [
      [c.people, "person", "people"],
      [c.places, "place", "places"],
      [c.threads, "open question", "open questions"],
      [c.bonds, "bond", "bonds"],
    ] as const
  ).map(([n, one, many]) => ({ n, label: n === 1 ? one : many }));
