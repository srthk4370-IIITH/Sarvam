import { useEffect, useState } from "react";
import { local } from "@/lib/local";

export type ReadingPrefs = { size: number; spacing: "snug" | "normal" | "airy"; font: "serif" | "sans" | "easier"; exam?: boolean };
export type MomentPrefs = { glimpses: boolean; questions: boolean; frequency: "rarely" | "sometimes" | "often"; firstTipAnswered?: boolean; never?: string[] };
export type Theme = "dark" | "light" | "sepia";

export const READING: ReadingPrefs = { size: 1, spacing: "normal", font: "serif" };
export const MOMENTS: MomentPrefs = { glimpses: true, questions: true, frequency: "often" };

export function writePref(key: string, value: unknown) {
  local.set(key, value);
  dispatchEvent(new CustomEvent("bb:prefs", { detail: { key } }));
}

/** A stored pref that follows 'bb:prefs' from anywhere in the app. */
export function usePref<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => local.get(key, fallback));
  useEffect(() => {
    const on = () => setV(local.get(key, fallback));
    addEventListener("bb:prefs", on);
    return () => removeEventListener("bb:prefs", on);
    // the fallback is a constant at every call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [v, (n: T) => writePref(key, n)];
}

/** Inline styles for the page text, from the Aa menu. */
export function bookStyle(p: ReadingPrefs, kids: boolean): React.CSSProperties {
  return {
    // at the defaults nothing is set, so the accessibility settings still apply
    ...(p.size !== 1 || kids ? { fontSize: `calc(clamp(1.18rem, 1rem + 0.5vw, 1.38rem) * ${p.size * (kids ? 1.18 : 1)} * var(--a11y-scale, 1))` } : {}),
    ...(p.spacing !== "normal" ? { lineHeight: p.spacing === "snug" ? 1.45 : 2 } : {}),
    ...(p.font === "sans" ? { fontFamily: "var(--font-sans, system-ui, sans-serif)" } : {}),
    ...(p.font === "easier" ? { fontFamily: '"Atkinson Hyperlegible", Verdana, Tahoma, sans-serif', letterSpacing: "0.03em", wordSpacing: "0.14em" } : {}),
  };
}
