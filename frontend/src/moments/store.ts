import { youApi } from "@/lib/api-you";
import { local } from "@/lib/local";

export type MomentRequest = {
  id: string;
  type: "glimpse" | "envelope" | "interrupt";
  kind: string;
  /** who is asking */
  who: string;
  why: string;
  title: string;
  /** quoted book text, verbatim only */
  line?: string;
  position?: number;
  body?: string;
  action?: { label: string; payoff: string; tool?: string; href?: string };
};

export type MomentPrefs = {
  glimpses: boolean;
  questions: boolean;
  frequency: "rarely" | "sometimes" | "often";
  firstTipAnswered?: boolean;
  never?: string[];
};

export function readMomentPrefs(): MomentPrefs {
  return { glimpses: true, questions: true, frequency: "often", ...local.get<Partial<MomentPrefs>>("moments-prefs", {}) };
}

export function writeMomentPrefs(patch: Partial<MomentPrefs>): MomentPrefs {
  const next = { ...readMomentPrefs(), ...patch };
  local.set("moments-prefs", next);
  dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "moments-prefs" } }));
  return next;
}

// The choices live on the account too, so they follow the reader to another device.
let pulling = false;
const push = () => void youApi.patchProfile({ moments: readMomentPrefs() }).catch(() => {}); // offline: this device still has them
addEventListener("bb:prefs", (e) => {
  if (!pulling && (e as CustomEvent<{ key?: string }>).detail?.key === "moments-prefs") push();
});

/** The account's choices win; a device that chose before the account knew sends them up. */
export async function syncMomentPrefs() {
  try {
    const { moments } = await youApi.profile();
    if (!moments) {
      if (local.get("moments-prefs", null)) push();
      return;
    }
    pulling = true;
    writeMomentPrefs(moments);
  } catch {
    // signed out or offline: keep what's here
  } finally {
    pulling = false;
  }
}

/** What to do when a locally raised moment is opened (functions can't travel inside a MomentRequest). */
export const runners = new Map<string, () => void>();

export function pushMoment(req: MomentRequest, run?: () => void) {
  if (run) runners.set(req.id, run);
  dispatchEvent(new CustomEvent("bb:moment", { detail: req }));
}

let chapterNow = 0;
export const setCurrentChapter = (c: number) => void (chapterNow = c);
export const currentChapter = () => chapterNow;

/** One envelope per chapter: the first asker keeps the slot. */
export function claimEnvelope(bookId: string, chapter: number, id: string): boolean {
  const key = `envelope:${bookId}:${chapter}`;
  const held = local.get<string | null>(key, null);
  if (held) return held === id;
  local.set(key, id);
  return true;
}

export const envelopeSpent = (bookId: string, chapter: number) => local.get<string | null>(`envelope:${bookId}:${chapter}`, null) !== null;

/** A short paper crack is played by the caller; this is the hand-felt half. */
export const buzz = () => navigator.vibrate?.(30);
