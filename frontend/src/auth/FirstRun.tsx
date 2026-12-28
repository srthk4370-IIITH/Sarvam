/** The first minute: handle, language, a book. Each step shows only while it is still missing.
 *  Age is tapped on the create-account screen; it is asked here only for an account that has none. */
import { Loading } from "@/ui/Slow";
import { useEffect, useState } from "react";
import { LANGS } from "@/features/you/common";
import { errorText } from "@/lib/api";
import { social } from "@/lib/api-social";
import { freshMediaToken, youApi, type AgeBand } from "@/lib/api-you";
import { local } from "@/lib/local";
import type { Account } from "@/social/auth";
import { Choice, Kicker } from "@/features/kit";
import { Button, ErrorLine, Ink } from "@/ui/kit";
import { Onboarding } from "@/features/you/Onboarding";
import { FirstPick } from "@/shelf/FirstPick";
import { AGES, inputCls, signUpAge, signUpVoice } from "./SignIn";

export type FirstRunState = { handle: boolean; age: boolean; language: boolean };

/** What is still missing for this account, or null when nothing is. */
export async function loadFirstRun(name?: string | null): Promise<FirstRunState | null> {
  await freshMediaToken();
  let [me, profile] = await Promise.all([social.me(), youApi.profile()]);
  if (!profile.age_band && signUpAge.value) profile = await youApi.patchProfile({ ...signUpAge.value, ...(name ? { name } : {}) });
  signUpAge.value = null;
  if (profile.onboarded) local.set("onboarded", true);
  // a new device: the account's languages, not English by default
  if (profile.reading_language && !local.get<string | null>("lang:reading", null)) local.set("lang:reading", profile.reading_language);
  if (profile.talk_language && !local.get<string | null>("lang:talk", null)) local.set("lang:talk", profile.talk_language);
  const need = { handle: !me.user, age: !profile.age_band, language: !profile.onboarded };
  return need.handle || need.age || need.language ? need : null;
}

export function FirstRun({ account, state, onDone }: { account: NonNullable<Account>; state: FirstRunState; onDone: () => void }) {
  const [need, setNeed] = useState(state);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [young, setYoung] = useState(false);
  const [picking, setPicking] = useState(false);
  const [voice, setVoice] = useState(() => signUpVoice.value);

  /** Set up by voice has saved the languages: on to the first book, as after tapping one. */
  const spoken = () => {
    signUpVoice.value = false;
    dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "bb:ui-lang" } }));
    setNeed((n) => ({ ...n, language: false }));
    setPicking(true);
  };

  async function save(work: () => Promise<unknown>, step: keyof FirstRunState) {
    setBusy(true);
    setError("");
    try {
      await work();
      const next = { ...need, [step]: false };
      if (step === "language") {
        // a new reader: offer three books before the shelf
        setNeed(next);
        setPicking(true);
      } else if (next.handle || next.age || next.language) setNeed(next);
      else onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const age = (band: AgeBand, guardian = false) =>
    save(() => youApi.patchProfile({ age_band: band, guardian_consent: guardian, ...(account.name ? { name: account.name } : {}) }), "age");

  const language = (code: string) =>
    save(async () => {
      const p = await youApi.patchProfile({ ui_language: code, reading_language: code, talk_language: code, onboarded: true });
      local.set("lang:reading", p.reading_language);
      local.set("lang:talk", p.talk_language);
      local.set("ui-lang", p.ui_language);
      local.set("onboarded", true);
      dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "bb:ui-lang" } }));
    }, "language");

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-xl content-center gap-5 p-6">
      <Kicker>Before the first page</Kicker>
      {picking ? (
        <>
          <FirstPick onPicked={(bookId) => location.assign(`/read/${bookId}`)} />
          <button type="button" onClick={onDone} className="justify-self-start text-sm text-ivory-3 underline hover:text-ivory">I'll look around first</button>
        </>
      ) : need.handle ? (
        <Handle account={account} busy={busy} onPick={(h) => void save(() => social.patchMe({ handle: h }), "handle")} />
      ) : need.age ? (
        <>
          <h1 className="font-serif text-3xl text-ivory italic">How old are you?</h1>
          <p className="text-sm text-ivory-3">For younger readers we keep less, and ask before doing anything.</p>
          <Choice id="first-age" value={young ? "under13" : ("" as AgeBand)} onChange={(v) => (v === "under13" ? setYoung(true) : void age(v))} options={AGES} />
          {young && (
            <div className="flex flex-wrap gap-2">
              <Button tone="wax" type="button" disabled={busy} onClick={() => void age("under13", true)}>A parent or guardian says this is fine</Button>
              <Button type="button" disabled={busy} onClick={() => void age("under13")}>Continue without that</Button>
            </div>
          )}
        </>
      ) : voice ? (
        <Onboarding onDone={spoken} onSkip={() => { signUpVoice.value = false; setVoice(false); }} />
      ) : (
        <>
          <h1 className="font-serif text-3xl text-ivory italic">Which language do you like?</h1>
          <div className="grid grid-cols-3 gap-2">
            {LANGS.map((l) => (
              <button key={l.code} type="button" disabled={busy} onClick={() => void language(l.code)} className="rounded-xl border border-line-2 px-3 py-3 text-left hover:border-maroon-3">
                <span className="block text-base text-ivory">{l.name}</span>
                <span className="readout text-[9px]">{l.english}</span>
              </button>
            ))}
          </div>
          <Button type="button" disabled={busy} onClick={() => setVoice(true)} className="justify-self-start">Or set up by voice</Button>
        </>
      )}
      {busy && <Ink label="saving…" />}
      {error && <ErrorLine>{error}</ErrorLine>}
    </main>
  );
}

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, "");

/** Three free handles made from the reader's name, or one they type; checked as they go. */
function Handle({ account, busy, onPick }: { account: NonNullable<Account>; busy: boolean; onPick: (handle: string) => void }) {
  const [ideas, setIdeas] = useState<string[] | null>(null);
  const [typed, setTyped] = useState("");
  const [free, setFree] = useState<boolean | null>(null);
  const valid = /^[a-z0-9_]{3,20}$/.test(typed);

  useEffect(() => {
    let live = true;
    const words = (account.name || account.email?.split("@")[0] || "").split(/[\s._-]+/).map(clean).filter(Boolean);
    const base = (words.join("_") || "reader").slice(0, 14);
    const first = (words[0] || "reader").slice(0, 14);
    const n = () => Math.floor(10 + Math.random() * 90);
    const tries = [...new Set([first, base, `${first}_reads`, `${base}_${n()}`, `${first}${n()}`, `reader_${n()}${n()}`])].filter((h) => h.length >= 3);
    Promise.all(tries.map((h) => social.handleAvailable(h).then((r) => (r.available ? h : null), () => null)))
      .then((all) => live && setIdeas(all.filter((h): h is string => !!h).slice(0, 3)));
    return () => {
      live = false;
    };
  }, [account.name, account.email]);

  useEffect(() => {
    setFree(null);
    if (!valid) return;
    let live = true;
    const t = setTimeout(() => void social.handleAvailable(typed).then((r) => live && setFree(r.available), () => {}), 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [typed, valid]);

  return (
    <>
      <h1 className="font-serif text-3xl text-ivory italic">Pick your handle</h1>
      <p className="text-sm text-ivory-3">Friends and readers find you by it.</p>
      <div className="flex min-h-10 flex-wrap gap-2">
        {ideas === null ? <Loading lines={1} className="w-full" /> : ideas.map((h) => <Button key={h} type="button" disabled={busy} onClick={() => onPick(h)}>@{h}</Button>)}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && free) onPick(typed);
        }}
      >
        <input value={typed} onChange={(e) => setTyped(clean(e.target.value).slice(0, 20))} placeholder="or type your own" aria-label="Handle" className={inputCls} />
        <Button tone="wax" type="submit" disabled={!valid || !free || busy} className="shrink-0 whitespace-nowrap">Take it</Button>
      </form>
      <div className="readout h-4" aria-live="polite">
        {!typed ? "" : !valid ? "3 TO 20 LETTERS, NUMBERS OR _" : free === null ? "CHECKING…" : free ? `@${typed} IS FREE` : `@${typed} IS TAKEN`}
      </div>
    </>
  );
}
