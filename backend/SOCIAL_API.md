# Social API contract (PRD 7.14)

The single contract for the social build. Backend agents implement it; frontend agents build against it.
If a shape has to change, change it **here first**, in the same commit.

## Basics

- **Identity:** `you.identify(request)` / `you.user_id` give the user. That is `X-User: guest-…` today, or a Firebase `Bearer` token when Firebase is configured. Social actions that others can see (posting, friending, chatting) need a **handle**. A user without one gets `409 {"detail":"Pick a handle first."}`.
- **Books → works:** `app.social.spoilers.work_for_book(book_id)` gives `{work_id, book_id, title, author, chapters}`. Every social item is about a `work_id`, so any two copies of the same book share one community.
- **Spoiler rule:**
  - Every item carries `work_id` and `chapter`: the furthest chapter it references.
  - The author picks the chapter. The server checks the text with sarvam-105b and may raise it, never lower it.
  - A viewer below that chapter gets the item **sealed**: `{id, kind, work_id, chapter, author, at, sealed:true, sealed_reason}` with no body.
  - This only applies if protection is on (`app.social.spoilers.is_sealed` / `seal`). Protection is on by default, and can be turned off per work or globally.
  - The author always sees their own items.
- **Quotes from books:** at most 25 words of book text in any item. The server truncates longer quotes.
- **Moderation:**
  - Public text (posts, comments, club messages, public lines) is screened by sarvam-105b for abuse or sexual content in any language, through one helper `app.social.moderation.check(text) -> {ok, reason}`. On refusal: `422 {"detail": reason}`.
  - Users under 13 can't post publicly.
  - Rate limits: 10 posts/hour, 60 comments/hour, 120 messages/hour → 429.
  - Anyone can report or block.
- **Sarvam errors:** 402 → 402 ("credits ran out"). Other failures → 502, with a plain-language message.
- **Card shapes:**
  - `UserCard = {user_id, handle, display_name, avatar_url, now_reading?: {work_id, title, chapter}}`
  - `Work = {work_id, title, author}`

## Profile, friends, spoilers (backend agent: social)

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/social/me` | | `{user: UserCard \| null (no handle yet), bio, public: {shelf, lines, progress}, spoilers: {global_off, works_off}, friends_count, signed_in}` |
| PATCH | `/social/me` | `{handle?, display_name?, bio?, avatar_url?, public?: {...}}` | same as GET. Handle: 3-20 chars `[a-z0-9_]`, unique (409 if taken) |
| GET | `/social/handle-available?handle=` | | `{available}` |
| GET | `/social/users/{handle}` | | `{user, bio, friend: "none"\|"friends"\|"outgoing"\|"incoming", shelf?, favourite_lines?, posts: [...]}` (only what they made public, sealed for the viewer) |
| GET | `/social/users?q=` | | `{users: [UserCard], exact}`: exact @handle first, then handles starting with `q`, then names |
| POST | `/social/friends/request` | `{handle}` | `{status}` |
| POST | `/social/friends/respond` | `{handle, accept}` | `{status}` |
| DELETE | `/social/friends/{handle}` | | `{ok}` |
| GET | `/social/friends` | `?cursor=` | `{friends: [UserCard & {shared: [{work_id,title,their_chapter,your_chapter}]}], incoming: [UserCard], outgoing: [UserCard]}` |
| POST | `/social/invite` | | `{code, url}` (`url` = `/join/{code}` on the frontend) |
| POST | `/social/invite/{code}/accept` | | `{friend: UserCard}` |
| POST | `/social/block` | `{handle}` | `{ok}` (also unfriends; hides each from the other everywhere) |
| POST | `/social/report` | `{target_kind, target_id, reason}` | `{ok}` |
| GET / PATCH | `/social/spoilers` | `{global_off?, works_off?}` | `{global_off, works_off}` |
| POST | `/social/unseal` | `{kind, id}` | the full item (one-off "open anyway"; logged) |

## Chats, lines, voice notes, clubs (backend agent: social)

- **Message** = `{id, chat_id, from: UserCard, at, kind: "text"|"line"|"voice"|"system", text?, line?: {work_id, book_id, chapter, position, text, note?}, audio_url?, transcript?, translated?: {language, text, audio_url?}, work_id?, chapter?, sealed}`
- **Chat** = `{id, kind: "dm"|"club", title, members: [UserCard], work?: Work, last?: Message, unread}`

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/social/chats` | | `{chats: [Chat], invites: [Chat]}` (`invites` = clubs you were asked to join) |
| POST | `/social/chats/dm` | `{handle}` | `Chat` (finds or creates; friends only) |
| GET | `/social/chats/{id}/messages` | `?before=&limit=50` | `{messages: [Message]}` (sealed per viewer) |
| POST | `/social/chats/{id}/messages` | JSON `{text, work_id?, chapter?}` or multipart `audio` + `work_id?` + `chapter?` (voice note: Saaras transcript, stored WAV) | `Message` |
| POST | `/social/chats/{id}/read` | | `{ok}` |
| GET | `/social/audio/{id}` | | WAV bytes |
| POST | `/social/messages/{id}/translate` | `{language}` | `{language, text, audio_url}` (Sarvam translate + Bulbul, cached) |
| POST | `/social/lines` | `{book_id, position, text, note?, to: [handle] \| "public", chapter?}`, or multipart with `audio` for a voice note on the line | `{line_id, messages: [Message]}` (sent as a line message to each friend's DM, or posted publicly to the work) |
| GET | `/social/lines` | `?book_id=&chapter=&page=` | `{lines: [{id, from: UserCard, position, text, note?, audio_url?, chapter, sealed}]}` (friends' lines on this page, for the margin). Lines sent to you carry `for_you`; `ahead: [{id, from, chapter}]` names those waiting further on, no words |
| POST | `/social/clubs` | `{work_id, name, pace?: {chapter, by: "YYYY-MM-DD"}, invite?: [handle]}` | `Chat` with `club: {pace, members_progress: [{user, chapter}], prompt?}` |
| GET | `/social/clubs/{id}` | | the same, plus the club's weekly AI discussion prompt, written only from chapters every member has passed |
| POST | `/social/clubs/{id}/invite` | `{handle}` | `{ok}` |
| POST | `/social/clubs/{id}/join` | | `Chat` |
| PATCH | `/social/clubs/{id}` | `{pace?, name?}` | `Chat` (starter only) |
| POST | `/social/clubs/{id}/leave` | | `{ok}` (also declines an invite) |
| WS | `/ws` | `?user=<guest id>` or `?token=<firebase>` | **Server → client:** `{type: "message", chat_id, message}` (sealed per receiver), `{type: "typing", chat_id, user}`, `{type: "friend", event, user}`, `{type: "notify", text}`. **Client → server:** `{type: "typing", chat_id}`, `{type: "ping"}` |

Details:

- `at` is epoch seconds. `before` takes a message id or a time. Messages come oldest first within a page.
- A message may also carry `club_id` (club invite system message); `line` also carries `line_id`.
- `GET /social/audio/{id}` needs no header, so `<audio src>` works. The id is random and left out of sealed items.
- Voice notes: WAV (also webm, ogg, mp4, mp3), up to 2 minutes and 6 MB. WAV over 30 s is transcribed in pieces; other formats over 30 s get no transcript. Public and club audio needs a transcript to be screened.
- `/ws` also answers `{type: "ping"}` with `{type: "pong"}`; a bad identity is closed with code 4401.
- `/social/unseal` kinds: `message`, `line`, `post`, `comment`, `favourite_line`.
- Under-13 without guardian consent gets 403 on friending, DMs, lines and clubs.

## Favourites and notes (backend agent: social)

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| POST | `/social/favourites` | `{kind: "line"\|"page"\|"post"\|"comment"\|"message", ref, book_id?, work_id?, chapter?, text?, title?}` | `Favourite = {id, kind, ref, book_id, work_id, title, chapter, text, at}` |
| DELETE | `/social/favourites/{id}` | | `{ok}` |
| GET | `/social/favourites` | `?kind=&cursor=` | `{favourites: [Favourite], by_work: [{work: Work, items: [Favourite]}]}` |
| GET | `/social/me/notes` | | `{books: [{work, book_id, pins: [...], guesses: [...], journal: [...], voice_notes: [Message]}]}`. Gathered from existing state (pins/envelopes/journal) plus the user's voice notes |

## Forums (backend agent: forum)

- **Post** = `{id, work_id, author: UserCard, at, title, body, flair: "theory"|"question"|"discussion"|"fan_take"|"meme"|"review", chapter, score, my_vote, comments, sealed, chapter_raised_from?, audio_url?}`
- **Comment** = `{id, post_id, parent_id, author, at, body, chapter, score, my_vote, sealed, children: [Comment]}`
- Posts and comments also carry `kind: "post"|"comment"` and `work_id`. Sealed cards keep `flair`, `score`, `comments` and add `sealed_reason`.
- A comment's chapter is never below its post's (or parent comment's, or paragraph's). `chapter_raised_from` then shows what the author picked.
- A paragraph comment has `post_id: null` plus `book_id`, `passage_start`; POST also takes `parent_id` to reply within that paragraph.
- A chapter thread's author is `{user_id: "system", handle: null, display_name: "Farsight"}`. Chapter titles ahead of the reader show as "Chapter n".
- Posting and commenting need a handle (409); under-13s get 403. `next` is a number to pass back as `cursor`.

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/forum/works` | `?q=&cursor=` | `{works: [{work, members, posts, your_chapter}]}` (communities: works anyone has read) |
| GET | `/forum/works/{work_id}` | | `{work, members, posts, flairs, joined, your_chapter, chapter_threads: [{chapter, title, comments}]}` |
| POST | `/forum/works/{work_id}/join` | | `{joined}` |
| GET | `/forum/works/{work_id}/posts` | `?sort=hot\|new\|top&flair=&chapter=&cursor=` | `{posts: [Post], next}`. Sealed posts are included as sealed cards so readers see that discussion exists ahead |
| POST | `/forum/posts` | `{work_id, title, body, flair, chapter}` (or multipart with `audio`: a voice post with transcript; two minutes at most; `title` may be left out) | `Post` (422 moderation; `chapter_raised_from` set if the AI raised the chapter). A voice post has `transcript` and `audio_url` = `/social/audio/{id}` |
| GET | `/forum/posts/{id}` | `?cursor=` | `{post: Post, comments: [Comment]}` (tree; sealed per viewer) |
| DELETE | `/forum/posts/{id}` | | `{ok}` (author only) |
| POST | `/forum/posts/{id}/comments` | `{body, parent_id?, chapter}` | `Comment` |
| POST | `/forum/vote` | `{target_kind: "post"\|"comment", target_id, value: -1\|0\|1}` | `{score, my_vote}` |
| GET | `/forum/works/{work_id}/chapters/{n}` | | `{thread: Post}` (auto-created per chapter; `chapter` = n) |
| GET | `/forum/paragraphs` | `?book_id=&chapter=&page=` | `{counts: {"<passage_start>": n}}` (Wattpad-style margin counts; only comments the viewer can see) |
| GET | `/forum/paragraphs/{book_id}/{passage_start}` | | `{comments: [Comment]}` |
| POST | `/forum/paragraphs/{book_id}/{passage_start}` | `{body}` | `Comment` (chapter = that passage's chapter) |

## Feed additions (backend agent: forum)

The existing `GET /feed` gains these item kinds, all sealed per viewer, plus a reels endpoint:

- `friend_progress {user, work, chapter, finished?}`
- `friend_line {user, work, chapter, text, note?, line_id}`
- `forum_post {post: Post}`: hot posts from the viewer's works, at or below their chapter
- `discover_book {work, reason, book_id?, readers}`: what readers with your taste read; free classics first; your reader model

| Method | Path | Query | Returns |
| --- | --- | --- | --- |
| GET | `/feed/reels` | `?cursor=&language=` | `{reels: [Reel], next}`, see "Reels" below |
| GET | `/feed/reels/audio/{book_id}/{position}` | `?language=` | WAV of one line or quote reel in its cast voice, made on first request; 404 if the viewer hasn't read that far. Needs the identity header, so fetch it and play the blob (`/social/audio/…` links play directly) |

Reels are vertical cards. Line and quote reels may carry cast audio, generated lazily and cached.

### Reels

`Reel = {id, kind, work, chapter, sealed?, text?, by?, book_id?, position?, audio_url?}` with `kind` one of:

- `line`, `quote`: a line the viewer has read (`by.character` on `line`), with `audio_url`
- `character_post`: `by: {character}`
- `friend_line`: `line_id`, `note?`
- `theory`, `discussion`: a community post from a book on the viewer's shelf: `{post_id, title, text (body, ≤400 chars), flair, by: UserCard, score, my_vote, comments, replies: [{id, by: UserCard, text, score}] (top 2 top-level replies the viewer may read), sealed_replies, your_chapter, poll?: {up, down}}`. `poll` is present on theory posts that ask a question; vote with `POST /forum/vote` on the post
- a sealed teaser is `{kind: "discussion", sealed: true, post_id, work, chapter, by, comments, your_chapter}` and nothing else; `POST /social/unseal {kind: "post", id: post_id}` opens it. At most 2 per feed

Posts are ranked by score, replies and latest activity, weighted to the books read most. The mix never puts more than two of one kind in a row while another kind is left (sealed counts as a kind).

## Book page and reviews (PRD 7.15, FY4)

- **Review** = `{id, user: UserCard, rating: 1-5, text, at, edited_at, helpful, my_helpful, mine}`
- **BookPage** = `{work_id, gutenberg_id, book_id (null if not on the shelf), title, author, category, subgenre, language, cover, description, description_source: "gutenberg"|"ai"|"shelf"|null, chapters, reviews: {count, average}}`
- One review per reader per work; posting again replaces it. It needs a handle (409), is not open to under-13s (403), is limited to 20 an hour (429), and passes the harm screen (422 `{detail: reason}`) and a sarvam-105b spoiler check (422 `{detail: {reason, spoiler: true}}`). The spoiler check fails closed: 402/502 and nothing is posted.

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/book-page/{gutenberg_id}` | | `BookPage` |
| GET | `/book-page/shelf/{book_id}` | | `BookPage` |
| GET | `/works/{work_id}/reviews` | `?sort=newest\|helpful` | `{reviews: [Review], mine: Review\|null, count, average}` |
| POST | `/works/{work_id}/reviews` | `{rating, text (20-2000)}` | `Review` |
| DELETE | `/works/{work_id}/reviews` | | `{ok}` (your own) |
| POST | `/reviews/{id}/helpful` | | `{helpful, my_helpful}` (toggle; not your own) |

## Read Jam (design only, build later)

See `backend/app/social/READ_JAM.md`, written by the social agent: architecture for live co-reading over the same WebSocket.

## Sign-in: keeping what a guest did

`POST /you/adopt-guest` body `{guest_id}`. Call it once, right after Google sign-in, with `Authorization: Bearer <Firebase ID token>` and the guest id the browser was using. Returns `{moved: {<what>: <count>}}`; `{moved: {}}` when there is nothing left to move, so it is safe to call again after a failure.

| Status | When |
| --- | --- |
| 400 | `guest_id` is not `guest-` followed by 8-32 lowercase hex characters |
| 401 | Bad or expired token |
| 403 | Not signed in with Firebase |
| 429 | More than 10 calls an hour |

- **Reader data** (notes, pins, progress, settings, words, streak): moved. Where both have something, the account's value stays, lists are joined, reading positions and time take the larger. Under-18 accounts receive no behavioural data.
- **Social:** posts, comments, votes, lines, messages, chats, clubs, blocks, favourites, reviews, cards, duels, voice notes and recordings move. The account's review of a book and its copy of a favourite win over the guest's.
- **Handle, friends, invite links:** move only if the account has no handle. Otherwise the guest's are dropped.
- The server needs only `FIREBASE_PROJECT_ID`; no service account.

## Pages, hiding, screening

- Friends, favourites, works, a community's posts and a post's comments come 20 at a time. The reply has `next`: an opaque string to send back as `cursor`, or null at the end. A page starts after the last item seen, so new arrivals never repeat one. Friend requests come with the first page only; a page of comments is 20 top-level comments with all their replies.
- An item reported by two different readers is visible only to its author (`hidden`). Reports are kept.
- Public text goes through the word lists and then one Sarvam judge (`app/social/moderation.py`). No answer in 4 s: the lists decide and the item is queued for a second look. Friends' direct messages are not blocked.

## Added 28 December
- Lists take `cursor` and return `next` (an opaque string, null at the end): chats' messages, posts, comments, works, friends, favourites.
- `GET /social/users?q=` returns `{users, exact}`; an exact handle comes first.
- `POST /forum/posts` and `/forum/posts/{id}/comments` take JSON or multipart: picture, audio, line, line_book_id, line_position, book_gid or book_id, gif_id, alt. Items may return line, book, gif, picture, checking, refused, untitled.
- `GET /social/pictures/{id}`, `/social/gifs/on`, `/social/gifs`; `POST` and `DELETE /social/me/avatar`, `GET /social/avatars/{id}`.
- Line links: `POST` and `GET /social/links`, `DELETE /social/links/{code}`, `POST /social/links/{code}/report`; without sign-in `GET /public/lines/{code}` with `/audio`, `/open` and `.png`.
- `POST /social/messages/{id}/reaction`, `/social/lines/{id}/reaction`, `/social/wave`; `reply_to` on a message; `show_reading` on `/social/me`; socket events reading, together, reaction, line_reaction.
- `/feed/reels` has a string cursor; `POST /feed/reels/seen`, `/feed/reels/later/{book_id}`.
- An item reported by two readers is hidden from everyone but its author.
