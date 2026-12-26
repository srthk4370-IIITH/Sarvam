"use client";

/**
 * PE6: the interface in 11 languages.
 *
 * `en.json` is the single source catalogue. For another language the provider sends the catalogue
 * to the backend (POST /i18n/{lang}), which translates only new or changed strings with Sarvam
 * Translate and caches them. The result is also kept in localStorage, so a switch is instant
 * the second time. Until a translation arrives, English shows (never a blank UI).
 *
 * Mount once near the root:  <I18nProvider language={profile.ui_language}>…</I18nProvider>
 * Use anywhere:              const { t } = useT();  t("streak.days", { n: 4 })
 * Components work without a provider (English).
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import en from "./en.json";
import { youApi } from "@/lib/api-you";

type Dict = Record<string, string>;

function flatten(obj: Record<string, unknown>, prefix = ""): Dict {
  const out: Dict = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") Object.assign(out, flatten(v as Record<string, unknown>, key));
    else if (typeof v === "string") out[key] = v;
  }
  return out;
}

export const EN: Dict = flatten(en as Record<string, unknown>);

/** Short fingerprint of the catalogue so a changed en.json refreshes cached translations. */
function fingerprint(d: Dict): string {
  let h = 0;
  const s = JSON.stringify(d);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
const FP = fingerprint(EN);

export const UI_LANGUAGES: { code: string; name: string; english: string }[] = [
  { code: "en-IN", name: "English", english: "English" },
  { code: "hi-IN", name: "हिन्दी", english: "Hindi" },
  { code: "bn-IN", name: "বাংলা", english: "Bengali" },
  { code: "gu-IN", name: "ગુજરાતી", english: "Gujarati" },
  { code: "kn-IN", name: "ಕನ್ನಡ", english: "Kannada" },
  { code: "ml-IN", name: "മലയാളം", english: "Malayalam" },
  { code: "mr-IN", name: "मराठी", english: "Marathi" },
  { code: "od-IN", name: "ଓଡ଼ିଆ", english: "Odia" },
  { code: "pa-IN", name: "ਪੰਜਾਬੀ", english: "Punjabi" },
  { code: "ta-IN", name: "தமிழ்", english: "Tamil" },
  { code: "te-IN", name: "తెలుగు", english: "Telugu" },
];

export type TFn = (key: string, vars?: Record<string, string | number>) => string;

function format(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

const englishT: TFn = (key, vars) => format(EN[key] ?? key, vars);

type Ctx = { t: TFn; language: string; loading: boolean; error: string | null; setLanguage: (l: string) => void };
const I18nContext = createContext<Ctx>({ t: englishT, language: "en-IN", loading: false, error: null, setLanguage: () => {} });

function readCache(lang: string): Dict | null {
  try {
    const raw = localStorage.getItem(`bb:i18n:${lang}:${FP}`);
    return raw ? (JSON.parse(raw) as Dict) : null;
  } catch {
    return null;
  }
}

export function I18nProvider({ language: initial = "en-IN", children }: { language?: string; children: ReactNode }) {
  const [language, setLanguage] = useState(initial);
  const [dict, setDict] = useState<Dict | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setLanguage(initial), [initial]);

  useEffect(() => {
    let alive = true;
    document.documentElement.lang = language.split("-")[0];
    if (language === "en-IN") {
      setDict(null);
      return;
    }
    const cached = readCache(language);
    setDict(cached);
    if (cached) return;
    setLoading(true);
    setError(null);
    youApi
      .translateUi(language, en as Record<string, unknown>)
      .then((r) => {
        if (!alive) return;
        setDict(r.strings);
        try {
          localStorage.setItem(`bb:i18n:${language}:${FP}`, JSON.stringify(r.strings));
        } catch {}
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Couldn't translate the app."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [language]);

  const value = useMemo<Ctx>(
    () => ({
      t: (key, vars) => format(dict?.[key] ?? EN[key] ?? key, vars),
      language,
      loading,
      error,
      setLanguage,
    }),
    [dict, language, loading, error],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useT(): Ctx {
  return useContext(I18nContext);
}
