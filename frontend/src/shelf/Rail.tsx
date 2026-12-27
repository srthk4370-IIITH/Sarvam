import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { cx } from "@/ui/kit";

/** A sideways row without a browser scrollbar: arrows to move it, swipe or drag on touch. */
export function Rail({ children, className }: { children: ReactNode; className?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const move = (d: number) => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: "smooth" });
  const arrow = "absolute top-1/3 z-10 hidden rounded-full border border-line-2 bg-room/85 p-2 text-ivory-2 hover:text-ivory sm:block";
  return (
    <div className="relative">
      <button type="button" aria-label="Scroll left" onClick={() => move(-1)} className={cx(arrow, "left-0")}>
        <ChevronLeft size={16} />
      </button>
      <div ref={row} className={cx("flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
        {children}
      </div>
      <button type="button" aria-label="Scroll right" onClick={() => move(1)} className={cx(arrow, "right-0")}>
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
