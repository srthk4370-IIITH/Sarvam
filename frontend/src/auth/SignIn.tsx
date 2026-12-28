import { useState } from "react";
import { Choice } from "@/features/kit";
import type { AgeBand } from "@/lib/api-you";
import { resetPassword, signInEmail, signInGoogle, signUpEmail, startDemo, firebaseOn, type AuthResult } from "@/social/auth";
import { Button, ErrorLine, Ink, cx } from "@/ui/kit";
import { LitCover } from "@/ui/LitCover";

export const inputCls = "w-full rounded-xl border border-line-2 bg-transparent px-4 py-2.5 text-base text-ivory outline-none focus:border-maroon-3";

export const AGES: { id: AgeBand; label: string }[] = [
  { id: "under13", label: "Under 13" },
  { id: "13to17", label: "13 to 17" },
  { id: "18plus", label: "18 or over" },
];

/** The age tapped while creating an account, saved to the profile once it exists. Lost on reload: first run then asks. */
export const signUpAge: { value: { age_band: AgeBand; guardian_consent: boolean } | null } = { value: null };

/** "Set up by voice", picked while creating an account: first run opens with talking instead of tapping. */
export const signUpVoice = { value: false };

const PROMISES = ["Hear any page read aloud, in your language.", "Ask anything. Nothing ahead of your page is given away.", "Remember what you read, long after the last page."];

/** The first screen: a living cover, three promises, and the two ways in. */
export function SignIn() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [age, setAge] = useState<AgeBand | "">("");
  const [guardian, setGuardian] = useState(false);
  const [byVoice, setByVoice] = useState(false);

  /** Call just before signing in: only the create-account screen carries an age. */
  const carryAge = () => {
    signUpAge.value = mode === "up" && age ? { age_band: age, guardian_consent: age === "under13" && guardian } : null;
    signUpVoice.value = mode === "up" && byVoice;
  };

  async function run(p: Promise<AuthResult>, done = "") {
    setBusy(true);
    setError("");
    setNote("");
    const r = await p;
    setBusy(false);
    if (r.error) setError(r.error);
    else setNote(done);
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-4xl items-center gap-10 p-6 md:grid-cols-2">
      <div className="space-y-6">
        <LitCover title="Pride and Prejudice" author="Jane Austen" className="mx-auto h-56 w-40 md:h-72 md:w-48" />
        <ul className="space-y-2 font-serif text-lg text-ivory-2">
          {PROMISES.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
      <div className="space-y-4">
        <h1 className="font-serif text-4xl text-ivory italic">The Reading Room</h1>
        {!firebaseOn && <ErrorLine>Sign-in isn't set up on this server yet.</ErrorLine>}
        {mode === "up" && (
          <div className="space-y-2">
            <p className="text-sm text-ivory-3">How old are you? For younger readers we keep less.</p>
            <Choice<AgeBand> id="signup-age" value={age as AgeBand} onChange={setAge} options={AGES} />
            {age === "under13" && (
              <label className="flex items-center gap-2 text-sm text-ivory-2">
                <input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} />
                A parent or guardian says this is fine
              </label>
            )}
            <label className="flex items-center gap-2 text-sm text-ivory-2">
              <input type="checkbox" checked={byVoice} onChange={(e) => setByVoice(e.target.checked)} />
              Set up by voice: say how you like to read instead of tapping
            </label>
          </div>
        )}
        <Button tone="wax" type="button" disabled={busy || !firebaseOn} onClick={() => { carryAge(); void run(signInGoogle()); }} className="w-full">
          Continue with Google
        </Button>
        <div className="kicker text-center">or with email</div>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            carryAge();
            void run(mode === "in" ? signInEmail(email.trim(), password) : signUpEmail(email.trim(), password));
          }}
        >
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" className={inputCls} />
          <input type="password" required minLength={6} autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" aria-label="Password" className={inputCls} />
          <Button type="submit" disabled={busy || !firebaseOn} className="w-full">
            {busy ? <Ink label="one moment…" /> : mode === "in" ? "Sign in" : "Create account"}
          </Button>
        </form>
        {error && <ErrorLine>{error}</ErrorLine>}
        {note && <p role="status" className="text-sm text-ivory-2">{note}</p>}
        <div className="border-t border-line pt-4">
          <Button type="button" tone="ghost" disabled={busy} onClick={() => void run(startDemo())} className="w-full">
            Try it without an account
          </Button>
          <p className="mt-2 text-center text-xs text-ivory-3">Opens Pride and Prejudice. Read, listen and ask; sign in to keep your place.</p>
        </div>
        <div className={cx("flex justify-between text-sm text-ivory-3")}>
          <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="hover:text-ivory">
            {mode === "in" ? "New here? Create an account" : "I already have an account"}
          </button>
          {mode === "in" && (
            <button type="button" onClick={() => (email.trim() ? void run(resetPassword(email.trim()), "If that email has an account, a reset link is on its way.") : setError("Type your email first."))} className="hover:text-ivory">
              Forgot password
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
