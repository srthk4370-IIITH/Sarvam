import { useEffect, useState } from "react";
import { LoadingTip } from "@/moments/Tip";
import { cx } from "./kit";

/** True once `pending` has lasted `ms`. */
export function useSlow(pending: boolean, ms = 8000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setSlow(true), ms);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [pending, ms]);
  return pending && slow;
}

export function StillThinking({ pending, after = 8000 }: { pending: boolean; after?: number }) {
  const slow = useSlow(pending, after);
  return (
    <p role="status" className={cx("text-sm text-ivory-3 italic", !slow && "sr-only")}>
      {slow ? "Still thinking..." : ""}
    </p>
  );
}

export function Skeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cx("space-y-2.5", className)} role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-3.5 animate-pulse rounded-full bg-ivory/10" style={{ width: i === lines - 1 && lines > 1 ? "62%" : "100%" }} />
      ))}
    </div>
  );
}

/** Skeleton for a page or list still loading, with "Still thinking..." after 8 s. */
export function Loading({ lines = 4, className }: { lines?: number; className?: string }) {
  return (
    <div className={cx("space-y-3", className)}>
      <Skeleton lines={lines} />
      <StillThinking pending />
      <LoadingTip className="pt-4" />
    </div>
  );
}
