# UX plan: from a pile of features to one smooth, addictive app (Sid, 27 Dec 2026)

**What this is:** every issue we found in the live site, how the most-used apps handle the same moment, the fix for each, six new features, and the simplest interface to hold them.
**Status: proposal for the team.** Nothing here is built yet. Item numbers are for discussion ("let's do 1–17 today").
**Based on:** the live site at `550ccc8` (`saarthak/ideas`), Saarthak's `improvements.md` (75 items, desktop first-time guest; "#n" below means his item n), and my walk as five readers on a phone.

---

## 1. The framework everything hangs on

> **One brain per book, behind a spoiler wall, that decides what each book needs.**

People quit books for five reasons, and every screen and tool answers exactly one of them:

| Why people quit | Pillar | Features we have | Sarvam |
| --- | --- | --- | --- |
| Can't get in (time, eyes, language) | **Reach** | Scan any book, full cast, read-along, translation, set up by voice | Vision, Bulbul, Translate, Saaras |
| Get lost (who's this?) | **Follow** | Who is this, Ask, Book Brain page, old words, argument map | 105b, Prism |
| Lose the pull | **Pull** | Sealed guesses, confusion pins, hot seat, guess duel, suspect board | 105b, Prism |
| Forget after a break | **Keep** | Today, morning line, cliff bookmark, commute pack, streak, feed, reels | 105b, Bulbul |
| Nobody to share it with | **Share** | Community rooms, spoiler-sealed forums, chats, reviews, book club | 105b, Prism |

Engine: **Understand** (Book Brain, `brain.py`) → **Detect** (Prism genre + 11 chapter traits, `traits.py`) → **Decide** (52 rules, max 4 active, each with a "why") → **Protect** (spoiler wall).
Genre doesn't fragment it: the same 8 building blocks are tuned by traits. *A new genre is new settings, not new code.*
Addictive *between* sessions (feed, reels, streaks, guesses); calm *inside* the book.

---

## 2. Why it feels bad today (root causes)

1. **Built for a laptop with a keyboard.** Listen is the L key, pages turn with arrow keys, the desk opens on hover, tools live behind "/". A phone has none of these.
2. **It asks before it gives.** Language questions → 6-step tour → modal → desk hint → "Before you begin". Five layers before the first line. Reels give value in one second.
3. **Every feature announces itself.** ~65 tools, wonder cards, hot-seat offers and floating labels at once. Each is a decision; decisions are friction.
4. **The smart part is invisible or wrong.** The traits engine picks 4 tools, but the UI shows a flat list of 19. Pride and Prejudice gets mystery tools.
5. **Broken trust signals.** "0 readers" everywhere, "author unknown", the same book three times, 8% progress on open, "Demo: Meera".
6. **Choices don't stick.** Pick Hindi, get English. Say "before bed", it's dropped. Enter Pune, the city box is empty.

---

## 3. What five readers hit (phone walk)

| Reader | What they hit |
| --- | --- |
| **First-timer on a phone** (375 px, touch) | Page wider than the screen (`scrollWidth` 441 on 424): `.grain`, horizon and side covers stick out, so text is cut on Today and the onboarding grid / "Skip all of this" are cut. **No Listen button** (only L or the "/" palette, `ReaderPage.tsx:836`) and **no page turn** (arrow keys only, no touch handler in `reader/`). Book opens mid-page, header covers "Begin", tour card covers text, "TAP A NAME" labels float over words. Romance shown Clue tracker / Fair-play check. Kicker caught mid-scramble: "YOUR FIRST TIME WITH A B5PF4". *Works:* the name card is a good bottom sheet. |
| **Hindi speaker** | Chose हिन्दी; next question still English, both "I read in" and "I talk in" preset to English. Our biggest Sarvam strength vanishes after one tap. |
| **Coming back, day 2** | **Today is the best screen:** "You left Meditations in a quiet study · 8% · Step back in · 5/15/30 min". But 8% is counted on open, "Gathering what happened…" sits with no content, "1 BOOKS" with two books listed. |
| **Non-fiction (Meditations)** | Genre fit works (Debate the author, Steelman me, Thinkers' table): the traits story at its best. A stray **"??"** button after every section; Brain lists "A letter arrives from a distant shore" as a place. |
| **Social reader** | Community is a ghost town: "0 READERS · 0 POSTS" on almost every book, "author unknown" for Meditations, Macbeth, Gitanjali, three copies of As A Man Thinketh, public "Scan Page". Empty social proof is worse than none. |

---

## 4. All fixes, in build order

### 🔴 P0: Must fix (blocks people from using it)

**Phone**
1. **No Listen button.** Add a Spotify-style *now-playing bar* (play/pause, who's speaking, speed); tap it for the full player. (#57)
2. **No page turn.** Kindle *tap zones* (right side next, left edge back) + swipe + a "Next page" button at the end of each page. (#58)
3. **Page wider than the phone.** `overflow-x: clip` on the root and shell.
4. **New page opens at the bottom.** Scroll to top on page change. (#59)
5. **Book opens mid-page; header covers "Begin".**

**First minutes**
6. **Four layers of tutorial** before the first line → one tip at the moment it's needed. (#43)
7. **Prompts pile up; wonder card dims page 1** → one prompt per chapter end at most, never on page 1 (PRD 4.2a). (#48, #49)
8. **Wonder card sits on top of chat and desk.** (#50)
9. **Romance gets mystery tools** → subgenre decides: Hot seat, Relationship weather, People you've met. (#44)
10. **Language doesn't follow the reader** → once chosen, questions, voice, Saathi and listen language all use it.
11. **Onboarding Next button jumps; confirmation in the wrong language.** (#3, #4)

**Broken trust**
12. **Shelf is everyone's; "Scan Page"; 3× As A Man Thinketh.** (#28)
13. **Brain page shows 0 people while the reader shows 5.** (#63)
14. **Empty character posts ("…").** (#74)
15. **Streak popover won't close; streak 5 min vs goal 20.** (#18, #19)
16. **Light mode isn't light** → Paper / Sepia from `sid/ui`. (#22)
17. **Security** (found by an automated review of `saarthak/ideas`):
    - `routes_you.py`: sign-in can adopt any guest's data without the guest key. **Critical.**
    - `api-you.ts` and the WebSocket in `api-social.ts`: the guest key travels in URLs.
    - `social/routes.py` `/social/audio/{id}`: no access check.

### 🟠 P1: Smoothness (feel professional)

**Speed and feel**
18. **Skeleton screens** instead of "Gathering what happened…" / "Preparing voices…" (rated fastest-feeling wait in one study).
19. **Instant taps:** heart, seal, pin and post show at once and save in the background, with a rollback if the save fails.

**Navigation**
20. **Desk shows only the 4 tools traits picked**, with each "why"; the rest under "More", grouped by the 5 pillars; descriptions wrap. (#52)
21. **"Hover the right edge" doesn't work on touch** → a button. (#51)
22. **Aa menu in the book** (Kindle-style): text size, font, theme, narration speed 0.8–1.5×. (#27, #62)
23. **Merge Chats into Community** (4 tabs); character chats appear in Chats. (#66)
24. **Book page:** back link, header blur on scroll, horizon curve never covers text on any page. (#17, #38, #39, #40, #73)
25. **Mic button covers Settings.** (#23)
26. **Tour covers the headline and never explains the mic or sign-in.** (#12, #14)

**Polish**
27. **Real authors** (Marcus Aurelius, Shakespeare, Tagore) and real covers. (#35)
28. **Text fixes:** "1 BOOKS", "0-DAY STREAK", "Long" → "Mrs. Long", doubled quotes, "??" button gets an icon and label, no scramble on load. (#20, #53, #55, #71)
29. **Library:** tap side covers, Open above the fold, start on Pride and Prejudice. (#30, #31, #32)
30. **Progress counts on open** (8% without reading) → count what's read.
31. **Characters know the whole page**, not just up to your line → breaks the spoiler promise. (#54)
32. **"Then and your city" ignores the saved city and finds nothing.** (#56)
33. **Rename "Demo: Meera" accounts**; to judges they look staged. (#67)

The rest of Saarthak's 75 (onboarding wording, settings labels, search dead ends, reviews, Brain empty states) stay as in `improvements.md`.

### 🟢 P2: Addictive features borrowed from the biggest apps

34. **Duolingo: read first, sign up later.** One question (language), then the first line plays in the full cast. "Commit to 5 min a day". The 5-minute streak counts; the 20-minute goal is a separate ring; streak freeze (PRD rule 10). Duolingo made one lesson enough to keep the streak and showed the goal separately; the share of daily learners on a 7-day streak rose from about a third to over half.
35. **Spotify: the now-playing bar follows you across the app**, so you keep listening while scrolling the feed. Lock-screen controls (Media Session API).
36. **Kindle / Audible: switch between reading and listening without losing your place**, with the current sentence lit up.
37. **Wattpad: reaction counts on paragraphs** ("6 readers stopped here 👀"). We already have "Comment on this paragraph" on every passage. Hide zeros so it never looks empty.
38. **Fable: spoiler-free chapter rooms and buddy reads** with a friend on the same chapter.
39. **Instagram: story rings only for books you've started.** Double-tap heart (built).
40. **Spotify Wrapped: shareable cards** for "the line that hit you", "I called it" (sealed guess came true), and a finished-book card for stories.
41. **One push a day at *your* time, with the book's own line:** "Darcy just walked in. 7 min left in chapter 3."
42. **Micro-moments:** the envelope cracks open with a sound and a vibration; a small celebration at chapter end.
43. **Empty states that invite:** "No posts yet. Be the first at chapter 1." instead of "0 readers".
44. **Install as an app** (PWA prompt) after the first finished session.

---

## 5. Six new features (from real reader moments)

| # | Feature | The moment | What happens | Pillar | Sarvam |
| --- | --- | --- | --- | --- | --- |
| 45 | **Fell asleep listening** | You drift off mid-chapter | No touch for a while → a soft chime: "still with me?" No answer → audio fades and saves where you were last awake. Morning: "You drifted off as Darcy proposed. Start from there?" | Keep | Bulbul |
| 46 | **Hear it before you start** | Browsing the shelf | Hold a cover → its first line in full-cast voices, like a Spotify preview. Our best demo moment. | Reach | Bulbul, 105b |
| 47 | **Hard-patch rescue** | People quit at one dense chapter, not the book | Stalled 3+ days on a chapter, or Prism rates it heavy → "This one's slow. Listen on your commute, or read it with the guide on?" | Follow | Prism |
| 48 | **Voice notes that wait** | You gasp at a line | Hold the line, say your reaction. Friends hear it only when *they* reach that line. Wattpad comments, spoken, spoiler-safe by design. | Share | Saaras, Dictate |
| 49 | **Characters text you** | After a big chapter | "Lizzy: can you BELIEVE him?? 😤" in Chats. Reply; they only know what you've read. Gives `sarvam-105b-conversations` a real job (defined in `models.py`, never called). | Pull | 105b-conversations |
| 50 | **Hands-busy mode** | Cooking, gym, driving | Voice only: "next", "who's that?", "go back", "slower". No taps. | Reach | Saaras, Bulbul |

---

## 6. The simplest interface: 4 tabs, 1 bar, 2 gestures

**Tabs:** Today · Library · Community · You

**Today = one card:** your book, the last line you read, and ▶. The feed sits underneath.

**In the book, only the page is on screen.** One bottom bar, in the thumb zone:

```
◀   ▶ Listen   Ask   Aa   ▶
```

**Gesture 1, tap a glowing name:** who they are so far; talk to them.

**Gesture 2, hold any line:** one menu replaces about 10 tools:

```
❤️ Keep   🎙 Voice note   💬 Comment   ❓ Ask about this   🌐 Hear it in Hindi   📤 Share card
```

**Chapter end:** exactly one moment (seal a guess, or an envelope opens), then "Stop at the cliff or one more?"

All 65 tools still exist; they reach the reader only at the right time, never all at once.

### The daily loop (Hook model)

| Step | What happens | Built from |
| --- | --- | --- |
| Trigger | One push at their time, with the book's line | Daily nudge, cliff bookmark |
| Action | One tap; audio starts where they stopped | Today "Step back in", full cast |
| Variable reward | At chapter end, one surprise: envelope opens, a character posts, "6 readers stopped here" | Sealed guesses, feed, paragraph comments |
| Investment | Before leaving, seal one guess about tomorrow | Sealed envelope, cliff bookmark |

The book is the hook: the only way to open the envelope is to read on.

### The first 60 seconds

1. Tap a language.
2. A cover fills the screen: "Start listening".
3. The first line plays in the full cast; names glow softly.
4. After page 1: "Tap a glowing name to meet them." (the only tip)
5. End of chapter 1: "Seal a guess: will they meet?" (first investment)
6. Leaving: "Tomorrow 8:40? I'll bring Darcy." (tomorrow's trigger)

---

## 7. Hide, don't delete

- The tour, "The room changes" modal, the desk hint, the wonder card on page 1.
- Community books with 0 readers, "Scan Page" and the duplicates.
- Every tool traits didn't pick → "More", grouped by the 5 pillars.

---

## Sources

- [Duolingo: improving the streak](https://blog.duolingo.com/improving-the-streak)
- [Duolingo: how the streak builds habit](https://blog.duolingo.com/how-duolingo-streak-builds-habit)
- [Lenny's Newsletter: behind Duolingo streaks](https://www.lennysnewsletter.com/p/duolingo-streaks)
- [Onboarding lessons from Duolingo (Medium)](https://medium.com/@kotarina832/building-effective-onboarding-experiences-lessons-from-duolingo-7aa2af536020)
- [Spotify Design: the now-playing bar](https://spotify.design/article/small-but-mighty-weve-rolled-out-changes-to-the-now-playing-bar)
- [Audible: immersion reading](https://help.audible.co.uk/s/article/what-is-immersion-reading)
- [Audible: Whispersync for Voice](https://help.audible.com/s/article/listen-with-whispersync-for-voice)
- [Kindle tap zones (manual)](https://www.manualslib.com/manual/530018/Amazon-Kindle.html?page=7)
- [TechCrunch: Wattpad inline commenting](https://techcrunch.com/2014/02/18/wattpad-offline-access-inline-commenting/)
- [Wattpad: 90% of stories are serialized](https://company.wattpad.com/archives/2016-05-18-almost-90-of-wattpads-250-million-stories-are-serialized-find-out-why)
- [Penguin Random House: Fable and StoryGraph](https://authornews.penguinrandomhouse.com/a-deep-dive-on-new-reader-platforms-fable-and-storygraph/)
- [UX Planet: loading states and skeleton screens](https://uxplanet.org/loading-states-ux-patterns-9e8d2d45fa3c)
- [Spotify: 2025 Wrapped experience](https://newsroom.spotify.com/2025-wrapped-user-experience/)
- [TechRadar: Apple Books recap](https://techradar.com/computing/software/apple-books-just-got-a-spotify-wrapped-style-recap-for-readers-and-it-beats-apple-music-replay)
- [Smashing: golden rules of bottom navigation](https://smashingmagazine.com/2016/11/the-golden-rules-of-mobile-navigation-design)
- [Smashing: designing for one-hand use](https://smashingmagazine.com/2020/02/design-mobile-apps-one-hand-usage/)
- [UX Planet: bottom tab bar best practices](https://uxplanet.org/bottom-tab-bar-navigation-design-best-practices-48d46a3b0c36)
