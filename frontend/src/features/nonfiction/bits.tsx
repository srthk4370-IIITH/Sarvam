import type { Evidence } from "@/lib/api-nonfiction";
import { BookQuote, Choice, Kicker, cx } from "../kit";

/** Small pieces shared by the nonfiction features. */

export const chapterName = (title: string | undefined, n: number) => title?.replace(/^Chapter\s+[IVXLC\d]+\.\s*/i, "") || `Chapter ${n}`;

export const yearSpan = (y: [number, number], approx?: boolean) => `${y[0] === y[1] ? y[0] : `${y[0]}–${y[1]}`}${approx ? " ≈" : ""}`;

export function Quoted({ evidence, onJump }: { evidence: Evidence; onJump: (p: number) => void }) {
  return evidence ? <BookQuote text={evidence.text} position={evidence.position} onJump={onJump} label="FROM THE BOOK" /> : null;
}

export function Scope({ id, all, onChange }: { id: string; all: boolean; onChange: (all: boolean) => void }) {
  return (
    <Choice
      id={id}
      value={all ? "all" : "chapter"}
      onChange={(v) => onChange(v === "all")}
      options={[
        { id: "chapter", label: "This chapter" },
        { id: "all", label: "All so far" },
      ]}
    />
  );
}

/** A tick box row mark, maroon when the reader has chosen it. */
export function Mark({ on, round }: { on: boolean; round?: boolean }) {
  return <span aria-hidden className={cx("mt-1 grid h-3.5 w-3.5 shrink-0 place-items-center border transition-colors", round ? "rounded-full" : "rounded", on ? "border-maroon-3 bg-maroon" : "border-line-2")}>{on && <span className="h-1.5 w-1.5 rounded-full bg-ivory" />}</span>;
}

export function Stat({ label, children, yours }: { label: string; children: React.ReactNode; yours?: boolean }) {
  return (
    <div className={cx("rounded-xl border px-3 py-2", yours ? "border-maroon-3/40 bg-maroon/10" : "border-line")}>
      <Kicker>{label}</Kicker>
      <div className="mt-1 font-serif text-2xl text-ivory">{children}</div>
    </div>
  );
}
