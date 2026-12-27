import type { Accessibility } from "@/lib/api-you";
import { local } from "@/lib/local";

/** PE7. The global stylesheet has no accessibility rules, so they are injected from here. */
const CSS = `
html[data-scaled] { font-size: calc(100% * var(--a11y-ui, 1)); }
html[data-scaled] .book { font-size: calc(clamp(1.18rem, 1rem + 0.5vw, 1.38rem) * var(--a11y-scale, 1)); }
html[data-spaced] .book { line-height: calc(1.62 * var(--a11y-line, 1)); }
html[data-contrast="high"] { --ivory: #ffffff; --ivory-2: #ece5e0; --ivory-3: #c4b8b2; --line: rgba(var(--wash),.28); --line-2: rgba(var(--wash),.45); }
html[data-contrast="high"][data-mode="light"], html[data-contrast="high"][data-mode="sepia"] { --ivory: #000000; --ivory-2: #1a1a1a; --ivory-3: #3a3a3a; }
html[data-contrast="high"][data-mode] .bg-leaf { --ivory: #000; --ivory-2: #111; --ivory-3: #2a1f1d; --line-2: rgba(0,0,0,.55); }
html[data-contrast="high"][data-mode="dark"] .bg-leaf { --ivory: #fff; --ivory-2: #ece5e0; --ivory-3: #c4b8b2; --line-2: rgba(255,240,232,.45); }
html[data-contrast="high"] .chrome { background: none; color: var(--ivory); filter: none; }
html[data-contrast="high"] .grain { display: none; }
html[data-contrast="high"] :is(button, input, select, textarea, nav) { border-color: var(--line-2); }
html[data-contrast="high"] :focus-visible { outline: 3px solid var(--ivory); }
html[data-motion="reduce"] *, html[data-motion="reduce"] *::before, html[data-motion="reduce"] *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
html[data-font="dyslexia"] body, html[data-font="dyslexia"] .book, html[data-font="dyslexia"] .font-serif { font-family: "OpenDyslexic", "Atkinson Hyperlegible", Verdana, sans-serif; letter-spacing: .02em; word-spacing: .12em; }
`;

export function applyAccessibility(a: Accessibility | null | undefined) {
  if (typeof document === "undefined" || !a) return;
  if (!document.getElementById("bb-a11y")) {
    const s = document.createElement("style");
    s.id = "bb-a11y";
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  const el = document.documentElement;
  const scale = a.large_text ? Math.max(a.text_scale, 1.25) : a.text_scale;
  el.toggleAttribute("data-scaled", scale !== 1);
  el.toggleAttribute("data-spaced", a.line_spacing !== 1);
  el.dataset.largeText = String(scale >= 1.25);
  el.dataset.contrast = a.high_contrast ? "high" : "normal";
  el.dataset.motion = a.reduce_motion ? "reduce" : "auto";
  el.dataset.font = a.dyslexia_font ? "dyslexia" : "default";
  el.dataset.captions = String(a.captions);
  el.style.setProperty("--a11y-scale", String(scale));
  el.style.setProperty("--a11y-ui", String(1 + (scale - 1) / 3));
  el.style.setProperty("--a11y-line", String(a.line_spacing));
  // voice navigation turns the "Saathi" magic word on (and off) when it changes
  const prev = local.get<Accessibility | null>("a11y", null);
  if (prev && prev.voice_navigation !== a.voice_navigation) {
    local.set("magicWord", a.voice_navigation);
    dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "magicWord", value: a.voice_navigation } }));
  }
  local.set("a11y", a);
  dispatchEvent(new CustomEvent("bb:a11y", { detail: a }));
}

/** Read the saved settings anywhere (the profile may not have loaded yet). */
export function a11y(): Partial<Accessibility> {
  return local.get<Accessibility | null>("a11y", null) ?? {};
}

// Re-apply what was chosen last time, before the profile has loaded.
applyAccessibility(local.get<Accessibility | null>("a11y", null));
