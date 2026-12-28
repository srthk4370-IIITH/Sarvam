/**
 * Social and forum calls (PRD 7.14), typed from backend/SOCIAL_API.md, plus the /ws client.
 * Identity comes from api-you (the Firebase token; the socket uses a media token).
 */
import { API, ApiError } from "@/lib/api";
import { call, clearMediaToken, freshMediaToken, send } from "@/lib/api-you";

/** A conversation with a book's character, listed beside friends' chats. */
export type CharacterChat = { book_id: string; title: string; character: string; position: number; at: number; texted_at?: number | null; language: string; messages: { role: "user" | "assistant"; content: string }[] };

export type UserCard = { sample?: boolean;
  user_id: string;
  handle: string;
  display_name?: string | null;
  avatar_url?: string | null;
  now_reading?: { work_id: string; title: string; chapter: number } | null;
  /** a book open at this moment (friends only) */
  reading_now?: boolean;
};
export type ReactionKind = "heart" | "laugh" | "wow" | "sad" | "fire" | "clap";
export type Reaction = { reaction: ReactionKind; count: number; names: string[]; mine: boolean };
export type Work = { work_id: string; title: string; author: string | null };
export type PublicFlags = { shelf: boolean; lines: boolean; progress: boolean };
export type Spoilers = { global_off: boolean; works_off: string[] };
export type Me = { user: UserCard | null; bio?: string | null; public?: Partial<PublicFlags>; spoilers?: Spoilers; friends_count?: number; signed_in?: boolean; show_reading?: boolean };
export type MePatch = { handle?: string; display_name?: string; bio?: string; avatar_url?: string; public?: Partial<PublicFlags>; show_reading?: boolean };

export type FriendState = "none" | "friends" | "outgoing" | "incoming";
export type ShelfItem = { work: Work; finished?: boolean; chapter?: number | null };
export type PublicLine = Sealable & { id: string; text?: string; title?: string | null; chapter?: number | null; work_id?: string | null };
export type ProfileView = { user: UserCard; bio?: string | null; friend: FriendState; shelf?: ShelfItem[]; favourite_lines?: PublicLine[]; posts?: Post[] };
export type SharedRead = { work_id: string; title: string; their_chapter: number; your_chapter: number; chapters?: number };
/** A page of a list: `next` is opaque, and when it's missing there is no more. */
export type Next = { next?: string | number | null };
export type Friends = { friends: (UserCard & { shared?: SharedRead[] })[]; incoming: UserCard[]; outgoing: UserCard[] };
/** My public line link. */
export type LineLink = { code: string; url: string; quote: string; title: string; message: string; voice: boolean; at: number; hidden: boolean };
/** What anyone sees behind a link, signed in or not. */
export type PublicLineCard = { quote: string; title: string; author: string; chapter: number; from: string; message: string; voice: boolean; spoiler: boolean; can_read: boolean };

/** Anything from further ahead arrives without its body. */
export type Sealable = { sealed?: boolean; sealed_reason?: string };
export type SealKind = "post" | "comment" | "message" | "line" | "favourite_line";

export type LineRef = { work_id: string; book_id: string; chapter: number; position: number; text: string; note?: string | null };
export type Message = Sealable & {
  id: string;
  chat_id: string;
  from: UserCard;
  at: number;
  kind: "text" | "line" | "voice" | "system";
  text?: string;
  line?: LineRef;
  audio_url?: string | null;
  transcript?: string | null;
  translated?: { language: string; text: string; audio_url?: string | null } | null;
  work_id?: string | null;
  chapter?: number | null;
  /** a club invite, sent as a system message */
  club_id?: string | null;
  reply_to?: Message | null;
  reactions?: Reaction[];
};
export type Club = {
  pace?: { chapter: number; by: string } | null;
  members_progress: { user: UserCard; chapter: number | null }[];
  prompt?: string | { text: string; chapter?: number } | null;
};
export type Chat = { id: string; kind: "dm" | "club"; title: string; members: UserCard[]; work?: Work | null; last?: Message | null; unread?: number; club?: Club };

export type MarginLine = Sealable & { id: string; from: UserCard; position: number; text?: string; note?: string | null; audio_url?: string | null; transcript?: string | null; chapter: number; reactions?: Reaction[]; reached?: boolean; for_you?: boolean };
export type LineAhead = { id: string; from: UserCard; chapter: number };

export type Flair = "theory" | "question" | "discussion" | "fan_take" | "meme" | "review";
/** What a post or a reply may carry, one of each. */
export type Attachments = {
  line?: { text: string; work_id: string; book_id: string; position: number; chapter: number; title: string; author: string; classic?: boolean } | null;
  book?: { gutenberg_id: number | null; book_id: string | null; title: string; author: string } | null;
  gif?: { id: string; w: number; h: number; url: string; preview: string } | null;
  picture?: { url: string; w: number; h: number; alt: string } | null;
  audio_url?: string | null;
  /** waiting for its picture to be checked; only the author sees it */
  checking?: boolean;
  refused?: boolean;
};
/** What the composer sends; `audio` and `picture` are files. */
export type Draft = {
  work_id?: string;
  title?: string;
  body: string;
  flair?: Flair;
  chapter: number;
  parent_id?: string;
  line?: string;
  line_book_id?: string;
  line_position?: number;
  book_gid?: number;
  book_id?: string;
  gif_id?: string;
  alt?: string;
  audio?: Blob | null;
  picture?: File | null;
};
const draft = ({ audio, picture, ...fields }: Draft): RequestInit => {
  if (!audio && !picture) return post(fields);
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== "") f.append(k, String(v));
  if (audio) f.append("audio", audio, "note.wav");
  if (picture) f.append("picture", picture, picture.name);
  return { method: "POST", body: f };
};

export type Post = Sealable & Attachments & {
  untitled?: boolean;
  id: string;
  work_id: string;
  author: UserCard;
  at: number;
  title?: string;
  body?: string;
  flair?: Flair | null;
  chapter: number;
  score?: number;
  my_vote?: -1 | 0 | 1;
  comments?: number;
  chapter_raised_from?: number | null;
};
export type Comment = Sealable & Attachments & {
  chapter_raised_from?: number | null;
  id: string;
  post_id?: string | null;
  parent_id?: string | null;
  author: UserCard;
  at: number;
  body?: string;
  chapter: number;
  score?: number;
  my_vote?: -1 | 0 | 1;
  children?: Comment[];
};
export type WorkRow = { work: Work; members: number; posts: number; your_chapter: number | null };
export type Community = WorkRow & { flairs?: Flair[]; joined: boolean; chapter_threads?: { chapter: number; title?: string | null; comments: number }[] };
export type Sort = "hot" | "new" | "top";

export const NEEDS_HANDLE = /pick a handle/i;

/** The handle sheet registers itself here; a social action that gets "pick a handle" asks, then retries once. */
let askHandle: (() => Promise<boolean>) | null = null;
export function setHandleAsker(fn: typeof askHandle) {
  askHandle = fn;
}

export async function req<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await call<T>(path, init);
  } catch (e) {
    const acting = init?.method && init.method !== "GET";
    if (acting && e instanceof ApiError && e.status === 409 && NEEDS_HANDLE.test(e.message) && askHandle && (await askHandle())) return call<T>(path, init);
    throw e;
  }
}

const q = (params: Record<string, string | number | null | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : "";
};
const e = encodeURIComponent;
const form = (fields: Record<string, string | number | Blob | null | undefined>): RequestInit => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null) continue;
    if (v instanceof Blob) f.append(k, v, "note.wav");
    else f.append(k, String(v));
  }
  return { method: "POST", body: f };
};
const post = (body: unknown = {}) => send("POST", body);

export type NewLine = { book_id: string; position: number; text: string; note?: string; to: string[] | "public"; chapter?: number };

export const social = {
  me: () => req<Me>("/social/me"),
  patchMe: (patch: MePatch) => req<Me>("/social/me", send("PATCH", patch)),
  handleAvailable: (handle: string) => req<{ available: boolean }>(`/social/handle-available${q({ handle })}`),
  user: (handle: string) => req<ProfileView>(`/social/users/${e(handle)}`),
  search: (text: string) => req<{ users: UserCard[]; exact?: boolean }>(`/social/users${q({ q: text })}`),
  friends: async () => {
    // a long list comes in pages: follow them to the end
    const all = await req<Friends & Next>("/social/friends");
    for (let next = all.next; next; ) {
      const more = await req<Friends & Next>(`/social/friends${q({ cursor: next })}`);
      all.friends.push(...more.friends);
      next = more.next;
    }
    return all as Friends;
  },
  befriend: (handle: string) => req<{ status: string }>("/social/friends/request", post({ handle })),
  respond: (handle: string, accept: boolean) => req<{ status: string }>("/social/friends/respond", post({ handle, accept })),
  unfriend: (handle: string) => req<{ ok: boolean }>(`/social/friends/${e(handle)}`, { method: "DELETE" }),
  invite: () => req<{ code: string; url: string }>("/social/invite", post()),
  checkInvite: (code: string) => req<{ ok: boolean; from?: Pick<UserCard, "display_name" | "handle" | "avatar_url" | "now_reading"> }>(`/social/invite/${e(code)}`),
  acceptInvite: (code: string) => req<{ friend: UserCard }>(`/social/invite/${e(code)}/accept`, post()),
  block: (handle: string) => req<{ ok: boolean }>("/social/block", post({ handle })),
  report: (target_kind: string, target_id: string, reason: string) => req<{ ok: boolean }>("/social/report", post({ target_kind, target_id, reason })),
  spoilers: () => req<Spoilers>("/social/spoilers"),
  setSpoilers: (patch: Partial<Spoilers>) => req<Spoilers>("/social/spoilers", send("PATCH", patch)),
  unseal: <T>(kind: SealKind, id: string) => req<T>("/social/unseal", post({ kind, id })),

  chats: (cursor?: string | number) => req<{ chats: Chat[]; invites?: Chat[]; characters?: CharacterChat[] } & Next>(`/social/chats${q({ cursor })}`),
  leaveClub: (id: string) => req<{ ok: boolean }>(`/social/clubs/${e(id)}/leave`, post()),
  dm: (handle: string) => req<Chat>("/social/chats/dm", post({ handle })),
  messages: (chatId: string, cursor?: string | number) => req<{ messages: Message[] } & Next>(`/social/chats/${e(chatId)}/messages${q({ cursor, limit: 50 })}`),
  sendText: (chatId: string, body: { text: string; work_id?: string; chapter?: number; reply_to?: string }) => req<Message>(`/social/chats/${e(chatId)}/messages`, post(body)),
  sendVoice: (chatId: string, audio: Blob, work_id?: string, chapter?: number, reply_to?: string) => req<Message>(`/social/chats/${e(chatId)}/messages`, form({ audio, work_id, chapter, reply_to })),
  read: (chatId: string) => req<{ ok: boolean }>(`/social/chats/${e(chatId)}/read`, post()),
  translate: (messageId: string, language: string) => req<{ language: string; text: string; audio_url?: string | null }>(`/social/messages/${e(messageId)}/translate`, post({ language })),
  sendLine: (line: NewLine, audio?: Blob | null) =>
    // multipart carries `to` as JSON text ("public" or ["handle", ...])
    req<{ line_id: string; messages: Message[] }>("/social/lines", audio ? form({ ...line, to: line.to === "public" ? "public" : JSON.stringify(line.to), audio }) : post(line)),
  link: (body: { book_id: string; position: number; text: string; message: string }, audio?: Blob | null) =>
    req<LineLink>("/social/links", audio ? form({ ...body, audio }) : post(body)),
  links: () => req<{ links: LineLink[] }>("/social/links"),
  unlink: (code: string) => req<{ ok: boolean }>(`/social/links/${e(code)}`, { method: "DELETE" }),
  reportLink: (code: string) => req<{ ok: boolean }>(`/social/links/${e(code)}/report`, post()),
  reactMessage: (id: string, reaction: ReactionKind | null) => req<{ reactions: Reaction[] }>(`/social/messages/${e(id)}/reaction`, post({ reaction })),
  voice: (bookId?: string, position?: number) => req<{ items: VoiceWaiting[] }>(`/social/voice${q({ book_id: bookId, position })}`),
  notices: () => req<{ items: Notice[] }>(`/social/notices`),
  noticesRead: () => req<{ ok: boolean }>(`/social/notices/read`, post({})),
  voiceHeard: (id: string) => req<{ ok: boolean }>(`/social/voice/${e(id)}/heard`, post({})),
  reactLine: (id: string, reaction: ReactionKind | null) => req<{ reactions: Reaction[] }>(`/social/lines/${e(id)}/reaction`, post({ reaction })),
  wave: (handle: string, book_id: string) => req<{ ok: boolean }>("/social/wave", post({ handle, book_id })),
  setAvatar: (file: Blob) => {
    const f = new FormData();
    f.append("file", file, "avatar");
    return req<{ avatar_url: string }>("/social/me/avatar", { method: "POST", body: f });
  },
  removeAvatar: () => req<{ ok: boolean }>("/social/me/avatar", { method: "DELETE" }),
  lines: (bookId: string, chapter: number, page: number) => req<{ lines: MarginLine[]; ahead?: LineAhead[] }>(`/social/lines${q({ book_id: bookId, chapter, page })}`),
  createClub: (body: { work_id: string; name: string; pace?: { chapter: number; by: string }; invite?: string[] }) => req<Chat>("/social/clubs", post(body)),
  club: (id: string) => req<Chat>(`/social/clubs/${e(id)}`),
  clubInvite: (id: string, handle: string) => req<{ ok: boolean }>(`/social/clubs/${e(id)}/invite`, post({ handle })),
  joinClub: (id: string) => req<Chat>(`/social/clubs/${e(id)}/join`, post()),
  patchClub: (id: string, patch: { pace?: { chapter: number; by: string }; name?: string }) => req<Chat>(`/social/clubs/${e(id)}`, send("PATCH", patch)),
};

export const forum = {
  works: async (text = "") => {
    const all = await req<{ works: WorkRow[] } & Next>(`/forum/works${q({ q: text })}`);
    for (let next = all.next; next; ) {
      const more = await req<{ works: WorkRow[] } & Next>(`/forum/works${q({ q: text, cursor: next })}`);
      all.works.push(...more.works);
      next = more.next;
    }
    return all;
  },
  work: (workId: string) => req<Community>(`/forum/works/${e(workId)}`),
  join: (workId: string) => req<{ joined: boolean }>(`/forum/works/${e(workId)}/join`, post()),
  posts: (workId: string, o: { sort: Sort; flair?: string | null; chapter?: number | null; cursor?: string | number | null }) =>
    req<{ posts: Post[] } & Next>(`/forum/works/${e(workId)}/posts${q(o)}`),
  create: (body: Draft) => req<Post>("/forum/posts", draft(body)),
  gifsOn: () => req<{ on: boolean }>("/social/gifs/on"),
  gifs: (text: string) => req<{ on: boolean; gifs: NonNullable<Attachments["gif"]>[] }>(`/social/gifs${q({ q: text })}`),
  /** A post that quotes a line of a book; the server checks the line and finds the room. */
  postLine: (body: { line: string; line_book_id: string; line_position: number; body: string; chapter: number }, audio?: Blob | null) =>
    req<Post>("/forum/posts", audio ? form({ ...body, audio }) : post(body)),
  post: (id: string) => req<{ post: Post; comments: Comment[] }>(`/forum/posts/${e(id)}`),
  leave: (workId: string) => req<{ joined: boolean }>(`/forum/works/${e(workId)}/leave`, post()),
  remove: (id: string) => req<{ ok: boolean }>(`/forum/posts/${e(id)}`, { method: "DELETE" }),
  comment: (postId: string, body: Draft) => req<Comment>(`/forum/posts/${e(postId)}/comments`, draft(body)),
  vote: (target_kind: "post" | "comment", target_id: string, value: -1 | 0 | 1) => req<{ score: number; my_vote: -1 | 0 | 1 }>("/forum/vote", post({ target_kind, target_id, value })),
  chapterThread: (workId: string, n: number) => req<{ thread: Post }>(`/forum/works/${e(workId)}/chapters/${n}`),
  paragraphCounts: (bookId: string, chapter: number, page: number) => req<{ counts: Record<string, number> }>(`/forum/paragraphs${q({ book_id: bookId, chapter, page })}`),
  paragraph: (bookId: string, start: number) => req<{ comments: Comment[] }>(`/forum/paragraphs/${e(bookId)}/${start}`),
  paragraphComment: (bookId: string, start: number, body: string, parent_id?: string) => req<Comment>(`/forum/paragraphs/${e(bookId)}/${start}`, post({ body, parent_id })),
};

// ---------------------------------------------------------------- live

export type Notice = { id: string; kind: "request" | "accepted" | "comment" | "reply" | "post" | "voice"; from: string; url: string | null; at: number; read: boolean; ready?: boolean; handle?: string | null };
export type VoiceWaiting = { id: string; kind: "note" | "line" | "chat"; from: string; ready: boolean; title: string | null; chapter: number | null; book_id: string | null; chat_id: string | null; audio_url?: string };

export type ServerEvent =
  | { type: "message"; chat_id: string; message: Message }
  | { type: "typing"; chat_id: string; user: UserCard | string }
  | { type: "friend"; event: string; user: UserCard }
  | { type: "notify"; text: string }
  | { type: "reaction"; chat_id: string; message_id: string; reactions: Reaction[] }
  | { type: "line_reaction"; line_id: string; reactions: Reaction[] }
  | { type: "together"; book_id: string; friends: UserCard[] }
  | { type: "voice" }
  | { type: "notice" }
  | { type: "open" };

const listeners = new Set<(ev: ServerEvent) => void>();
let ws: WebSocket | null = null;
let connecting = false;
let tries = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let ping: ReturnType<typeof setInterval> | undefined;
const emit = (ev: ServerEvent) => listeners.forEach((l) => l(ev));

async function connect() {
  if (ws || connecting || !listeners.size) return;
  connecting = true;
  clearTimeout(retry);
  const mt = await freshMediaToken().catch(() => "");
  connecting = false;
  if (!listeners.size) return;
  const sock = new WebSocket(`${API.replace(/^http/, "ws")}/ws${q({ mt })}`);
  ws = sock;
  sock.onopen = () => {
    tries = 0;
    ping = setInterval(() => sock.readyState === 1 && sock.send(JSON.stringify({ type: "ping" })), 25000);
    emit({ type: "open" });
  };
  sock.onmessage = (m) => {
    try {
      emit(JSON.parse(m.data));
    } catch {}
  };
  sock.onclose = (e) => {
    if (ws !== sock) return;
    if (e.code === 4401) clearMediaToken(); // refused: the token is stale (server restarted or re-keyed)
    ws = null;
    clearInterval(ping);
    // back off: 1s, 2s, 4s ... 30s
    if (listeners.size) retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** tries++));
  };
}

/** Listen to the live socket; the first listener opens it, the last one to leave closes it. */
export function subscribe(fn: (ev: ServerEvent) => void): () => void {
  listeners.add(fn);
  void connect();
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    clearTimeout(retry);
    clearInterval(ping);
    const s = ws;
    ws = null;
    s?.close();
  };
}

/** Drop and reopen (after sign-in changes who we are). */
export function reconnect() {
  const s = ws;
  ws = null;
  clearInterval(ping);
  s?.close();
  tries = 0;
  void connect();
}

/** The reader page saying which book is open, or that it has closed (null). Nothing is stored. */
export function sendReading(book_id: string | null) {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "reading", book_id }));
}

export function sendTyping(chat_id: string) {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "typing", chat_id }));
}
