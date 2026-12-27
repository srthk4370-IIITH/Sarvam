import { motion } from "motion/react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { youApi, type OnboardingParse, type OnboardingSettings } from "@/lib/api-you";
import { local } from "@/lib/local";
import { Button, ErrorLine, Field, Ink, Kicker, spring } from "../kit";
import { Recorder, langName } from "./common";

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

/** PE1: "Set it up by voice", the optional way after sign-in. Say or type how you like to read; nothing is saved
 * until you say it's right. The name comes from the account and the age is asked at sign-up. */
export function Onboarding({ onDone, onSkip = onDone }: { onDone: () => void; onSkip?: () => void }) {
  const [heard, setHeard] = useState<(OnboardingParse & { typed: boolean }) | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function understand(p: Promise<OnboardingParse>, wasTyped: boolean) {
    setBusy(true);
    setError("");
    try {
      setHeard({ ...(await p), typed: wasTyped });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!heard) return;
    setBusy(true);
    setError("");
    try {
      const { age_band: _age, name: _name, ...settings } = heard.settings;
      const p = await youApi.patchProfile({ ...settings, onboarded: true, onboarded_by: heard.typed ? "typed" : "voice" });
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
    <div className="mx-auto w-full max-w-xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Kicker decode>Set it up by voice</Kicker>
        <button type="button" onClick={onSkip} className="text-xs text-ivory-3 hover:text-ivory">Not now</button>
      </div>
      <h2 className="font-serif text-3xl leading-snug text-ivory italic">How do you like to read?</h2>
      <p className="text-sm text-ivory-3">Languages, minutes a day, what you enjoy. Say as much or as little as you like.</p>
      {!heard ? (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <Recorder label="Answer by voice" busy={busy} onError={setError} onBlob={(b) => void understand(youApi.onboardingVoice(b), false)} />
            {busy ? <Ink label="listening…" /> : <span className="text-sm text-ivory-2">Tap, speak, tap again.</span>}
          </div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) void understand(youApi.onboardingParse(typed.trim()), true); }}>
            <div className="flex-1"><Field value={typed} onChange={setTyped} placeholder="or type it" /></div>
            {typed.trim() && <Button type="submit" disabled={busy}>Send</Button>}
          </form>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="space-y-3 rounded-xl border border-line-2 p-4">
          <Kicker>{heard.typed ? "You wrote" : "I heard"}</Kicker>
          <p className="font-serif text-lg text-ivory-2 italic">“{heard.transcript}”</p>
          <Kicker>Here is what I understood</Kicker>
          <Chips s={heard.settings} />
          <div className="flex gap-2">
            <Button tone="wax" disabled={busy} onClick={() => void save()}>That's right</Button>
            <Button onClick={() => setHeard(null)}>Try again</Button>
          </div>
        </motion.div>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}
