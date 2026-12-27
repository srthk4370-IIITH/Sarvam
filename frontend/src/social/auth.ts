/** Firebase Google sign-in, only when VITE_FIREBASE_* are set; otherwise everyone is a guest. */
import { call, guestId, setAuthTokenProvider } from "@/lib/api-you";
import { reconnect, setSocketToken } from "@/lib/api-social";
import type { Auth } from "firebase/auth";

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};
export const firebaseOn = !!(config.apiKey && config.authDomain && config.projectId);

let ready: Promise<Auth> | null = null;

export function initAuth(): Promise<Auth> | null {
  if (!firebaseOn) return null;
  if (ready) return ready;
  ready = (async () => {
    const [{ initializeApp }, fb] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const auth = fb.getAuth(initializeApp(config));
    await auth.authStateReady();
    return auth;
  })();
  const token = async () => (await (await ready!).currentUser?.getIdToken()) ?? null;
  setAuthTokenProvider(token);
  setSocketToken(token);
  return ready;
}

export type Account = { name: string | null; photo: string | null; email: string | null } | null;

/** Who is signed in, now and whenever it changes (null = guest). */
export function watchAccount(fn: (a: Account) => void): () => void {
  let off = () => {};
  let dead = false;
  initAuth()?.then(async (auth) => {
    const { onAuthStateChanged } = await import("firebase/auth");
    if (dead) return;
    off = onAuthStateChanged(auth, (u) => fn(u ? { name: u.displayName, photo: u.photoURL, email: u.email } : null));
  });
  return () => {
    dead = true;
    off();
  };
}

/**
 * Google sign-in. What the reader did as a guest in this browser (progress, pins, guesses, notes, their
 * handle and friends) moves into the account, so signing in never loses anything.
 */
export async function signIn(): Promise<{ moved?: Record<string, number>; error?: string }> {
  const auth = await initAuth();
  if (!auth) return { error: "Sign-in isn't set up on this server yet." };
  const { GoogleAuthProvider, signInWithPopup } = await import("firebase/auth");
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    if (code.includes("popup-closed") || code.includes("cancelled")) return {};
    if (code.includes("popup-blocked")) return { error: "Your browser blocked the sign-in window. Allow pop-ups for this site and try again." };
    if (code.includes("unauthorized-domain")) return { error: "This site isn't on the sign-in allow list yet." };
    return { error: "Sign-in didn't work. Try again in a moment." };
  }
  reconnect();
  const guest = guestId();
  if (!guest.startsWith("guest-") || localStorage.getItem(`bb:adopted:${guest}`)) return {};
  try {
    const r = await call<{ moved: Record<string, number> }>("/you/adopt-guest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ guest_id: guest }) });
    localStorage.setItem(`bb:adopted:${guest}`, "1");
    dispatchEvent(new CustomEvent("bb:account-changed"));
    return { moved: r.moved };
  } catch {
    return { error: "You're signed in, but your guest reading didn't move across yet. It will try again next time you sign in." };
  }
}

export async function signOutNow() {
  const auth = await initAuth();
  await auth?.signOut();
  reconnect();
  dispatchEvent(new CustomEvent("bb:account-changed"));
}
