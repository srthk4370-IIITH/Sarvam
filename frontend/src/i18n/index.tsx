/**
 * App screens in the chosen language (PRD 6.0). `t(key, "English")`: English is the fallback and the source.
 * Strings come from the server's catalogue (hi-IN ships with it); anything missing or changed is sent once
 * to Sarvam Translate through POST /i18n/{language}, which caches it.
 */
import { useCallback, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { call, send, youApi } from "@/lib/api-you";
import { local } from "@/lib/local";

type Catalogue = { strings: Record<string, string>; sources?: Record<string, string> };

let language = typeof window === "undefined" ? "en-IN" : local.get("ui-lang", "en-IN");
let strings: Record<string, string> = {};
let sources: Record<string, string> = {};
let loaded = false;
let version = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const seen = new Map<string, string>(); // key -> English
const tried = new Set<string>(); // asked for once per language; a failure waits for the next visit
const listeners = new Set<() => void>();

const changed = () => {
  version++;
  listeners.forEach((l) => l());
};
const current = (key: string, english: string) => key in strings && (!(key in sources) || sources[key] === english);

function fill() {
  if (timer || !loaded || language === "en-IN") return;
  timer = setTimeout(async () => {
    timer = undefined;
    const lang = language;
    const missing = [...seen].filter(([k, en]) => !current(k, en) && !tried.has(k)).slice(0, 200);
    if (!missing.length) return;
    missing.forEach(([k]) => tried.add(k));
    try {
      const r = await call<Catalogue>(`/i18n/${lang}`, send("POST", { strings: Object.fromEntries(missing) }));
      if (lang !== language) return;
      strings = { ...strings, ...r.strings };
      sources = { ...sources, ...Object.fromEntries(missing) };
      changed();
      fill();
    } catch {
      // English stays on screen
    }
  }, 400);
}

export function t(key: string, fallback: string): string {
  if (language === "en-IN") return fallback;
  if (seen.get(key) !== fallback) {
    seen.set(key, fallback);
    fill();
  }
  return current(key, fallback) ? strings[key] : fallback;
}

async function load(next: string) {
  language = next;
  strings = {};
  sources = {};
  loaded = false;
  tried.clear();
  document.documentElement.lang = next.split("-")[0];
  changed();
  if (next === "en-IN") return;
  try {
    const r = await call<Catalogue>(`/i18n/${next}`);
    if (next !== language) return;
    strings = r.strings;
    sources = r.sources ?? {};
  } catch {
    // fill() will ask for what it needs
  }
  loaded = true;
  changed();
  fill();
}

export function setUiLanguage(next: string) {
  local.set("ui-lang", next);
  if (next !== language) void load(next);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** `t` that re-renders the component when the language or its strings change. */
export function useT() {
  const v = useSyncExternalStore(subscribe, () => version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useCallback((key: string, fallback: string) => t(key, fallback), [v]);
}

export function I18nProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const fromProfile = () => youApi.profile().then((p) => setUiLanguage(p.ui_language)).catch(() => {});
    const onPrefs = (e: Event) => {
      const d = (e as CustomEvent<{ key?: string; value?: string }>).detail;
      if (d?.key === "lang:ui" && d.value) setUiLanguage(d.value); // Settings
      else if (d?.key?.endsWith("ui-lang")) {
        const next = local.get("ui-lang", "en-IN");
        if (next !== language) void load(next);
      }
    };
    void load(local.get("ui-lang", "en-IN"));
    void fromProfile();
    addEventListener("bb:prefs", onPrefs);
    addEventListener("bb:account-changed", fromProfile);
    return () => {
      removeEventListener("bb:prefs", onPrefs);
      removeEventListener("bb:account-changed", fromProfile);
    };
  }, []);
  return <>{children}</>;
}
