"use client";

/**
 * PE1 voice onboarding: pick the app language, then three spoken questions (Bulbul asks,
 * Saaras listens, sarvam-105b understands), then a declared age band (PE4). Everything skippable.
 * Nothing is saved until the end, and the reader confirms each answer ("Here's what I understood").
 *
 * Mount once at the root, shown when `profile.onboarded` is false:
 *   <Onboarding open={!profile.onboarded} onDone={setProfile} onLanguage={i18n.setLanguage} onTryClassic={...} />
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Keyboard, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { UI_LANGUAGES, useT } from "@/lib/i18n";
import { playClips, youApi, type AgeBand, type OnboardingParse, type OnboardingSettings, type Profile } from "@/lib/api-you";
import { Alert, Btn, Field, HoldMic, Kicker, Loading, Pills, cn, easeOut, errorText } from "./kit";

const STEPS = ["language", "languages", "goal", "you", "age"] as const;
type Step = (typeof STEPS)[number];

const LANG_NAME: Record<string, string> = Object.fromEntries(UI_LANGUAGES.map((l) => [l.code, `${l.name}`]));

export function Onboarding({
  open,
  onDone,
  onLanguage,
  onTryClassic,
  initialLanguage = "en-IN",
}: {
  open: boolean;
  onDone: (p: Profile) => void;
  onLanguage?: (code: string) => void;
  onTryClassic?: () => void;
  initialLanguage?: string;
}) {
  const { t } = useT();
  const reduce = useReducedMotion();
  const [step, setStep] = useState<Step>("language");
  const [lang, setLang] = useState(initialLanguage);
  const [questions, setQuestions] = useState<Record<string, { text: string; audios?: string[] }>>({});
  const [settings, setSettings] = useState<OnboardingSettings>({});
  const [heard, setHeard] = useState<OnboardingParse | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [age, setAge] = useState<AgeBand | null>(null);
  const [guardian, setGuardian] = useState(false);
  const [usedVoice, setUsedVoice] = useState(false);
  const stopAudio = useRef<() => void>(() => {});

  const idx = STEPS.indexOf(step);

  // The device's own Indian language (if any) first, then English and Hindi.
  const [suggested, setSuggested] = useState<string[]>(["en-IN", "hi-IN", "ta-IN"]);
  useEffect(() => {
    const device = (navigator.languages ?? [navigator.language])
      .map((l) => UI_LANGUAGES.find((u) => u.code.split("-")[0] === l.split("-")[0])?.code)
      .find((c) => c && c !== "en-IN" && c !== "hi-IN");
    if (device) setSuggested([device, "en-IN", "hi-IN"]);
  }, []);

  function pickLang(code: string) {
    setLang(code);
    setQuestions({});
    onLanguage?.(code);
  }

  // Fetch the questions (and their voice) in the chosen language.
  useEffect(() => {
    if (!open || step === "language") return;
    if (Object.keys(questions).length) return;
    youApi
      .onboardingPrompts(lang, true)
      .then((r) => setQuestions(Object.fromEntries(r.questions.map((q) => [q.id, q]))))
      .catch(() => setQuestions({}));
  }, [open, step, lang, questions]);

  // Ask each question aloud when it appears.
  useEffect(() => {
    stopAudio.current();
    const q = questions[step];
    if (open && q?.audios?.length) stopAudio.current = playClips(q.audios);
    return () => stopAudio.current();
  }, [step, questions, open]);

  function next() {
    setHeard(null);
    setTyped("");
    setTyping(false);
    setError(null);
    setStep(STEPS[Math.min(idx + 1, STEPS.length - 1)]);
  }

  async function understand(p: Promise<OnboardingParse>, voice: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await p;
      if (r.skip) return next();
      setHeard(r);
      if (voice) setUsedVoice(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function finish(skipped = false) {
    setBusy(true);
    try {
      const p = await youApi.patchProfile({
        ...(skipped ? {} : settings),
        ui_language: lang,
        ...(age ? { age_band: age, guardian_consent: age === "under13" && guardian } : {}),
        onboarded: true,
        onboarded_by: skipped ? "skipped" : usedVoice ? "voice" : "typed",
      });
      onDone(p);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const q = questions[step];
  const fallbackQ: Record<string, string> = { languages: t("onboarding.q_languages"), goal: t("onboarding.q_goal"), you: t("onboarding.q_you") };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={t("onboarding.kicker")}
          className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-[#050506]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
        >
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_520px_at_50%_-10%,rgba(255,154,82,0.10),transparent_60%),radial-gradient(700px_500px_at_100%_110%,rgba(124,196,255,0.06),transparent_60%)]" />

          {/* top bar: step ticks + skip */}
          <div className="relative flex items-center justify-between px-6 pt-6 sm:px-10">
            <div className="flex items-center gap-3">
              <span className="font-mono text-[11px] tabular-nums text-text-3">
                {String(idx + 1).padStart(2, "0")} / {String(STEPS.length).padStart(2, "0")}
              </span>
              <div className="flex gap-1" aria-hidden>
                {STEPS.map((s, i) => (
                  <span key={s} className={cn("h-[3px] w-6 rounded-full transition", i <= idx ? "bg-glow" : "bg-white/10")} />
                ))}
              </div>
            </div>
            <button onClick={() => void finish(true)} className="flex items-center gap-1.5 text-sm text-text-3 hover:text-text">
              {t("onboarding.skip_all")} <X size={14} />
            </button>
          </div>

          <div className="relative mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-12 sm:px-10">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12, filter: "blur(6px)" }}
                transition={{ duration: 0.5, ease: easeOut }}
              >
                <Kicker>{t("onboarding.kicker")}</Kicker>

                {step === "language" && (
                  <>
                    <h1 className="mt-3 font-serif text-4xl leading-tight text-text italic sm:text-5xl">{t("onboarding.pick_language")}</h1>
                    <p className="mt-3 text-sm text-text-3">{t("onboarding.pick_language_hint")}</p>
                    {/* Hick's law: three choices (device language, English, Hindi), the rest in one dropdown. */}
                    <div className="mt-8 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {suggested.map((code) => {
                        const l = UI_LANGUAGES.find((x) => x.code === code)!;
                        return (
                          <button
                            key={l.code}
                            onClick={() => pickLang(l.code)}
                            aria-pressed={lang === l.code}
                            className={cn(
                              "flex items-baseline justify-between rounded-xl border px-4 py-3.5 text-left backdrop-blur transition",
                              lang === l.code ? "border-glow/70 bg-glow/10" : "border-white/[0.08] bg-white/[0.02] hover:border-white/20",
                            )}
                          >
                            <span className={cn("text-lg", lang === l.code ? "text-glow-2" : "text-text")}>{l.name}</span>
                            <span className="font-mono text-[10px] uppercase tracking-wider text-text-3">{l.english}</span>
                          </button>
                        );
                      })}
                    </div>
                    <label className="mt-3 flex items-center gap-3 text-sm text-text-3">
                      {t("onboarding.more_languages")}
                      <select
                        value={suggested.includes(lang) ? "" : lang}
                        onChange={(e) => e.target.value && pickLang(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#0d0d10] px-3 py-1.5 text-sm text-text outline-none focus:border-glow/50"
                      >
                        <option value="">—</option>
                        {UI_LANGUAGES.filter((l) => !suggested.includes(l.code)).map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.name} · {l.english}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="mt-10 flex flex-wrap items-center gap-3">
                      <Btn variant="primary" onClick={next}>
                        {t("common.next")} <ArrowRight size={15} />
                      </Btn>
                      {onTryClassic && (
                        <Btn variant="quiet" onClick={onTryClassic}>
                          {t("onboarding.try_classic")}
                        </Btn>
                      )}
                    </div>
                  </>
                )}

                {(step === "languages" || step === "goal" || step === "you") && (
                  <>
                    <h1 className="mt-3 font-serif text-3xl leading-snug text-text italic sm:text-4xl">{q?.text ?? fallbackQ[step]}</h1>
                    <div className="mt-2 flex items-center gap-3 text-sm text-text-3">
                      <span>{t("onboarding.voice_or_type")}</span>
                      {q?.audios?.length ? (
                        <button
                          onClick={() => {
                            stopAudio.current();
                            stopAudio.current = playClips(q.audios ?? []);
                          }}
                          aria-label={t("common.play")}
                          className="rounded-full p-1.5 text-text-3 hover:bg-white/5 hover:text-glow-2"
                        >
                          <Volume2 size={15} />
                        </button>
                      ) : null}
                    </div>

                    {!heard && (
                      <div className="mt-10 flex flex-col items-start gap-6">
                        <div className="flex items-center gap-5">
                          <HoldMic
                            size="lg"
                            busy={busy}
                            label={t("common.hold_to_talk")}
                            onBlob={(b) => void understand(youApi.onboardingVoice(b, step), true)}
                            onError={setError}
                          />
                          <div className="text-sm text-text-2">
                            {busy ? <Loading label={t("common.listening")} /> : t("common.hold_to_talk")}
                            <button
                              onClick={() => setTyping((v) => !v)}
                              className="mt-1 flex items-center gap-1.5 text-xs text-text-3 hover:text-text"
                            >
                              <Keyboard size={13} /> {t("common.type_instead")}
                            </button>
                          </div>
                        </div>
                        {typing && (
                          <form
                            className="flex w-full gap-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (typed.trim()) void understand(youApi.onboardingParse(typed.trim(), step), false);
                            }}
                          >
                            <div className="flex-1">
                              <Field value={typed} onChange={setTyped} autoFocus maxLength={500} />
                            </div>
                            <Btn type="submit" variant="ghost" disabled={busy || !typed.trim()}>
                              {t("common.send")}
                            </Btn>
                          </form>
                        )}
                        <Btn variant="quiet" onClick={next}>
                          {t("common.skip")}
                        </Btn>
                      </div>
                    )}

                    {heard && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mt-8 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5"
                      >
                        <Kicker>{t("onboarding.heard")}</Kicker>
                        <p className="mt-1.5 font-serif text-lg italic text-text-2">“{heard.transcript}”</p>
                        <Kicker className="mt-5">{t("onboarding.understood")}</Kicker>
                        <SettingChips s={heard.settings} />
                        {heard.confirmation && <p className="mt-3 text-sm text-text-2">{heard.confirmation}</p>}
                        <div className="mt-5 flex gap-2">
                          <Btn
                            variant="primary"
                            onClick={() => {
                              setSettings((cur) => ({ ...cur, ...heard.settings }));
                              if (heard.settings.age_band) setAge(heard.settings.age_band);
                              next();
                            }}
                          >
                            {t("onboarding.looks_right")}
                          </Btn>
                          <Btn variant="ghost" onClick={() => setHeard(null)}>
                            {t("onboarding.say_again")}
                          </Btn>
                        </div>
                      </motion.div>
                    )}
                  </>
                )}

                {step === "age" && (
                  <>
                    <h1 className="mt-3 font-serif text-4xl leading-tight text-text italic">{t("onboarding.age_title")}</h1>
                    <p className="mt-3 text-sm text-text-3">{t("onboarding.age_hint")}</p>
                    <div className="mt-8">
                      <Pills
                        label={t("onboarding.age_title")}
                        value={age}
                        onChange={setAge}
                        options={[
                          { value: "under13", label: t("onboarding.age_under13") },
                          { value: "13to17", label: t("onboarding.age_13to17") },
                          { value: "18plus", label: t("onboarding.age_18plus") },
                        ]}
                      />
                    </div>
                    {age === "under13" && (
                      <label className="mt-5 flex items-center gap-3 text-sm text-text-2">
                        <input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} className="h-4 w-4 accent-[var(--glow)]" />
                        {t("onboarding.guardian")}
                      </label>
                    )}
                    {Object.keys(settings).length > 0 && (
                      <div className="mt-8">
                        <Kicker>{t("onboarding.understood")}</Kicker>
                        <SettingChips s={settings} />
                      </div>
                    )}
                    <div className="mt-10 flex items-center gap-3">
                      <Btn variant="primary" disabled={busy} onClick={() => void finish(false)}>
                        {busy ? <Loading label={t("common.loading")} /> : <>{t("onboarding.finish")} <ArrowRight size={15} /></>}
                      </Btn>
                    </div>
                  </>
                )}

                {error && (
                  <div className="mt-6">
                    <Alert>{error}</Alert>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SettingChips({ s }: { s: OnboardingSettings }) {
  const { t } = useT();
  const items: [string, string][] = [];
  if (s.reading_language) items.push([t("onboarding.reading_language"), LANG_NAME[s.reading_language] ?? s.reading_language]);
  if (s.talk_language) items.push([t("onboarding.talk_language"), LANG_NAME[s.talk_language] ?? s.talk_language]);
  if (s.daily_goal_minutes) items.push([t("onboarding.daily_goal"), t("common.minutes", { n: s.daily_goal_minutes })]);
  if (s.city) items.push([t("onboarding.city"), s.city]);
  if (s.job) items.push([t("onboarding.job"), s.job]);
  if (s.interests?.length) items.push([t("onboarding.interests"), s.interests.join(", ")]);
  if (!items.length) return <p className="mt-2 text-sm text-text-3">—</p>;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {items.map(([k, v]) => (
        <span key={k} className="rounded-full border border-white/[0.1] bg-white/[0.03] px-3 py-1 text-xs">
          <span className="text-text-3">{k} · </span>
          <span className="text-glow-2">{v}</span>
        </span>
      ))}
    </div>
  );
}
