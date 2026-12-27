import { useCallback, useEffect, useState, type ReactNode } from "react";
import { clearMediaToken, freshMediaToken } from "@/lib/api-you";
import { errorText } from "@/lib/api";
import { reconnect } from "@/lib/api-social";
import { firebaseOn, watchAccount, type Account } from "@/social/auth";
import { ErrorLine, Ink } from "@/ui/kit";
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
  const [account, setAccount] = useState<Account | undefined>(firebaseOn ? undefined : null);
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
    loadFirstRun(account.name)
      .then((s) => setState(s ?? "done"))
      .catch((e) => setError(errorText(e, "Can't reach the reading room. Try again in a moment.")));
  }, [account.name]);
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
      <VerifyHost />
    </>
  );
}
