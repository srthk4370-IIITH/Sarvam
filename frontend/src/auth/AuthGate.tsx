import { useCallback, useEffect, useState, type ReactNode } from "react";
import { clearMediaToken, freshMediaToken } from "@/lib/api-you";
import { errorText } from "@/lib/api";
import { reconnect } from "@/lib/api-social";
import { carryDemoPlaces, demoSession, endDemo, firebaseOn, watchAccount, type Account } from "@/social/auth";
import { LockSheet } from "./demo";
import { ErrorLine, Ink } from "@/ui/kit";
import { VoiceArrivals } from "@/social/VoiceArrivals";
import { FirstRun, loadFirstRun, type FirstRunState } from "./FirstRun";
import { SignIn } from "./SignIn";
import { VerifyHost } from "./VerifyHost";

const Waiting = () => (
  <div className="grid min-h-dvh place-items-center">
    <Ink label="opening…" />
  </div>
);

/** Nothing in the app renders until someone is signed in and has a handle. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | undefined>(firebaseOn || demoSession() ? undefined : null);
  useEffect(() => watchAccount(setAccount), []);
  if (account === undefined) return <Waiting />;
  if (!account) return <SignIn />;
  return (
    <SignedIn key={account.email} account={account}>
      {children}
    </SignedIn>
  );
}

function SignedIn({ account, children }: { account: NonNullable<Account>; children: ReactNode }) {
  const [state, setState] = useState<FirstRunState | "done" | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    if (account.demo) return setState("done"); // the demo opens straight into the book: no first run
    void carryDemoPlaces().catch(() => {}); // kept for the next visit if it fails
    loadFirstRun(account.name)
      .then((s) => setState(s ?? "done"))
      .catch((e) => setError(errorText(e, "Can't reach the reading room. Try again in a moment.")));
  }, [account.name, account.demo]);
  useEffect(() => {
    clearMediaToken(); // never carry the last account's token over (signed out in another tab)
    load();
    reconnect();
    // media URLs are built while rendering, so keep a token at hand
    const refresh = () => void freshMediaToken().catch(() => {});
    const timer = setInterval(refresh, 5 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  if (error)
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <ErrorLine onRetry={load}>{error}</ErrorLine>
      </div>
    );
  if (!state) return <Waiting />;
  if (state !== "done") return <FirstRun account={account} state={state} onDone={() => setState("done")} />;
  return (
    <>
      {children}
      {account.demo ? (
        <>
          <DemoBar />
          <LockSheet />
        </>
      ) : (
        <>
          <VerifyHost />
          <VoiceArrivals />
        </>
      )}
    </>
  );
}

/** While trying it without an account: one quiet line, and the way to sign in. */
function DemoBar() {
  return (
    // under any open panel (z-50), so it never covers a title or a close button
    <div role="status" className="fixed bottom-4 left-4 z-40 flex items-center gap-2 whitespace-nowrap rounded-full border border-line-2 bg-room-2/95 py-1 pr-1 pl-3 text-xs text-ivory-2 shadow-lg backdrop-blur max-sm:top-2 max-sm:right-2 max-sm:bottom-auto max-sm:left-auto sm:gap-3 sm:pl-4">
      <span className="max-sm:hidden">Trying it without an account</span>
      <span className="sm:hidden">No account</span>
      <button type="button" onClick={endDemo} className="rounded-full bg-maroon px-3 py-1 text-ivory hover:bg-maroon-2 max-sm:min-h-10">
        Sign in
      </button>
    </div>
  );
}
