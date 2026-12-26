"use client";

/**
 * The "You" tab body (PRD 6.1): reader profile (PE3), languages + app language (PE6),
 * daily goal, help dial default (PE2), your world for analogies (PE5), age band (PE4),
 * accessibility (PE7), streak opt-in (G3), cliffhanger nudge (G4), privacy + one-tap erase (4.3).
 *
 * Mount: <YouPanel onLanguage={i18n.setLanguage} onProfile={setProfile} />
 * Settings save on change (text fields on blur). Accessibility applies to <html> instantly.
 */
import { Accessibility as A11yIcon, Bell, Globe2, Shield, Sparkles, Trash2, User } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { UI_LANGUAGES, useT } from "@/lib/i18n";
import { youApi, type AgeBand, type HelpLevel, type Profile, type Streak } from "@/lib/api-you";
import { NudgeToggle } from "./NudgeToggle";
import { applyAccessibility, useProfile } from "./hooks";
import { Alert, Btn, Field, Kicker, Loading, Panel, Pills, Switch, cn } from "./kit";

export function YouPanel({
  onLanguage,
  onProfile,
  className,
}: {
  onLanguage?: (code: string) => void;
  onProfile?: (p: Profile) => void;
  className?: string;
}) {
  const { t, loading: translating, language: uiLang } = useT();
  const { profile, error, saving, patch, reload } = useProfile();
  const [draft, setDraft] = useState({ name: "", city: "", job: "", interests: "" });
  const [streak, setStreak] = useState<Streak | null>(null);
  const [confirmErase, setConfirmErase] = useState(false);
  const [erased, setErased] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDraft({ name: profile.name ?? "", city: profile.city ?? "", job: profile.job ?? "", interests: profile.interests.join(", ") });
    applyAccessibility(profile.accessibility);
    onProfile?.(profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);
  useEffect(() => {
    youApi.streak().then(setStreak).catch(() => {});
  }, []);

  if (!profile) {
    return (
      <Panel className={className}>
        {error ? <Alert onRetry={reload}>{error}</Alert> : <Loading label={t("common.loading")} />}
      </Panel>
    );
  }
  const p = profile;
  const a = p.accessibility;
  const langOptions = UI_LANGUAGES.map((l) => ({ value: l.code, label: l.name }));
  const saveText = (key: "name" | "city" | "job" | "interests") => {
    const v = draft[key].trim();
    const cur = key === "interests" ? p.interests.join(", ") : (p[key] ?? "");
    if (v !== cur) void patch({ [key]: v || null } as never);
  };

  return (
    <div className={cn("space-y-4", className)}>
      <Panel
        kicker={t("profile.kicker")}
        title={p.name ? p.name : t("profile.title")}
        actions={<span className="font-mono text-[10px] text-text-3">{saving ? "…" : t("profile.saved")}</span>}
      >
        <Section icon={<User size={14} />} title={t("profile.name")}>
          <Field value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} onBlur={() => saveText("name")} placeholder={t("profile.name_placeholder")} maxLength={60} />
        </Section>

        <Section icon={<Globe2 size={14} />} title={t("profile.languages")}>
          <LangSelect label={t("onboarding.reading_language")} value={p.reading_language} options={langOptions} onChange={(v) => void patch({ reading_language: v })} />
          <LangSelect label={t("onboarding.talk_language")} value={p.talk_language} options={langOptions} onChange={(v) => void patch({ talk_language: v })} />
          <LangSelect
            label={t("profile.app_language")}
            value={p.ui_language}
            options={langOptions}
            onChange={(v) => {
              void patch({ ui_language: v });
              onLanguage?.(v);
            }}
          />
          {translating && (
            <p className="mt-2 text-xs text-text-3">{t("profile.translating_ui", { language: UI_LANGUAGES.find((l) => l.code === uiLang)?.name ?? uiLang })}</p>
          )}
        </Section>

        <Section title={t("profile.goal")}>
          <div className="flex items-center gap-4">
            <input
              type="range"
              min={5}
              max={60}
              step={5}
              value={p.daily_goal_minutes}
              onChange={(e) => void patch({ daily_goal_minutes: Number(e.target.value) })}
              aria-label={t("profile.goal")}
              className="flex-1"
            />
            <span className="w-32 text-right font-mono text-xs tabular-nums text-text-2">{t("profile.goal_value", { n: p.daily_goal_minutes })}</span>
          </div>
        </Section>

        <Section title={t("help_dial.label")} hint={t("help_dial.default_for_new_books")}>
          <Pills<HelpLevel>
            label={t("help_dial.label")}
            value={p.help_dial}
            onChange={(v) => void patch({ help_dial: v })}
            options={[
              { value: "explorer", label: t("help_dial.explorer"), hint: t("help_dial.explorer_hint") },
              { value: "companion", label: t("help_dial.companion"), hint: t("help_dial.companion_hint") },
              { value: "guide", label: t("help_dial.guide"), hint: t("help_dial.guide_hint") },
            ]}
          />
          <p className="mt-2 text-xs text-text-3">{t(`help_dial.${p.help_dial}_hint`)}</p>
        </Section>

        <Section icon={<Sparkles size={14} />} title={t("profile.about_you")} hint={t("profile.about_hint")}>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label={t("onboarding.city")} value={draft.city} onChange={(v) => setDraft({ ...draft, city: v })} onBlur={() => saveText("city")} placeholder={t("profile.city_placeholder")} maxLength={60} />
            <Field label={t("onboarding.job")} value={draft.job} onChange={(v) => setDraft({ ...draft, job: v })} onBlur={() => saveText("job")} placeholder={t("profile.job_placeholder")} maxLength={60} />
          </div>
          <div className="mt-2">
            <Field label={t("onboarding.interests")} value={draft.interests} onChange={(v) => setDraft({ ...draft, interests: v })} onBlur={() => saveText("interests")} placeholder={t("profile.interests_placeholder")} maxLength={300} />
          </div>
        </Section>
      </Panel>

      <Panel kicker={t("accessibility.title")}>
        <div className="flex items-center gap-2 text-text-3">
          <A11yIcon size={14} />
          <Kicker>{t("accessibility.title")}</Kicker>
        </div>
        <div className="mt-2 divide-y divide-white/[0.05]">
          <Switch checked={a.large_text} onChange={(v) => void patch({ accessibility: { large_text: v } })} label={t("accessibility.large_text")} />
          <Slider label={t("accessibility.text_size")} value={a.text_scale} min={0.85} max={2} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => void patch({ accessibility: { text_scale: v } })} />
          <Slider label={t("accessibility.line_spacing")} value={a.line_spacing} min={1} max={2} step={0.1} fmt={(v) => `${v.toFixed(1)}×`} onChange={(v) => void patch({ accessibility: { line_spacing: v } })} />
          <Switch checked={a.high_contrast} onChange={(v) => void patch({ accessibility: { high_contrast: v } })} label={t("accessibility.high_contrast")} />
          <Switch checked={a.reduce_motion} onChange={(v) => void patch({ accessibility: { reduce_motion: v } })} label={t("accessibility.reduce_motion")} />
          <Switch checked={a.dyslexia_font} onChange={(v) => void patch({ accessibility: { dyslexia_font: v } })} label={t("accessibility.dyslexia_font")} />
          <Switch checked={a.voice_navigation} onChange={(v) => void patch({ accessibility: { voice_navigation: v } })} label={t("accessibility.voice_navigation")} hint={t("accessibility.voice_navigation_hint")} />
          <Switch checked={a.screen_reader_hints} onChange={(v) => void patch({ accessibility: { screen_reader_hints: v } })} label={t("accessibility.screen_reader_hints")} />
          <Switch checked={a.captions} onChange={(v) => void patch({ accessibility: { captions: v } })} label={t("accessibility.captions")} />
          <Switch checked={a.audio_first} onChange={(v) => void patch({ accessibility: { audio_first: v } })} label={t("accessibility.audio_first")} />
        </div>
      </Panel>

      <Panel>
        <div className="flex items-center gap-2 text-text-3">
          <Bell size={14} />
          <Kicker>{t("streak.title")} · {t("nudge.title")}</Kicker>
        </div>
        <div className="mt-2 divide-y divide-white/[0.05]">
          <Switch
            checked={Boolean(streak?.opt_in)}
            onChange={(v) => youApi.setStreak(v).then(setStreak).catch(() => {})}
            label={t("streak.opt_in")}
            hint={t("streak.opt_in_hint")}
          />
          <div className="pt-1">
            <NudgeToggle minor={p.policy.minor} blockedByGuardian={p.policy.needs_guardian} />
          </div>
        </div>
      </Panel>

      <Panel>
        <div className="flex items-center gap-2 text-text-3">
          <Shield size={14} />
          <Kicker>{t("profile.age_band")} · {t("profile.privacy")}</Kicker>
        </div>
        <div className="mt-3">
          <Pills<AgeBand>
            label={t("profile.age_band")}
            value={p.age_band}
            onChange={(v) => void patch({ age_band: v })}
            options={[
              { value: "under13", label: t("onboarding.age_under13") },
              { value: "13to17", label: t("onboarding.age_13to17") },
              { value: "18plus", label: t("onboarding.age_18plus") },
            ]}
          />
          {p.age_band === "under13" && (
            <label className="mt-3 flex items-center gap-3 text-sm text-text-2">
              <input type="checkbox" checked={p.guardian_consent} onChange={(e) => void patch({ guardian_consent: e.target.checked })} className="h-4 w-4 accent-[var(--glow)]" />
              {t("onboarding.guardian")}
            </label>
          )}
          <p className="mt-3 text-sm leading-relaxed text-text-2">{p.policy.explain}</p>
          <ul className="mt-3 grid grid-cols-2 gap-1.5 font-mono text-[10.5px] text-text-3">
            <PolicyLine ok={p.policy.behavioural_tracking} label="reading-time log" />
            <PolicyLine ok={p.policy.nudges_on} label="nudges" />
            <PolicyLine ok={p.policy.sharing_allowed} label="sharing with friends" />
            <PolicyLine ok label="declared choices" />
          </ul>
        </div>
        <div className="mt-5 border-t border-white/[0.06] pt-4">
          {erased ? (
            <p className="text-sm text-text-2">{t("profile.erased")}</p>
          ) : confirmErase ? (
            <div className="space-y-3">
              <p className="text-sm text-text-2">{t("profile.erase_confirm")}</p>
              <div className="flex gap-2">
                <Btn
                  variant="danger"
                  onClick={() =>
                    youApi.erase().then(() => {
                      setErased(true);
                      setConfirmErase(false);
                      reload();
                    })
                  }
                >
                  <Trash2 size={14} /> {t("profile.erase")}
                </Btn>
                <Btn variant="quiet" onClick={() => setConfirmErase(false)}>
                  {t("common.cancel")}
                </Btn>
              </div>
            </div>
          ) : (
            <Btn variant="quiet" className="!px-0 text-text-3" onClick={() => setConfirmErase(true)}>
              <Trash2 size={14} /> {t("profile.erase")}
            </Btn>
          )}
        </div>
      </Panel>
      {error && <Alert onRetry={reload}>{error}</Alert>}
    </div>
  );
}

function Section({ title, hint, icon, children }: { title: string; hint?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="border-t border-white/[0.05] py-4 first:border-t-0 first:pt-0">
      <div className="mb-2.5 flex items-center gap-2 text-text-3">
        {icon}
        <Kicker>{title}</Kicker>
      </div>
      {hint && <p className="-mt-1 mb-2.5 text-xs text-text-3">{hint}</p>}
      {children}
    </div>
  );
}

function LangSelect({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 py-1.5">
      <span className="text-sm text-text-2">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-white/[0.1] bg-[#0d0d10] px-3 py-1.5 text-sm text-text outline-none focus:border-glow/50"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Slider({ label, value, min, max, step, fmt, onChange }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label className="flex items-center gap-4 py-2.5">
      <span className="w-36 shrink-0 text-sm text-text">{label}</span>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => setV(Number(e.target.value))} onPointerUp={() => onChange(v)} onKeyUp={() => onChange(v)} className="flex-1" aria-label={label} />
      <span className="w-12 text-right font-mono text-xs tabular-nums text-text-2">{fmt(v)}</span>
    </label>
  );
}

function PolicyLine({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={cn("h-1.5 w-1.5 rounded-full", ok ? "bg-places" : "bg-white/15")} />
      <span className={ok ? "text-text-2" : "line-through decoration-white/20"}>{label}</span>
    </li>
  );
}
