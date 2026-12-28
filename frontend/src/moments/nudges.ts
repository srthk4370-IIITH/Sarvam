/**
 * Discovery nudges: one registry of what the reader can do, and which ones they already know.
 * Static text only (no model calls). A nudge stops for good once its feature is used or waved away.
 * Kept free of feature imports: the loading screens read it too.
 */
import { local } from "@/lib/local";

export type Where = "reader" | "today" | "library" | "community" | "you";

export type Nudge = {
  id: string;
  on: Where;
  title: string;
  text: string;
  cta: string;
  /** features that want the reader's input float as a chip, with these tags popping around it */
  tags?: string[];
  /** pages turned in this visit before the moment suits it (calm start: never before 1) */
  from?: number;
  /** needs an account: not offered in the no-account demo */
  account?: boolean;
  /** where the action goes; the reader handles its own by id */
  href?: string;
};

export const NUDGES: Nudge[] = [
  // ---------- while reading, in the order the moments come ----------
  { id: "first_help", on: "reader", title: "Stuck on a name or a word?", text: "Tap an underlined name to see who they are, or a dotted word for its meaning.", cta: "Show me" },
  { id: "names", on: "reader", from: 1, title: "Who is that again?", text: "Tap an underlined name to see who they are so far.", cta: "Show me" },
  { id: "comment", on: "reader", from: 1, account: true, title: "Readers can talk beside a paragraph", text: "The small mark at the edge of a paragraph opens what others said there, and takes your thought too.", cta: "Open it", tags: ["What did this do to you?", "Say it in the margin"] },
  { id: "ask", on: "reader", from: 1, title: "Wondering something?", text: "Ask the book. It answers only from what you have read.", cta: "Ask", tags: ["Wondering something?", "Lost a thread?", "No spoilers"] },
  { id: "listen", on: "reader", from: 1, title: "Hear this page", text: "A narrator and a different voice for each character.", cta: "Listen" },
  { id: "hold", on: "reader", from: 2, title: "Hold any line", text: "Keep it, ask about it, hear it, or hear it in Hindi.", cta: "Try on this page" },
  { id: "guess", on: "reader", from: 2, account: true, title: "How about you seal your guess?", text: "Write what you think happens. It opens on the page that answers it.", cta: "Seal a guess", tags: ["Seal your guess", "What happens next?", "Were you right?"] },
  { id: "relationship", on: "reader", from: 2, title: "How do you think {a} and {b} stand?", text: "Say what you make of them so far.", cta: "Say it", tags: ["Sun or storm?", "Your read on them?"] },
  { id: "tools", on: "reader", from: 3, title: "Tools picked for this chapter", text: "Each comes with its reason. They are under Tools in the bar.", cta: "Open Tools" },
  { id: "talk", on: "reader", from: 3, account: true, title: "Talk to someone you have met", text: "They know only what you have read.", cta: "Talk", tags: ["Ask them why", "They remember you"] },
  { id: "send", on: "reader", from: 3, account: true, title: "Send a line to a friend", text: "Hold a line and choose Send. It waits for them at that page.", cta: "Try on this page", tags: ["Who should read this?"] },
  { id: "voice_notes", on: "reader", from: 4, account: true, title: "Leave your voice on a line", text: "A friend hears it when they reach that page.", cta: "Record", tags: ["Say it aloud", "It waits for them"] },
  { id: "guide", on: "reader", from: 4, title: "What to read", text: "The chapters, with the reason to read or skim each.", cta: "Open" },
  { id: "story_map", on: "reader", from: 5, account: true, title: "Your Story map", text: "Everyone you have met, how they connect, and your open questions.", cta: "Open the map" },
  { id: "saathi", on: "reader", from: 5, account: true, title: "Just say it", text: "Hold the round mic, or Space, and tell the room what you want.", cta: "Got it" },
  { id: "aa", on: "reader", from: 6, title: "Make the page yours", text: "Theme, text size, and how often the room speaks up, under Aa.", cta: "Open Aa" },
  // ---------- between books ----------
  { id: "reels", on: "today", account: true, title: "Reels from your own reading", text: "Short moments from your books, never past your page.", cta: "Play" },
  { id: "community", on: "today", account: true, title: "Every book has a room", text: "Posts from readers further ahead stay sealed until you get there.", cta: "Visit", href: "/community" },
  { id: "add_book", on: "library", account: true, title: "Bring your own book", text: "PDF, EPUB, text, or photos of printed pages.", cta: "Got it" },
  { id: "hear_it", on: "library", title: "Hear it before you start", text: "Open a book and press Hear it for its first lines.", cta: "Got it" },
  { id: "together", on: "community", account: true, title: "Read together", text: "Invite a friend from Today, then see when you are both in the same book.", cta: "Go to Today", href: "/", tags: ["Who reads with you?"] },
  { id: "chats", on: "community", account: true, title: "Chats", text: "Send lines and talk it over with friends.", cta: "Open chats", href: "/chats", tags: ["Tell a friend"] },
  { id: "memory", on: "you", account: true, title: "What the room remembers", text: "See it, change it, or erase it.", cta: "Open", href: "/you/memory" },
  { id: "offline", on: "you", account: true, title: "Offline tonight", text: "Save the next stretch, with narration, for the road.", cta: "Got it" },
];

type State = { done: Record<string, "used" | "no">; seen: Record<string, number> };
export const nudgeState = (): State => ({ done: {}, seen: {}, ...local.get<Partial<State>>("nudges", {}) });

function write(patch: (s: State) => void) {
  const s = nudgeState();
  patch(s);
  local.set("nudges", s);
}

/** The reader has met this feature, or said no to it: it is never offered again. */
export function settle(id: string, how: "used" | "no" = "used") {
  if (nudgeState().done[id]) return;
  write((s) => void (s.done[id] = how));
  dispatchEvent(new CustomEvent("bb:nudge-settled", { detail: id }));
}

export const shown = (id: string) => write((s) => void (s.seen[id] = (s.seen[id] ?? 0) + 1));

/** Ignored this many times, a nudge gives up too. */
const MOST = 4;

export function nextNudge<T extends Nudge>(list: T[]): T | undefined {
  const s = nudgeState();
  return list.filter((n) => !s.done[n.id] && (s.seen[n.id] ?? 0) < MOST).sort((a, b) => (s.seen[a.id] ?? 0) - (s.seen[b.id] ?? 0))[0];
}

/** Quiet time between two nudges: short for a newcomer, long once they know their way. */
export const nudgeGap = () => (Object.values(nudgeState().done).filter((d) => d === "used").length < 5 ? 30_000 : 120_000);

/** A random thing not yet tried, for loading screens. */
export function randomTip(): Nudge | undefined {
  const s = nudgeState();
  const fresh = NUDGES.filter((n) => !s.done[n.id] && !n.title.includes("{"));
  return fresh[Math.floor(Math.random() * fresh.length)];
}
