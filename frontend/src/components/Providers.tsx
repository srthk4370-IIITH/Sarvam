"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { I18nProvider } from "@/lib/i18n";
import { local } from "@/lib/local";
import { Onboarding } from "@/components/blocks/you";
import { registerServiceWorker } from "@/components/blocks/you/hooks";

/**
 * App-wide: UI language (I18nProvider), the service worker (offline + push), and the
 * first-run onboarding overlay (voice-first, skippable; shown once).
 */
export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [lang, setLang] = useState("en-IN");
  const [onboard, setOnboard] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setLang(local.get("lang:default", "en-IN"));
      setOnboard(!local.get<boolean>("onboarded", false));
    });
    void registerServiceWorker();
  }, []);

  function done() {
    local.set("onboarded", true);
    setOnboard(false);
  }

  return (
    <I18nProvider language={lang}>
      {children}
      <Onboarding
        open={onboard}
        initialLanguage={lang}
        onLanguage={(code) => {
          setLang(code);
          local.set("lang:default", code);
        }}
        onDone={done}
        onTryClassic={() => {
          done();
          router.push("/library");
        }}
      />
    </I18nProvider>
  );
}
