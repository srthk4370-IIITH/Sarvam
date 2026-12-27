import { useState } from "react";
import { resetPassword, signInEmail, signInGoogle, signUpEmail, firebaseOn, type AuthResult } from "@/social/auth";
import { Button, ErrorLine, Ink, cx } from "@/ui/kit";
import { LitCover } from "@/ui/LitCover";

export const inputCls = "w-full rounded-xl border border-line-2 bg-transparent px-4 py-2.5 text-base text-ivory outline-none focus:border-maroon-3";

const PROMISES = ["Hear any page read aloud, in your language.", "Ask anything. Nothing ahead of your page is given away.", "Remember what you read, long after the last page."];

/** The first screen: a living cover, three promises, and the two ways in. */
export function SignIn() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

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
        <Button tone="wax" type="button" disabled={busy || !firebaseOn} onClick={() => void run(signInGoogle())} className="w-full">
          Continue with Google
        </Button>
        <div className="kicker text-center">or with email</div>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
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
