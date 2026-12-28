/** Firebase sign-in (Google, or email and password). Sign-in comes first, with one exception: the
 *  judge demo ("Try it without an account"), a six-hour reader kept in sessionStorage. */
import { API } from "@/lib/api";
import { clearCache } from "@/lib/cache";
import { local } from "@/lib/local";
import { clearMediaToken, setAuthTokenProvider, youApi } from "@/lib/api-you";
import { reconnect } from "@/lib/api-social";
import type { Auth, User } from "firebase/auth";

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};
export const firebaseOn = !!(config.apiKey && config.authDomain && config.projectId);

let ready: Promise<Auth> | null = null;

// ---------------------------------------------------------------- judge demo

const DEMO_KEY = "bb-demo";
type Demo = { token: string; exp: number };

/** The demo session in this tab, if one is running and hasn't expired. */
export function demoSession(): Demo | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(DEMO_KEY) || "null") as Demo | null;
    return d && d.exp * 1000 > Date.now() ? d : null;
  } catch {
    return null;
  }
}

const firebaseToken = async () => (ready ? ((await (await ready).currentUser?.getIdToken()) ?? null) : null);
setAuthTokenProvider(async () => {
  const d = demoSession();
  return d ? `Demo ${d.token}` : firebaseToken();
});

// outside the "bb:" keys, so signing in from the demo can still find it
const CARRY_KEY = "demo-places";
const FRONT = /content|preface|copyright|dedicat|transcriber|illustration|note|introduction/i;

type DemoBook = { id: string; title: string };
type DemoContents = { toc: { index: number; title: string; pages: number; start: number }[] };

/** Without an account: open one of the three books at its first real chapter, or where this tab left it.
 *  With `to` (a shared line in one of the three), open that place. A full load, so the app starts as the demo reader. */
export async function startDemo(title: string, to?: string): Promise<AuthResult> {
  try {
    let demo = demoSession();
    if (!demo) {
      const r = await fetch(`${API}/auth/demo`, { method: "POST" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) return { error: (body as { detail?: string }).detail || "That didn't open. Try again in a moment." };
      demo = body as Demo;
      sessionStorage.setItem(DEMO_KEY, JSON.stringify({ token: demo.token, exp: demo.exp }));
    }
    localStorage.setItem(CARRY_KEY, "1");
    if (to) {
      location.assign(to);
      return {};
    }
    const headers = { Authorization: `Demo ${demo.token}` };
    const get = <T,>(path: string) => fetch(`${API}${path}`, { headers }).then((x) => (x.ok ? (x.json() as Promise<T>) : null));
    const want = title.toLowerCase();
    const book = (await get<DemoBook[]>("/books"))?.find((b) => b.title.toLowerCase().includes(want));
    if (!book) return { error: "That book isn't on the shelf here yet." };
    if (!local.spot(book.id)) {
      const toc = (await get<DemoContents>(`/books/${book.id}`))?.toc ?? [];
      const first = toc.find((c) => c.pages > 0 && !FRONT.test(c.title) && c.title.toLowerCase() !== book.title.toLowerCase());
      if (first) local.setSpot(book.id, { chapter: first.index, page: 0, position: first.start, at: Date.now() });
    }
    location.assign(`/read/${book.id}`);
    return {};
  } catch {
    return { error: "Can't reach the reading room. Check your connection." };
  }
}

/** Leave the demo for the sign-in screen. Only the places reached stay, to move into the account. */
export function endDemo() {
  sessionStorage.removeItem(DEMO_KEY);
  clearMediaToken();
  const places = demoPlaces();
  forgetReader();
  places.forEach(([k, v]) => localStorage.setItem(k, v));
  location.assign("/");
}

function demoPlaces(): [string, string][] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith("bb:spot:"))
      .map((k) => [k, localStorage.getItem(k) ?? ""]);
  } catch {
    return [];
  }
}

/** Just signed in after trying without an account: the account learns where they had got to. */
export async function carryDemoPlaces(): Promise<void> {
  if (demoSession() || !localStorage.getItem(CARRY_KEY)) return;
  const sent = demoPlaces().map(([k, v]) => {
    const position = (JSON.parse(v || "null") as { position?: number } | null)?.position;
    return position == null ? null : youApi.progress(k.slice("bb:spot:".length), position, 0);
  });
  await Promise.all(sent);
  localStorage.removeItem(CARRY_KEY);
}

export function initAuth(): Promise<Auth> | null {
  if (!firebaseOn) return null;
  if (ready) return ready;
  ready = (async () => {
    const [{ initializeApp }, fb] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const auth = fb.getAuth(initializeApp(config));
    await auth.authStateReady();
    return auth;
  })();
  return ready;
}

export type Account = { name: string | null; photo: string | null; email: string | null; emailVerified: boolean; demo?: boolean } | null;

const DEMO_ACCOUNT: NonNullable<Account> = { name: null, photo: null, email: null, emailVerified: false, demo: true };

const account = (u: User | null): Account => (u ? { name: u.displayName, photo: u.photoURL, email: u.email, emailVerified: u.emailVerified } : null);

/** Who is signed in, now and whenever it changes (null = signed out). */
export function watchAccount(fn: (a: Account) => void): () => void {
  if (demoSession()) {
    fn(DEMO_ACCOUNT);
    return () => {};
  }
  let off = () => {};
  let dead = false;
  initAuth()?.then(async (auth) => {
    const { onAuthStateChanged } = await import("firebase/auth");
    if (dead) return;
    off = onAuthStateChanged(auth, (u) => fn(account(u)));
  });
  return () => {
    dead = true;
    off();
  };
}

export type AuthResult = { error?: string };

const MESSAGES: [string, string][] = [
  ["popup-blocked", "Your browser blocked the sign-in window. Allow pop-ups for this site and try again."],
  ["unauthorized-domain", "This site isn't on the sign-in allow list yet."],
  ["invalid-credential", "That email and password don't match."],
  ["wrong-password", "That email and password don't match."],
  ["user-not-found", "That email and password don't match."],
  ["email-already-in-use", "That email already has an account. Sign in instead."],
  ["weak-password", "Use a password with at least 6 characters."],
  ["invalid-email", "That doesn't look like an email address."],
  ["too-many-requests", "Too many tries. Wait a minute and try again."],
  ["network-request-failed", "Can't reach the sign-in service. Check your connection."],
  ["operation-not-allowed", "This way of signing in isn't switched on yet."],
];

async function attempt(run: (auth: Auth, fb: typeof import("firebase/auth")) => Promise<unknown>): Promise<AuthResult> {
  const auth = await initAuth();
  if (!auth) return { error: "Sign-in isn't set up on this server yet." };
  try {
    await run(auth, await import("firebase/auth"));
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    if (code.includes("popup-closed") || code.includes("cancelled")) return {};
    return { error: MESSAGES.find(([k]) => code.includes(k))?.[1] ?? "Sign-in didn't work. Try again in a moment." };
  }
  dispatchEvent(new CustomEvent("bb:account-changed"));
  return {};
}

export const signInGoogle = () => attempt((a, fb) => fb.signInWithPopup(a, new fb.GoogleAuthProvider()));
export const signInEmail = (email: string, password: string) => attempt((a, fb) => fb.signInWithEmailAndPassword(a, email, password));
export const signUpEmail = (email: string, password: string) =>
  attempt(async (a, fb) => {
    const { user } = await fb.createUserWithEmailAndPassword(a, email, password);
    await fb.sendEmailVerification(user).catch(() => {}); // the verify sheet can send it again
  });
export const resetPassword = (email: string) => attempt((a, fb) => fb.sendPasswordResetEmail(a, email));
export const resendVerification = () =>
  attempt(async (a, fb) => {
    if (a.currentUser) await fb.sendEmailVerification(a.currentUser);
  });

/** Has the link in the email been opened? Fetches a fresh token so the server sees it too. */
export async function checkVerified(): Promise<boolean> {
  const user = (await initAuth())?.currentUser;
  if (!user) return false;
  await user.reload();
  await user.getIdToken(true);
  return user.emailVerified;
}

/** Device settings that survive a sign-out. Everything else under bb: belongs to the reader and goes,
 *  so a key added later is cleared by default. */
const DEVICE_KEYS = /^bb:(mode|atmosphere|reading-prefs|moments-prefs|narration-speed|translationView|register|registerRoman|codeswitch|pace|sleep-minutes|wordTiming|install-asked|ui-lang|tour:|tips-seen|seenNew|saathi-intro-seen|cover:)/;
export function forgetReader() {
  clearCache();
  try {
    Object.keys(localStorage)
      .filter((k) => (k.startsWith("bb:") && !DEVICE_KEYS.test(k)) || k === "reader_city")
      .forEach((k) => localStorage.removeItem(k));
  } catch {}
  // the always-listening "Saathi" opt-in is the person's, not the device's: a mounted agent stops now
  dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "magicWord", value: false } }));
}

export async function signOutNow() {
  const auth = await initAuth();
  await auth?.signOut();
  clearMediaToken();
  forgetReader();
  reconnect();
  dispatchEvent(new CustomEvent("bb:account-changed"));
}
