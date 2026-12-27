# Read Jam: live co-reading (design only, not built)

Two to eight friends read one work together, in real time: one shared place in the book, one shared cast
performance, voices in the room. Builds on `/ws` (`ws.py`), clubs/DMs, and the spoiler rule.

## Shape

- A **room** lives inside an existing chat (DM or club), so membership, blocks and age gates are already decided.
- `room = {id, chat_id, work_id, host, members: {uid: {book_id, joined_at, latency_ms, chapter, muted}}, state}`
- `state = {chapter, position, playing, rate, language, rev, server_at}`
- Rooms are in memory (one server process). Nothing to persist except a "we read chapters x-y" system message
  at the end. A restart drops rooms; clients rejoin and the host's next state recreates them.

## Protocol (over the existing socket)

| Direction | Event |
| --- | --- |
| client | `jam_start {chat_id, book_id, position}`, `jam_join {room_id, book_id}`, `jam_leave` |
| client (host) | `jam_state {chapter, position, playing, rate}`, `jam_pass {to}` (hand over hosting) |
| client | `jam_clock {t0}` -> server `jam_clock {t0, t1}` (offset and round trip, every 30 s) |
| server | `jam_room {room}`, `jam_state {..., rev, server_at}`, `jam_member {event, user}`, `jam_ended {reason}` |
| client/server | `jam_signal {to, sdp|ice}` (WebRTC, relayed untouched), `jam_react {position, emoji}` |

The server is the authority: it takes only the host's state, bumps `rev`, stamps `server_at`, fans out.
Clients drop anything with an older `rev`.

## Host page sync

- Sync is by **sentence position**, never by screen page (screens differ). Each client turns to whatever page
  holds the position.
- While playing, a client computes where it should be from `position`, `server_at` and its clock offset. Small
  drift (< 300 ms) is ignored; up to 1.5 s is closed by playing at 1.05x/0.95x; more than that seeks to the next
  sentence boundary.
- Heartbeat from the host every 5 s and on every play, pause or seek.
- A member may "look back" (unsync) and tap "catch up". Nobody but the host moves the room forward.
- Different editions: the host sends `{chapter, sentence quote}` too; a client on another copy finds the quote in
  that chapter and falls back to the chapter's proportional offset.

## Shared cast audio

Nobody streams audio to anybody. Every client fetches the same cached clips from the server's streaming cast
endpoint (the one behind read-aloud listening), keyed by `(book_id, sentence range, language, voice set)`.

- The room fixes language and voice set (the host's), so each sentence is synthesised once, then served from
  cache to all. Cost is that of one listener.
- The server prefetches 3-5 clips ahead of the room position, one synthesis queue per room, with the usual
  429/503 backoff. 402 ends playback with "credits ran out" and the room stays open for silent reading.
- A clip starts when `server_at + lead` arrives (lead about 400 ms) through WebAudio scheduling. If a member's
  clip is late they join at the next sentence; the room does not wait. Optional "wait for everyone" for pairs.
- Copyright: the clips are of book text, so a member plays them only from their own copy, or from a
  public-domain work. A member without a copy of an uploaded book cannot join the audio.

## Voice chat

| Option | For | Against |
| --- | --- | --- |
| WebRTC mesh, server relays signalling only | No audio infrastructure or cost, low latency, private | Needs STUN, and TURN for strict NATs; upload grows with members (fine to about 5) |
| SFU (LiveKit or similar) | Scales, handles bad networks, recording possible | Another service to run and pay for |
| Audio chunks relayed over `/ws` | Trivial, no NAT problems | TCP stalls, 0.5-2 s lag, no echo control, loads our one server |
| Push-to-talk voice notes in the chat | Already built | Not live |

Recommendation: ship v1 with push-to-talk voice notes and reactions; v2 adds WebRTC mesh capped at 5, with a
hosted TURN server. Echo cancellation comes from `getUserMedia`; duck the narration while anyone is speaking and
advise headphones, or the narrator gets sent back into the room. Live talk is not moderated or recorded: allow
it only between friends, never for under-13s, with mute and leave always one tap.

## Spoilers with mixed positions

- On join the server compares each member's `viewer_chapter` with the room's chapter. A member behind is warned:
  "This jam is at chapter 9, you are at 4. Join and be spoiled, or start from 4?" Starting from the lowest common
  chapter is the default. Joining anyway is an explicit, logged, one-off consent for that session.
- A member ahead is told others are behind. Their reactions and messages carry *their own* chapter and go through
  `seal` per receiver like any chat message.
- Reactions are stamped with the sentence they were made on, so they replay at that sentence.
- Progress counts only for sentences actually played or shown to that member.
- Voice cannot be sealed. Say so in the warning.
- Any AI prompt during a jam is written only from text below the lowest member's chapter, as club prompts are.

## Latency budget

Same-region `/ws` round trip 50-150 ms, mobile 200-400 ms. Page turns within one round trip are imperceptible.
Narration aligned within 300 ms is enough for people reading together; with headphones nobody hears the others'
playback, only their reactions.

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Host disconnects | 30 s grace, then the longest-present member becomes host, paused |
| Member reconnects | `jam_join` again, gets the full `jam_room`; no event replay needed |
| Clip fails or is slow | Show the highlight moving silently, rejoin audio at the next sentence |
| Sarvam credits out (402) | Stop audio, say why, keep page sync |
| WebRTC can't connect | Keep the jam; offer push-to-talk |
| Server restart or second machine | Rooms are lost on restart. More than one machine needs sticky rooms or Redis pub/sub |
| Block during a jam | The blocked pair are not shown to each other; the blocker is offered "leave" |

## Build order

1. Rooms, host page sync, reactions. 2. Shared cast audio with scheduled clips. 3. Voice chat.
Open questions: should a jam be joinable by invite link; maximum room size; whether clubs can schedule one.
