/** Firebase Google sign-in, only when VITE_FIREBASE_* are set; otherwise everyone is a guest. */
import { setAuthTokenProvider } from "@/lib/api-you";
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

export async function signIn() {
  const auth = await initAuth();
  if (!auth) return;
  const { GoogleAuthProvider, signInWithPopup } = await import("firebase/auth");
  await signInWithPopup(auth, new GoogleAuthProvider());
  reconnect();
}

export async function signOutNow() {
  const auth = await initAuth();
  await auth?.signOut();
  reconnect();
}
