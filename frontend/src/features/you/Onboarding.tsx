import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { playClips, youApi, type AgeBand, type OnboardingParse, type OnboardingPrompts, type OnboardingSettings } from "@/lib/api-you";
import { local } from "@/lib/local";
import { Button, Choice, ErrorLine, Field, Ink, Kicker, cx, spring } from "../kit";
import { LANGS, LANG_OPTIONS, Recorder, Select, langName } from "./common";

const STEPS = ["language", "languages", "goal", "you", "age"] as const;
type Step = (typeof STEPS)[number];
const FALLBACK: Record<string, string> = {
  languages: "Which language do you like to read in, and which to talk in?",
  goal: "How many minutes a day would you like to read?",
  you: "Where do you live, what do you do, and what do you enjoy?",
};
const AGES: { id: AgeBand; label: string }[] = [
  { id: "under13", label: "Under 13" },
  { id: "13to17", label: "13 to 17" },
  { id: "18plus", label: "18 or over" },
];

function chips(s: OnboardingSettings): [string, string][] {
  const out: [string, string][] = [];
  if (s.reading_language) out.push(["reading in", langName(s.reading_language)]);
  if (s.talk_language) out.push(["talking in", langName(s.talk_language)]);
  if (s.daily_goal_minutes) out.push(["a day", `${s.daily_goal_minutes} min`]);
  if (s.city) out.push(["city", s.city]);
  if (s.job) out.push(["work", s.job]);
  if (s.interests?.length) out.push(["into", s.interests.join(", ")]);
  return out;
}
const Chips = ({ s }: { s: OnboardingSettings }) => (
  <div className="flex flex-wrap gap-2">
    {chips(s).map(([k, v]) => (
      <span key={k} className="rounded-full border border-maroon-3/40 bg-maroon/10 px-3 py-1 text-xs text-ivory">
        <span className="text-ivory-3">{k} · </span>
        {v}
      </span>
    ))}
  </div>
);

/** PE1: three spoken questions and a declared age (PE4). Everything can be skipped or tapped. Nothing is saved until the end. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>("language");
  const [lang, setLang] = useState("en-IN");
  const [prompts, setPrompts] = useState<OnboardingPrompts["questions"]>([]);
  const [settings, setSettings] = useState<OnboardingSettings>({});
  const [heard, setHeard] = useState<OnboardingParse | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [age, setAge] = useState<AgeBand | null>(null);
  const [guardian, setGuardian] = useState(false);
  const [voiced, setVoiced] = useState(false);
  const stop = useRef<() => void>(() => {});
  const idx = STEPS.indexOf(step);
  const q = prompts.find((p) => p.id === step);

  const asking = step !== "language";
  useEffect(() => {
    if (!asking) return;
    let live = true;
    youApi.onboardingPrompts(lang, true).then((r) => live && setPrompts(r.questions)).catch(() => {});
    return () => {
      live = false;
    };
  }, [asking, lang]);
  const say = () => {
    stop.current();
    if (q?.audios?.length) stop.current = playClips(q.audios);
  };
  useEffect(() => {
    say();
    return () => stop.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, prompts]);

  function next() {
    setHeard(null);
    setTyped("");
    setError("");
    setStep(STEPS[Math.min(idx + 1, STEPS.length - 1)]);
  }
  async function understand(p: Promise<OnboardingParse>, voice: boolean) {
    setBusy(true);
    setError("");
    stop.current();
    try {
      const r = await p;
      if (r.skip) return next();
      setHeard(r);
      if (voice) setVoiced(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function finish(skipped: boolean) {
    setBusy(true);
    setError("");
    stop.current();
    try {
      const p = await youApi.patchProfile({
        // the language picked first is the default everywhere, unless they chose otherwise
        reading_language: lang,
        talk_language: lang,
        ...(skipped ? {} : settings),
        ui_language: lang,
        ...(age ? { age_band: age, guardian_consent: age === "under13" && guardian } : {}),
        onboarded: true,
        onboarded_by: skipped ? "skipped" : voiced ? "voice" : "typed",
      });
      local.set("lang:reading", p.reading_language);
      local.set("lang:talk", p.talk_language);
      local.set("onboarded", true);
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-1" aria-label={`Step ${idx + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => (
            <span key={s} className={cx("h-[3px] w-7 rounded-full", i <= idx ? "bg-maroon-3" : "bg-white/10")} />
          ))}
        </div>
        <button onClick={() => void finish(true)} className="text-xs text-ivory-3 hover:text-ivory">Skip all of this</button>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, y: 16, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10 }} transition={spring} className="space-y-5">
          <Kicker decode>Before the first page</Kicker>
          {step === "language" && (
            <>
              <h2 className="font-serif text-4xl leading-tight text-ivory italic">Which language should I ask you in?</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {LANGS.map((l) => (
                  <button key={l.code} aria-pressed={lang === l.code} onClick={() => { setLang(l.code); setPrompts([]); }} className={cx("rounded-xl border px-3 py-3 text-left", lang === l.code ? "border-maroon-3/60 bg-maroon/15" : "border-line-2 hover:border-ivory-3/40")}>
                    <span className="block text-base text-ivory">{l.name}</span>
                    <span className="readout text-[9px]">{l.english}</span>
                  </button>
                ))}
              </div>
              <Button tone="wax" onClick={next}>Next <ArrowRight size={14} /></Button>
            </>
          )}
          {(step === "languages" || step === "goal" || step === "you") && (
            <>
              <h2 className="font-serif text-3xl leading-snug text-ivory italic">{q?.text ?? FALLBACK[step]}</h2>
              {!!q?.audios?.length && (
                <button onClick={say} className="readout inline-flex items-center gap-1 hover:text-ivory"><Volume2 size={11} /> HEAR IT AGAIN</button>
              )}
              {!heard ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-4">
                    <Recorder label="Answer by voice" busy={busy} onError={setError} onBlob={(b) => void understand(youApi.onboardingVoice(b, step), true)} />
                    {busy ? <Ink label="listening…" /> : <span className="text-sm text-ivory-2">Tap, speak, tap again. Or choose below.</span>}
                  </div>
                  {step === "languages" && (
                    <div>
                      <Select label="I read in" value={settings.reading_language ?? lang} onChange={(v) => setSettings((s) => ({ ...s, reading_language: v }))} options={LANG_OPTIONS} />
                      <Select label="I talk in" value={settings.talk_language ?? lang} onChange={(v) => setSettings((s) => ({ ...s, talk_language: v }))} options={LANG_OPTIONS} />
                    </div>
                  )}
                  {step === "goal" && (
                    <Choice id="ob-goal" value={String(settings.daily_goal_minutes ?? "")} onChange={(v) => setSettings((s) => ({ ...s, daily_goal_minutes: Number(v) }))} options={["5", "10", "20", "30", "45"].map((m) => ({ id: m, label: `${m} min` }))} />
                  )}
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) void understand(youApi.onboardingParse(typed.trim(), step), false); }}>
                    <div className="flex-1"><Field value={typed} onChange={setTyped} placeholder="or type your answer" /></div>
                    {typed.trim() && <Button type="submit" disabled={busy}>Send</Button>}
                  </form>
                  <Button tone="wax" onClick={next}>Next <ArrowRight size={14} /></Button>
                </div>
              ) : (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3 rounded-xl border border-line-2 p-4">
                  <Kicker>I heard</Kicker>
                  <p className="font-serif text-lg text-ivory-2 italic">“{heard.transcript}”</p>
                  <Kicker>Here is what I understood</Kicker>
                  <Chips s={heard.settings} />
                  {heard.confirmation && <p className="text-sm text-ivory-2">{heard.confirmation}</p>}
                  <div className="flex gap-2">
                    <Button tone="wax" onClick={() => { setSettings((s) => ({ ...s, ...heard.settings })); if (heard.settings.age_band) setAge(heard.settings.age_band); next(); }}>That's right</Button>
                    <Button onClick={() => setHeard(null)}>Say it again</Button>
                  </div>
                </motion.div>
              )}
            </>
          )}
          {step === "age" && (
            <>
              <h2 className="font-serif text-3xl leading-snug text-ivory italic">How old are you?</h2>
              <p className="text-sm text-ivory-3">For younger readers we keep less, and ask before doing anything.</p>
              <Choice id="ob-age" value={age ?? ("" as AgeBand)} onChange={setAge} options={AGES} />
              {age === "under13" && (
                <label className="flex items-center gap-3 text-sm text-ivory-2">
                  <input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} className="h-4 w-4 accent-[var(--maroon-2)]" />
                  A parent or guardian says this is fine
                </label>
              )}
              <Chips s={settings} />
              <Button tone="wax" disabled={busy} onClick={() => void finish(false)}>{busy ? <Ink label="saving…" /> : <>Open the shelf <ArrowRight size={14} /></>}</Button>
            </>
          )}
          {error && <ErrorLine>{error}</ErrorLine>}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
