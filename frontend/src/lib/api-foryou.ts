/** For you, favourites, your notes and reels (PRD 7.14, backend/SOCIAL_API.md). */
import { errorText, isComingSoon, type Envelope, type Pin } from "@/lib/api";
import type { FeedItem } from "@/lib/api-feed";
import type { JournalEntry } from "@/lib/api-reading";
import { call, send } from "@/lib/api-you";

export type UserCard = {
  user_id: string;
  handle: string;
  display_name?: string | null;
  avatar_url?: string | null;
  now_reading?: { work_id: string; title: string; chapter: number } | null;
};
export type Work = { work_id: string; title: string; author?: string | null };

export type ForumPost = {
  untitled?: boolean;
  line?: { text: string } | null;
  id: string;
  work_id: string;
  author?: UserCard;
  at: number;
  title?: string;
  body?: string;
  flair?: string;
  chapter: number;
  score?: number;
  comments?: number;
  sealed?: boolean;
};

type Base = { id: string; at: number; book_id?: string | null; book_title?: string | null; sealed?: boolean; chapter?: number; work?: Work; author?: UserCard };
export type NewFeedItem = Base &
  (
    | { kind: "friend_progress"; user: UserCard; work: Work; chapter: number; finished?: boolean }
    | { kind: "friend_line"; user: UserCard; work: Work; chapter: number; text?: string; note?: string; line_id: string }
    | { kind: "forum_post"; post: ForumPost }
    | { kind: "discover_book"; work: Work; reason: string; readers?: number }
  );
export type AnyFeedItem = FeedItem | NewFeedItem;

export type Reel = {
  id: string;
  kind: "opening" | "review" | "theory" | "discussion";
  /** openings and reviews: the book they are about */
  author?: string | null;
  rating?: number;
  work?: Work;
  chapter: number;
  text?: string;
  by?: Partial<UserCard> & { character?: string };
  /** base64 WAV, a data URL, or a server path */
  audio?: string | null;
  audio_url?: string | null;
  book_id?: string | null;
  position?: number | null;
  post_id?: string;
  line_id?: string;
  note?: string | null;
  sealed?: boolean;
  /** community posts (theory, discussion) */
  title?: string;
  flair?: string;
  score?: number;
  my_vote?: -1 | 0 | 1;
  comments?: number;
  replies?: ReelReply[];
  sealed_replies?: number;
  poll?: { up: number; down: number };
  your_chapter?: number | null;
};
export type ReelReply = { id: string; by: UserCard; text: string; score?: number };

export type FavKind = "line" | "page" | "post" | "comment" | "message";
export type Favourite = {
  id: string;
  kind: FavKind;
  ref: string;
  book_id?: string | null;
  work_id?: string | null;
  title?: string | null;
  chapter?: number | null;
  text?: string | null;
  at: number;
};
export type FavouriteInput = Omit<Favourite, "id" | "at">;

export type SocialMe = {
  user: UserCard | null;
  bio?: string | null;
  friends_count?: number;
  signed_in?: boolean;
};

export type VoiceNote = { id: string; at: number; text?: string; transcript?: string; audio_url?: string; chapter?: number; chat_id?: string };
export type NotesBook = {
  work?: Work;
  book_id: string;
  pins?: Pin[];
  guesses?: Envelope[];
  journal?: JournalEntry[];
  voice_notes?: VoiceNote[];
};

export const forYouApi = {
  me: () => call<SocialMe>("/social/me"),
  notes: () => call<{ books: NotesBook[] }>("/social/me/notes"),
  reels: (cursor?: string | null) => call<{ reels: Reel[]; next?: string | null }>(`/feed/reels${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
  reelsSeen: (ids: string[]) => call<{ ok: boolean }>("/feed/reels/seen", send("POST", { ids })),
  reelLater: (bookId: string) => call<{ ok: boolean }>(`/feed/reels/later/${encodeURIComponent(bookId)}`, send("POST", {})),
  favourites: () => call<{ favourites: Favourite[]; by_work?: { work: Work; items: Favourite[] }[] }>("/social/favourites"),
  addFavourite: ({ ref, kind, ...rest }: FavouriteInput) => call<Favourite>("/social/favourites", send("POST", { kind, ref, ...rest })),
  removeFavourite: (id: string) => call<{ ok: boolean }>(`/social/favourites/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

/** Errors in plain words; an endpoint that isn't there yet says so. */
export const loadError = (e: unknown, fallback: string) => (isComingSoon(e) ? `${fallback} This part isn't live on the server yet.` : errorText(e, fallback));

export function ago(at: number) {
  const s = Date.now() / 1000 - at;
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
}

export const nameOf = (u?: Partial<UserCard> | null) => u?.display_name || (u?.handle ? `@${u.handle}` : "A reader");
