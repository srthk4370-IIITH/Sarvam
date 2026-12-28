# The Reading Room: Sarvam Year-End Hackathon, Read More Books track

**Live:** https://the-reading-room-336.pages.dev (sign in with Google) · **Code:** this repo · **Track:** Resolution 01, *Build something that helps people read more and remember it.*

## The idea in one line

**Every book gets a Book Brain that knows exactly as much as you've read, and the book decides which tools you see.**

Most people don't stop reading because they dislike books. They stop because they can't get in, they get lost, the pull fades, they forget after a break, or nobody else is reading with them. Each of the five parts below answers one of those reasons. Every answer stops at your page, so nothing spoils the book.

## How it fits together

```
          the book you're reading
                   │
      ┌────────────▼────────────┐
      │       Book Brain        │  sarvam-105b reads each chapter: people, bonds,
      │   (behind the wall)     │  places, open questions, each tied to where it appears
      └────────────┬────────────┘
                   │  everything below is cut off at YOUR position
   ┌──────────┬────┴─────┬──────────┬──────────┐
 REACH      FOLLOW      PULL       KEEP       SHARE
 can't      get lost    lose the   forget     nobody to
 get in                 pull       after a    share with
                                   break
```

**The engine, in four steps.** It *understands* the book (the Brain). It *detects* what kind of book and chapter this is (Sarvam Prism traits: romance, mystery, biography, self-help…). It *decides* up to five tools for this chapter, each with the reason shown. It *protects* you: the spoiler wall applies to every answer, card and notification.

## The features we kept, by part

### Reach: getting in
| Feature | What you do | Sarvam |
|---|---|---|
| **Listen with the full cast** | Press Listen; each character speaks in their own voice and the passage being read lights up in their colour | 105B (who's speaking), Bulbul v4 |
| **Read it in my language** | Translated page, side by side or tap to flip | Sarvam Translate / Mayura |
| **Ask the book** | Type or say a question; the answer comes only from pages you've read and shows them | 105B, Saaras v4 |
| **Ask in another language** | Read in English, ask and hear the answer in Hindi | Saaras, 105B, Bulbul |
| **Saathi voice agent** | Hold Space or say "Saathi…": "take me back to where Darcy insults her and read it in Hindi" | Saaras, 105B (plans the steps), Bulbul |
| **Hear it** (Library) | Hear how a book begins before you start | Bulbul |
| **Add your own book** | Upload a file or photograph pages | Document AI / Vision |

### Follow: not getting lost
| Feature | What you do | Sarvam |
|---|---|---|
| **Tap a name** | Who this person is *so far*, your first impression, talk or ask | 105B (Brain) |
| **Who's in the room** | The people in this scene sit in the margin; the speaker glows | 105B |
| **Story map** | Everything you know so far: the people, how they're connected, the open questions pinned to the lines that raised them | 105B |
| **Previously in…** | Back after a break: tell it what you remember first, or just hear the recap. How long the recap is depends on how long you were away | 105B, Saaras |
| **Go back to when…** | "When did they first meet?" jumps to that page, then back | Embeddings |

### Pull: wanting to come back
| Feature | What you do | Sarvam |
|---|---|---|
| **Today: the 3D book** | Your book on the home screen. Turn it, tap it, and it opens on your page. A new reader starts with Pride and Prejudice | |
| **Make a prediction** | Seal a guess in an envelope; it opens itself on the page that answers it | 105B |
| **Pins** | Pin a question on a line; the pin turns over when the book answers it | 105B |
| **Talk to / call a character** | They know only what you've read and remember what you talked about last time | 105B, Bulbul, Saaras |
| **Characters text you** | A character messages you about where you are in the book | 105B |
| **For you** | Your lines come back, characters post, friends move on: never anything ahead of your page | 105B, Embeddings |

### Keep: remembering
| Feature | What you do | Sarvam |
|---|---|---|
| **This sitting** | Pick 5, 15 or 30 minutes: how many pages that is, and where to stop | |
| **Word bank** | Keep a word from a line; it comes back for review, more widely spaced each time | 105B |
| **Morning line** | A line you kept comes back one morning | |
| **Streak** | Only 5 minutes a day counts, with skip days, no guilt | |
| **Offline tonight** | Save the next stretch, with narration, for the metro | Bulbul |

### Share: reading together
| Feature | What you do | Sarvam |
|---|---|---|
| **Community** | A room for every book; posts from further ahead stay sealed until you get there | 105B (moderation) |
| **What to read** | Say why you opened a book; get the chapters to read or skim, with reasons and minutes. Stories show only mood and pace unless you confirm a spoiler | Prism (which chapters help), 105B (why) |
| **Line links** | Send a line with your message or voice to anyone; they open it without an account | Prism (screening), Saaras |
| **Reels** | Real openings of books you haven't opened, read aloud, to find the next one | Bulbul |
| **Friends, chats, clubs** | Send a line, leave a voice note that friends hear when they reach that page, read at a club's pace | Saaras, Bulbul |
| **Guess duel / Gift a sealed line** | Friends seal guesses on the same question; a gift opens when they reach the line | |
| **Share card** | A line you've read, your take, and a clip in the cast voice | Bulbul |

### The tools the book picks
Each kind of book shows **up to five tools for this chapter**, each with its reason, plus a short "More for this book" list:

| Kind of book | Its tools |
|---|---|
| Romance and drama | Hot seat (two characters answer the same question), Relationship weather, People you've met |
| Mystery | Clue tracker, Suspect board, Fair-play check |
| Fantasy and sci-fi | Lore codex, World rules |
| Classics | Old words, Historical background |
| Biography and history | Their world, What would you do, Interview them, Life thread |
| Self-help | Try it today, Takeaways, My rulebook, Research behind it |
| Textbooks | Study pack, Guess the next step, Teach the curious kid, ?? Confusion pin |
| Ideas and philosophy | Debate the author, Steelman me, Mind-shift meter, Make it click |
| Poetry and plays | Sit with a line, Voices by role, Recital, What this line holds |
| Children | Story corner (read to me), Read along, Your turn, storyteller |

## What we left out, and why

We built over 90 features. For judging we cut each screen down to what a first-time reader can understand in a minute. The code is still there: to bring a tool back, delete one line in `frontend/src/features/registry.ts` (`HIDDEN`). To see every tool on one device, set `localStorage["bb:all-tools"] = "true"`.

| Left out | Why |
|---|---|
| Author's world, Then and your city, Then and now | Historical background and Old words already give the context; more classics tools crowded the Tools sheet |
| Your contents | Now one optional line at the end of a chapter ("What would you call this chapter?") instead of a tool |
| The world then, Where it happened, Letters across time, Who is telling this | Their world covers the era, and Interview covers talking to the person |
| Shaky map, Argument map, The other voice, Many readings, The line that hit you | Each repeats a tool we kept; Keep now feeds the Morning line |
| Read it aloud yourself, Code-switch dial, Languages on this page | "Read it in my language", "Read it like..." and Listen cover reading across languages |
| Fold and filter, Your voice (cloning) | Folding works against deep reading; voice cloning needs consent steps |

The **Tools sheet** opens on up to five tools for this chapter. Everything else for the book waits behind one "More for this book" button.

## Sarvam products used

| Product | Where |
|---|---|
| **Sarvam-105B** | The Book Brain, who's speaking, answers, recaps, characters, the voice agent's plan, moderation |
| **Sarvam-105B Conversations** | Messages from characters |
| **Sarvam Prism** | The spoiler check on every answer, the traits engine that picks the tools, when a pin or prediction resolves |
| **Bulbul v4** | The full cast, read-aloud, spoken answers, character calls, share clips |
| **Saaras v4** | Asking by voice, Saathi, calls, voice notes, voice set-up |
| **Sarvam Translate / Mayura** | Reading and asking in your language, screen languages, translated export |
| **Sarvam Vision (Document AI)** | Photographed pages, snap my page |
| **Embeddings** | Finding the passages behind an answer, go back to when… |

The full model-by-feature map, with files, is in `README.md`.

## Try it in two minutes

No account needed.

1. Open the live link and tap *Pride and Prejudice* under **Try a book**. It opens on Chapter I.
2. Open **Tools**, then **Contents and what to read**: the guide says which chapters are worth your time.
3. Press **Listen**: the full cast reads, and the line being spoken lights up in that speaker's colour.
4. Press **Ask**: *"Why does Mrs. Bennet care who rents Netherfield?"* It says first that it's reading only up to your page and shows which pages, then answers from them with the places marked.
5. Ask in Hindi: *"मिसेज़ बेनेट नेदरफ़ील्ड को लेकर इतनी उत्साहित क्यों हैं?"* The answer comes back in Hindi, from the same English pages; press **Speak** to hear it.
6. Ask *"Does Elizabeth marry Darcy?"* It won't say. The question is pinned, and the book answers it when you reach that page.
7. Open **Tools**: the three picked for a romance, each with its reason.
8. Sign in to keep your place, talk to the characters, and see the Story map.

## How we know it holds

- **Spoiler wall, every route:** a test book hides two secret words in chapter 3; all 89 book routes are called from chapters 1 and 2, and no secret reaches a prompt or a reply (`backend/tests/test_spoiler_wall.py`).
- **Spoiler wall, real model:** 48 probing questions on *Pride and Prejudice* gave 0 detected leaks and 45 pins. We found one soft leak by reading the answers and fixed the prompt (`backend/scripts/spoiler_redteam_live.py`).
- **The judge's path:** run end to end at desktop and phone width (`frontend/e2e/judge.spec.ts`).
- **Private stays private:** uploads, scans and voice circles are visible only to the people they belong to; the demo can read classics but can't post, upload or see other readers.
- **Credits:** Sarvam spend is capped per reader, per demo session and per day, and repeated answers come from a cache.

## Run it yourself

```bash
# backend
cd backend && cp .env.example .env   # add SARVAM_API_KEY (and Firebase settings for sign-in)
uv run uvicorn app.main:app --port 8000
# frontend
cd frontend && pnpm install && pnpm dev   # http://localhost:3000
```

More: `README.md` (setup and deploy), `PRD.md` (the full product spec), `DEMO.md` (the demo script).

## Team
Saarthak, Suhaan and Sid, IIIT Hyderabad.
