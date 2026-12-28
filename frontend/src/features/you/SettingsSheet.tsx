import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { syncMomentPrefs } from "@/moments/store";
import { Link } from "react-router";
import { errorText } from "@/lib/api";
import { youApi, type Accessibility, type AgeBand, type HelpLevel } from "@/lib/api-you";
import { local } from "@/lib/local";
import { useT } from "@/i18n";
import { firebaseOn, signInGoogle, signOutNow, watchAccount, type Account } from "@/social/auth";
import { SpoilerSettings } from "@/social/Spoilers";
import { Skeleton, StillThinking } from "@/ui/Slow";
import { ReadingData } from "@/foryou/ReadingData";
import { Button, Choice, ErrorLine, Field, Ink, Kicker, useLoad } from "../kit";
import { LANG_OPTIONS, Select, Switch, useProfile } from "./common";
import { NudgeToggle } from "./NudgeToggle";

const YourVoice = lazy(() => import("../reading/YourVoice"));

const HELP: { id: HelpLevel; label: string; hint: string }[] = [
  { id: "explorer", label: "Explorer", hint: "I stay out of the way unless you ask." },
  { id: "companion", label: "Companion", hint: "A light hand when a passage gets thick." },
  { id: "guide", label: "Guide", hint: "I walk beside you and point things out." },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-b border-line pb-5">
      <Kicker>{title}</Kicker>
      {children}
    </section>
  );
}

function Draft({ label, value, placeholder, onSave }: { label: string; value: string; placeholder: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <div onBlur={() => v.trim() !== value && onSave(v.trim())}>
      <span className="mb-1 block text-xs text-ivory-3">{label}</span>
      <Field value={v} onChange={setV} placeholder={placeholder} onSubmit={() => (document.activeElement as HTMLElement | null)?.blur()} />
    </div>
  );
}

/** A slider that saves when the reader lets go. */
function Range({ label, value, min, max, step, format, onSave }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onSave: (v: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const save = () => v !== value && onSave(v);
  return (
    <label className="flex items-center gap-3 text-sm text-ivory">
      <span className="w-28 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => setV(Number(e.target.value))} onPointerUp={save} onKeyUp={save} className="flex-1" />
      <span className="readout w-12 text-right">{format(v)}</span>
    </label>
  );
}

/** PE6: which of the interface languages the server offers. */
function UiLanguage({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const state = useLoad(() => youApi.uiLanguages(), []);
  return (
    <Select label="App language" value={value} onChange={onChange} options={state.data?.map((l) => ({ id: l.code, label: l.name })) ?? LANG_OPTIONS} />
  );
}

function HelpDial({ bookId }: { bookId: string }) {
  const state = useLoad(() => youApi.helpDial(bookId), [bookId]);
  const [error, setError] = useState("");
  async function set(level: HelpLevel | null) {
    setError("");
    try {
      state.setData(await youApi.setBookHelpDial(bookId, level));
    } catch (e) {
      setError(errorText(e));
    }
  }
  if (state.error) return <ErrorLine onRetry={state.reload}>{state.error}</ErrorLine>;
  if (!state.data) return <Ink />;
  return (
    <>
      <Choice id="help-book" value={state.data.level} onChange={(v) => void set(v)} options={HELP} />
      {HELP.map((h) => (
        <p key={h.id} className={h.id === state.data?.level ? "text-xs text-ivory-2" : "text-xs text-ivory-3"}>{h.label}: {h.hint}</p>
      ))}
      {state.data.level !== state.data.default && <button onClick={() => void set(null)} className="text-xs text-ivory-3 underline">Use my usual setting</button>}
      {error && <ErrorLine>{error}</ErrorLine>}
    </>
  );
}

type MomentPrefs = { glimpses: boolean; questions: boolean; frequency: "rarely" | "sometimes" | "often"; firstTipAnswered?: boolean; never?: string[] };
type ReadingPrefs = { size: number; spacing: "snug" | "normal" | "airy"; font: "serif" | "sans" | "easier"; exam?: boolean };
const MOMENTS: MomentPrefs = { glimpses: true, questions: true, frequency: "often" };
const READING: ReadingPrefs = { size: 1, spacing: "normal", font: "serif" };

/** A device preference, kept in step with whoever else writes it. */
function usePref<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => local.get(key, fallback));
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<{ key: string }>).detail?.key === key) setValue((v) => local.get(key, v));
    };
    addEventListener("bb:prefs", on);
    return () => removeEventListener("bb:prefs", on);
  }, [key]);
  const set = (v: T) => {
    setValue(v);
    local.set(key, v);
    dispatchEvent(new CustomEvent("bb:prefs", { detail: { key, value: v } }));
  };
  return [value, set];
}

function ReadingSettings() {
  const t = useT();
  const [theme, setTheme] = usePref<"dark" | "light" | "sepia">("mode", (document.documentElement.dataset.mode as "dark") ?? "dark");
  const [reading, setReading] = usePref<ReadingPrefs>("reading-prefs", READING);
  const [speed, setSpeed] = usePref("narration-speed", 1);
  const [turn, setTurn] = usePref("auto-turn", false);
  return (
    <Section title={t("settings.reading", "Reading")}>
      <p className="text-sm text-ivory">{t("settings.theme", "Theme")}</p>
      <Choice id="theme" value={theme} onChange={(v) => { document.documentElement.dataset.mode = v; setTheme(v); }} options={[{ id: "dark", label: t("settings.night", "Night") }, { id: "light", label: t("settings.paper", "Cream page") }, { id: "sepia", label: t("settings.sepia", "Sepia") }]} />
      <p className="text-sm text-ivory">{t("settings.font", "Font")}</p>
      {/* "Easier letters" lives under Accessibility; listed here only while the reader's page is already set to it */}
      <Choice id="font" value={reading.font} onChange={(font) => setReading({ ...READING, ...reading, font })} options={[{ id: "serif", label: t("settings.serif", "Serif") }, { id: "sans", label: t("settings.sans", "Sans") }, ...(reading.font === "easier" ? [{ id: "easier" as const, label: t("settings.easier", "Easier letters") }] : [])]} />
      <Range label={t("settings.speed", "Narration speed")} value={speed} min={0.8} max={1.5} step={0.1} format={(v) => `${v.toFixed(1)}x`} onSave={setSpeed} />
      <Switch checked={turn} onChange={setTurn} label={t("settings.autoTurn", "Auto-turn the page")} hint={t("settings.autoTurnHint", "Turns when read-aloud reaches the end of a page.")} />
    </Section>
  );
}

function MomentSettings({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [m, setM] = usePref<MomentPrefs>("moments-prefs", MOMENTS);
  useEffect(() => void syncMomentPrefs(), []);
  return (
    <Section title={t("settings.whileRead", "While you read")}>
      <Switch checked={m.glimpses} onChange={(glimpses) => setM({ ...m, glimpses })} label={t("settings.glimpses", "Glimpses")} hint={t("settings.glimpsesHint", "Small notes about the world of the page.")} />
      <Switch checked={m.questions} onChange={(questions) => setM({ ...m, questions })} label={t("settings.questions", "Questions")} hint={t("settings.questionsHint", "A question now and then, to help it stick.")} />
      <p className="text-sm text-ivory">{t("settings.howOften", "How often")}</p>
      <Choice id="frequency" value={m.frequency} onChange={(frequency) => setM({ ...m, frequency })} options={[{ id: "rarely", label: t("settings.rarely", "Rarely") }, { id: "sometimes", label: t("settings.sometimes", "Sometimes") }, { id: "often", label: t("settings.often", "Often") }]} />
      <Link to="/room-guide" onClick={onClose} className="block text-sm text-maroon-3 underline">{t("settings.roomGuide", "What can this room do?")}</Link>
    </Section>
  );
}

function Reminder() {
  const [r, setR] = usePref("reminder", { on: false, time: "21:00" });
  return (
    <>
      <Switch checked={r.on} onChange={(on) => setR({ ...r, on })} label="Reading reminder" hint="A nudge at the time below, while the app is open." />
      <label className="flex items-center justify-between text-sm text-ivory">
        Remind me at
        <input type="time" value={r.time} onChange={(e) => e.target.value && setR({ ...r, time: e.target.value })} className="rounded-lg border border-line-2 bg-room-2 px-3 py-1.5 text-ivory" />
      </label>
    </>
  );
}

function AccountSettings() {
  const [acct, setAcct] = useState<Account>(null);
  const [error, setError] = useState("");
  useEffect(() => (firebaseOn ? watchAccount(setAcct) : undefined), []);
  if (!firebaseOn) return null;
  if (!acct)
    return (
      <Section title="Account">
        <p className="text-sm text-ivory">Not signed in</p>
        <Button onClick={() => void signInGoogle().then((r) => setError(r.error ?? ""))}>Sign in</Button>
        {error && <ErrorLine>{error}</ErrorLine>}
      </Section>
    );
  return (
    <Section title="Account">
      <p className="truncate text-sm text-ivory">Signed in as {acct.email ?? acct.name ?? "you"}</p>
      <Button onClick={() => void signOutNow()}>Sign out</Button>
    </Section>
  );
}

/** Every setting in one sheet. `children` fills the narrator voice slot. */
export function SettingsSheet({ bookId, onClose, children }: { bookId?: string; onClose: () => void; children?: ReactNode }) {
  const t = useT();
  const { profile: p, error, saving, patch, reload } = useProfile();
  const streak = useLoad(() => youApi.streak(), []);
  const [music, setMusic] = useState(() => local.get("atmosphere", true));
  const [magic, setMagic] = useState(() => local.get("magicWord", false));
  const [timing, setTiming] = useState(() => local.get<"approx" | "exact">("wordTiming", "approx"));
  const [confirm, setConfirm] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [failed, setFailed] = useState("");
  // deep link from the "Adapted" chip: open straight at "Your data"
  const [showData, setShowData] = useState(() => (local.get<string | null>("settingsSection", null) === "data" ? 1 : 0));
  useEffect(() => {
    local.set("settingsSection", null);
    const on = (e: Event) => {
      if ((e as CustomEvent<{ section?: string }>).detail?.section !== "data") return;
      setShowData((n) => n + 1);
      local.set("settingsSection", null);
    };
    addEventListener("bb:open-settings", on);
    return () => removeEventListener("bb:open-settings", on);
  }, []);

  useEffect(() => {
    if (!p) return;
    local.set("lang:reading", p.reading_language);
    local.set("lang:talk", p.talk_language);
  }, [p]);

  /** local prefs; open screens can listen for "bb:prefs" */
  const pref = (key: string, value: unknown) => {
    local.set(key, value);
    window.dispatchEvent(new CustomEvent("bb:prefs", { detail: { key, value } }));
  };
  async function erase() {
    setErasing(true);
    setFailed("");
    try {
      await youApi.erase();
      Object.keys(localStorage).filter((k) => k.startsWith("bb:")).forEach((k) => localStorage.removeItem(k));
      window.location.assign("/");
    } catch (e) {
      setFailed(errorText(e));
      setErasing(false);
    }
  }

  if (!p)
    return error ? (
      <ErrorLine onRetry={reload}>{error}</ErrorLine>
    ) : (
      <div className="space-y-3">
        <Skeleton lines={6} />
        <StillThinking pending />
      </div>
    );
  const a = p.accessibility;
  const acc = (x: Partial<Accessibility>) => void patch({ accessibility: x });
  const toggle = (k: keyof Accessibility, label: string, hint?: string) => <Switch checked={Boolean(a[k])} onChange={(v) => acc({ [k]: v })} label={label} hint={hint} />;

  return (
    <div className="space-y-5">
      <ReadingSettings />
      <MomentSettings onClose={onClose} />
      <Section title="Spoiler shield">
        <SpoilerSettings />
      </Section>
      <Section title="Languages">
        <Select label="Reading in" value={p.reading_language} onChange={(v) => { pref("lang:reading", v); void patch({ reading_language: v }); }} options={LANG_OPTIONS} />
        <Select label="Talking in" value={p.talk_language} onChange={(v) => { pref("lang:talk", v); void patch({ talk_language: v }); }} options={LANG_OPTIONS} />
        <UiLanguage value={p.ui_language} onChange={(v) => { pref("lang:ui", v); void patch({ ui_language: v }); }} />
      </Section>
      <Section title={bookId ? "Help with this book" : "Help with new books"}>
        {bookId ? (
          <HelpDial bookId={bookId} />
        ) : (
          <>
            <Choice id="help-all" value={p.help_dial} onChange={(v) => void patch({ help_dial: v })} options={HELP} />
            {HELP.map((h) => (
              <p key={h.id} className={h.id === p.help_dial ? "text-xs text-ivory-2" : "text-xs text-ivory-3"}>{h.label}: {h.hint}</p>
            ))}
          </>
        )}
      </Section>
      {children && <Section title="Narrator voice">{children}</Section>}
      <Section title={t("settings.yourVoice", "Your voice")}>
        <Suspense fallback={null}>
          <YourVoice />
        </Suspense>
      </Section>
      <Section title="Sound and voice">
        <Switch checked={music} onChange={(v) => { setMusic(v); pref("atmosphere", v); }} label="Music and atmosphere" />
        <Switch checked={magic} onChange={(v) => { setMagic(v); pref("magicWord", v); }} label="Magic word" hint={'Say "Saathi", then what you want, without pressing the mic. Listens only while this tab is in front.'} />
        <p className="pt-1 text-sm text-ivory">Word-by-word highlighting</p>
        <p className="text-xs text-ivory-3">How closely the lit word follows the voice: Approximate guesses the timing, Exact measures it from the audio.</p>
        <Choice id="timing" value={timing} onChange={(v) => { setTiming(v); pref("wordTiming", v); }} options={[{ id: "approx", label: "Approximate" }, { id: "exact", label: "Exact" }]} />
      </Section>
      <Section title="Habit">
        <Range label="Daily goal" value={p.daily_goal_minutes} min={5} max={60} step={5} format={(v) => `${v} min`} onSave={(v) => void patch({ daily_goal_minutes: v })} />
        <Switch checked={Boolean(streak.data?.opt_in)} disabled={!streak.data} onChange={(v) => youApi.setStreak(v).then(streak.setData).catch((e) => setFailed(errorText(e)))} label={t("streak.keep", "Keep a streak")} hint="Reading earns skip days: a day off that doesn't break the streak." />
        <Reminder />
        <NudgeToggle />
      </Section>
      <Section title="About you, for examples that fit">
        <Draft label="Name" value={p.name ?? ""} placeholder="Your name" onSave={(v) => void patch({ name: v || null })} />
        <Draft label="City" value={p.city ?? ""} placeholder="Your city" onSave={(v) => void patch({ city: v || null })} />
        <Draft label="Work" value={p.job ?? ""} placeholder="What you do" onSave={(v) => void patch({ job: v || null })} />
        <Draft label="Interests" value={p.interests.join(", ")} placeholder="Things you enjoy, with commas" onSave={(v) => void patch({ interests: v })} />
      </Section>
      <Section title="Accessibility">
        {/* one control for size: the old "Large text" switch is folded into the slider */}
        <Range label="Text size" value={a.large_text ? Math.max(a.text_scale, 1.25) : a.text_scale} min={0.85} max={2} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onSave={(v) => acc({ text_scale: v, large_text: false })} />
        <Range label="Line spacing" value={a.line_spacing} min={1} max={2} step={0.1} format={(v) => `${v.toFixed(1)}x`} onSave={(v) => acc({ line_spacing: v })} />
        {toggle("high_contrast", "High contrast", "Brighter text and stronger edges.")}
        {toggle("reduce_motion", "Less motion")}
        {toggle("dyslexia_font", "Easier letters", "Wider, clearer shapes across the whole app.")}
        {toggle("voice_navigation", "Voice navigation", "Move around the app by speaking.")}
        {toggle("screen_reader_hints", "Screen reader labels")}
        {toggle("captions", "Captions", "Shows the words of anything spoken aloud.")}
        {toggle("audio_first", "Listen first", "Pages start as audio; the text stays on screen.")}
      </Section>
      <Section title="Age">
        <Choice<AgeBand> id="age" value={p.age_band ?? ("" as AgeBand)} onChange={(v) => void patch({ age_band: v })} options={[{ id: "under13", label: "Under 13" }, { id: "13to17", label: "13 to 17" }, { id: "18plus", label: "18+" }]} />
        {p.age_band === "under13" && <Switch checked={p.guardian_consent} onChange={(v) => void patch({ guardian_consent: v })} label="A parent or guardian agrees" />}
        <p className="text-xs text-ivory-3">{p.policy.explain}</p>
      </Section>
      <AccountSettings />
      <Section title="Your data">
        <ReadingData show={showData} onLeave={onClose} />
        {!confirm ? (
          <Button onClick={() => setConfirm(true)}>Erase my data</Button>
        ) : (
          <>
            <p className="font-serif text-ivory">Your profile, progress and notes go for good. There is no undo.</p>
            <div className="flex gap-2">
              <Button tone="wax" disabled={erasing} onClick={() => void erase()}>{erasing ? "Erasing…" : "Yes, erase"}</Button>
              <Button onClick={() => setConfirm(false)}>Keep it</Button>
            </div>
          </>
        )}
      </Section>
      {(failed || error) && <ErrorLine>{failed || error}</ErrorLine>}
      <div className="flex items-center justify-between">
        <span className="readout">{saving ? "SAVING…" : "SAVED AS YOU GO"}</span>
        <Button onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}
