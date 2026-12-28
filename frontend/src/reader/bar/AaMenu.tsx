import { useEffect, type ReactNode } from "react";
import { cx } from "@/ui/kit";
import { MOMENTS, READING, usePref, writePref, type MomentPrefs, type ReadingPrefs, type Theme } from "./prefs";

/** Text, theme and prompts, without leaving the book. */
export function AaMenu({ open, onClose, exam, kids }: { open: boolean; onClose: () => void; exam?: ReactNode; kids?: boolean }) {
  const [reading, setReading] = usePref<ReadingPrefs>("reading-prefs", READING);
  const [prompts, setPrompts] = usePref<MomentPrefs>("moments-prefs", MOMENTS);
  const [theme] = usePref<Theme>("mode", "dark");
  const [readAlong, setReadAlong] = usePref("kids-read-along", true);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  const size = (d: number) => setReading({ ...reading, size: Math.round(Math.max(0.85, Math.min(1.5, reading.size + d)) * 100) / 100 });
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden />
      <div role="dialog" aria-label="Text and prompts" className="scroll-thin fixed inset-x-2 bottom-[5.25rem] z-50 mx-auto max-h-[65dvh] max-w-md space-y-3 overflow-y-auto rounded-2xl border border-line-2 bg-room-2 p-4 text-ivory shadow-2xl">
        <Row label="Text size">
          <Choice on={false} focus onClick={() => size(-0.1)} label="Smaller text">
            A−
          </Choice>
          <span className="w-12 text-center text-sm tabular-nums">{Math.round(reading.size * 100)}%</span>
          <Choice on={false} onClick={() => size(0.1)} label="Larger text">
            A+
          </Choice>
        </Row>
        <Row label="Line spacing">
          {(["snug", "normal", "airy"] as const).map((s) => (
            <Choice key={s} on={reading.spacing === s} onClick={() => setReading({ ...reading, spacing: s })}>
              {s}
            </Choice>
          ))}
        </Row>
        <Row label="Letters">
          {([["serif", "Serif"], ["sans", "Sans"], ["easier", "Easier"]] as const).map(([f, name]) => (
            <Choice key={f} on={reading.font === f} onClick={() => setReading({ ...reading, font: f })}>
              {name}
            </Choice>
          ))}
        </Row>
        <Row label="Theme">
          {([["dark", "Night"], ["light", "Cream page"], ["sepia", "Sepia"]] as const).map(([m, name]) => (
            <Choice
              key={m}
              on={theme === m}
              onClick={() => {
                document.documentElement.dataset.mode = m;
                writePref("mode", m);
              }}
            >
              {name}
            </Choice>
          ))}
        </Row>
        {kids && (
          <Row label="Read along">
            {[true, false].map((v) => (
              <Choice key={String(v)} on={readAlong === v} onClick={() => setReadAlong(v)}>
                {v ? "On" : "Off"}
              </Choice>
            ))}
          </Row>
        )}
        {(["glimpses", "questions"] as const).map((k) => (
          <Row key={k} label={k === "glimpses" ? "Glimpses" : "Questions"}>
            {[true, false].map((v) => (
              <Choice key={String(v)} on={prompts[k] === v} onClick={() => setPrompts({ ...prompts, [k]: v })}>
                {v ? "On" : "Off"}
              </Choice>
            ))}
          </Row>
        ))}
        <Row label="How often">
          {(["rarely", "sometimes", "often"] as const).map((f) => (
            <Choice key={f} on={prompts.frequency === f} onClick={() => setPrompts({ ...prompts, frequency: f })}>
              {f}
            </Choice>
          ))}
        </Row>
        {exam}
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-3">
      <span className="text-sm text-ivory-2">{label}</span>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}

function Choice({ on, onClick, children, label, focus }: { on: boolean; onClick: () => void; children: ReactNode; label?: string; focus?: boolean }) {
  return (
    <button type="button" autoFocus={focus} aria-pressed={on} aria-label={label} onClick={onClick} className={cx("min-h-9 rounded-full border px-3 text-[13px] capitalize", on ? "border-maroon-3 bg-maroon text-ivory" : "border-line-2 text-ivory-2 hover:text-ivory")}>
      {children}
    </button>
  );
}
