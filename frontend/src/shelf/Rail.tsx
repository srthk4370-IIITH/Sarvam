import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/ui/kit";

/** A sideways row without a browser scrollbar: arrows to move it, swipe or drag on touch. */
export function Rail({ children, className }: { children: ReactNode; className?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const move = (d: number) => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: "smooth" });
  const [at, setAt] = useState({ start: true, end: false });
  const look = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const next = { start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 };
    setAt((a) => (a.start === next.start && a.end === next.end ? a : next));
  }, []);
  // every render: the books inside may have arrived or changed
  useEffect(look);
  useEffect(() => {
    addEventListener("resize", look);
    return () => removeEventListener("resize", look);
  }, [look]);
  const arrow = "absolute top-1/3 z-10 hidden rounded-full border border-line-2 bg-room/85 p-2 text-ivory-2 hover:text-ivory sm:block";
  return (
    <div className="relative">
      <button type="button" aria-label="Scroll left" onClick={() => move(-1)} className={cx(arrow, "left-0", at.start && "invisible")}>
        <ChevronLeft size={16} />
      </button>
      <div ref={row} onScroll={look} className={cx("flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
        {children}
      </div>
      <button type="button" aria-label="Scroll right" onClick={() => move(1)} className={cx(arrow, "right-0", at.end && "invisible")}>
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
