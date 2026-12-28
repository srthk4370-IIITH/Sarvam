# Run and use The Reading Room

Part 1 gets it running on your machine. Part 2 explains how to use each feature.

---

## Part 1: Run it

### What you need
- Python 3.11 and [uv](https://docs.astral.sh/uv/)
- Node 20 or newer (pnpm comes through `npx`)
- A Sarvam API key
- Optional: a Firebase web app, for real sign-in. You can skip it and use "Try a book".

### 1. Start the backend
```bash
cd backend
cp .env.example .env
```
Open `backend/.env` and set:
- `SARVAM_API_KEY=` your key. It stays on the server.
- `ALLOW_DEV_USER=1`, only on your own machine, so you can add the first book in step 3.

Then start it:
```bash
uv sync
uv run uvicorn app.main:app --port 8000
```
Check that it's up at http://localhost:8000/health.

### 2. Start the frontend (in a second terminal)
```bash
cd frontend
cp .env.example .env.local
npx -y pnpm@9 install
npx -y pnpm@9 dev
```
Open http://localhost:3000.

- `VITE_API_URL` defaults to `http://localhost:8000`.
- For Google or email sign-in, fill the `VITE_FIREBASE_*` values in `frontend/.env.local`, and set `FIREBASE_PROJECT_ID` in `backend/.env`.
- Without Firebase, the sign-in buttons stay off, but **Try a book** works.

### 3. Add Pride and Prejudice (first run only)
A new server has no books, and the no-account demo opens Pride and Prejudice. From the repo root:
```bash
curl -s -H "X-User: dev_setup" -F file=@samples/pride-and-prejudice.txt http://localhost:8000/books
```
Copy the `"id"` from the reply, then make the book open to everyone:
```bash
cd backend
uv run python scripts/check_book_access.py --make-public <the id>
```
Other sample books are in `samples/`: Macbeth, Meditations, Gitanjali, Franklin's autobiography, and a scanned page.

### 4. Warm the demo (optional, recommended before showing it)
```bash
cd backend
uv run python scripts/warm_demo.py
```
It pre-makes the full-cast audio for the first 3 pages and answers to the demo questions, so nothing waits on a slow first call. It also prints which voice each character got. Running it again costs nothing.

### 5. Check it works
```bash
cd backend
uv run pytest -q
```
```bash
cd frontend
npx -y pnpm@9 e2e
```
- `uv run pytest -q` runs the backend tests. It needs no servers.
- `pnpm e2e` runs the judge's path in Chrome at desktop and phone width. Both servers must be running.

### Settings you may want (`backend/.env`)
| Setting | What it does |
| --- | --- |
| `JUDGE_DEMO=0` | Turns off "Try a book" |
| `DEMO_PER_IP_HOURLY` | Demo sessions one address can start per hour (default 6). Raise it on shared Wi-Fi. |
| `SARVAM_READER_HOURLY`, `SARVAM_READER_DAILY` | How much Sarvam use one reader gets. Over the limit, they see a clear message instead of an error. |
| `SARVAM_DAILY_BUDGET` | A spending cap for the whole server per day |
| `MEDIA_TOKEN_SECRET` | Set it on a real server, so restarts don't end demo sessions |

---

## Part 2: Use it

### Getting in
- **Try a book:** on the sign-in screen, under Continue with Google. Three books open without an account: Pride and Prejudice, Franklin's Autobiography and Gitanjali. You can read, listen, ask 10 questions, translate a page, and use Historical background, Old words and What to read. Nothing about the visitor is kept on the server; the place in the book moves to the account on sign-in.
  - It opens Pride and Prejudice for 6 hours. You can read, listen and ask.
  - You can't post, add books, or see other readers.
  - The **No account · Sign in** pill (top right on phones) takes you to sign-in.
- **Sign in:** Continue with Google, or email and password. Signing in keeps your place, notes and progress across devices.

### The four tabs
| Tab | What's there |
| --- | --- |
| **Today** | Your book as a 3D book: turn it, tap it, and it opens on your page. Below it: For you, Friends, Reels, and the Morning line. |
| **Library** | Your shelf, free classics, **Add a book**, and **Hear it** on a book page to hear how it begins |
| **Community** | A room for every book, posts, friends and chats. You need an account; it's hidden in the demo. |
| **You** | Your profile, streak, words, history and settings |

### Reading
The bar at the bottom of the reader:

| Button | What it does |
| --- | --- |
| **‹ ›** | Previous and next page. You can also tap the right or left edge, or press the arrow keys. |
| **Listen** | Reads the page with the full cast: a narrator and a different voice for each character. The line being read lights up in the speaker's colour, and the page turns by itself. Press again to pause. |
| **Ask** | Opens the ask box. Type a question, or type a tool's name to open it (for example "This sitting"). |
| **Tools** | Up to five tools picked for this chapter, each with its reason. **More for this book** shows the rest. |
| **Aa** | Theme (Night, Cream page, Sepia), text size, and which prompts you see |

**Keyboard in the reader:**
- ← → turn pages.
- **L** listen. **A** ask. **T** talk to a character.
- **E** make a prediction. **B** Story map. **M** room sound on or off.

**Hear this chapter with the full cast**, at the start of a chapter, does the same as Listen.

### Asking the book
1. Press **Ask** and type a question, for example *"Why does Mrs. Bennet care who rents Netherfield?"*
2. While it thinks, it shows where your reading stops ("Reading only up to Chapter I, page 1. Nothing past it.") and the pages it's reading.
3. The answer comes with chips like **ch 1 · p 1**. Tap one to see the line it came from.

More ways to ask:
- **Choose how much help:** Nudge (a hint), Help (points to the passage, then answers) or Explain (a straight answer).
- **Ask in your language:** type or say the question in Hindi, Telugu, Tamil, Kannada, Bengali, Gujarati or Punjabi. The answer comes back in that language, from the same pages, read aloud in that language's voice.
- **Ask by voice:** press the mic in the ask box.
- **Ask about what's ahead,** for example *"Does Elizabeth marry Darcy?"* It won't tell you. The question is pinned, and the book answers it when you reach that page.

### People and the story so far
- **Tap a name** in the text: who this person is *so far*, their bonds, your first impression. From the card you can **Talk to** them or ask about them. Close it with ✕, Escape, or a tap outside.
- **In the room:** the people in this scene sit in the margin, and the speaker glows. Tap one to talk.
- **Story map:** tap **so far: N people · N places · N open questions** under the bar, or press **B**. It shows everyone you've met, how they're connected, and the open questions pinned to the lines that raised them.
- **Previously in…:** when you come back after a break, you can tell it what you remember first, or just hear the recap. The longer you were away, the longer the recap.

### Talking to characters
- **Talk:** tap a person in the margin, choose **Talk to** on their card, or press **T**.
  - They know only what you've read and won't spoil what's ahead.
  - They remember your last conversation.
- **Call:** inside a conversation, press **Call** (the phone button) to talk out loud. Hold Space to speak.
- **Characters text you:** now and then a character messages you about where you are in the book (*"Elizabeth texted you"*).

### Hold a line
Press and hold a line, or select some text, to open **This line**:
- **Keep:** save the line. Kept lines come back later as the Morning line or in For you.
- **Keep this word:** add it to your Word bank. It comes back for review, more widely spaced each time.
- **Ask about this**, **I'm lost here**, **What's going on here**
- **Hear it read**, **Hear it in Hindi**
- **Make a prediction here:** seal a guess in an envelope. It opens itself on the page that answers it.
- **Pin a question:** the pin turns over when the book answers it.
- **Voice note**, **Comment**, **Share card**, **Send:** these need an account.

### The voice agent (Saathi)
Hold the round mic button at the bottom right, or hold **Space**, and say what you want. Saathi can chain steps, for example:
> "Take me back to where Darcy insults her and read it in Hindi."

**Hands-free** keeps it listening, so you can say "next", "go back", "who's that", "slower", "faster" or "pause" without touching anything.

### Tools picked for the book
Open **Tools** in the reader. Up to five tools for this chapter come first; the rest are under **More for this book**.

| Kind of book | Tools you'll see |
| --- | --- |
| Romance and drama (Pride and Prejudice) | **Hot seat** (two characters answer the same question), **Relationship weather**, **People you've met** |
| Mystery | Clue tracker, Suspect board, Fair-play check |
| Fantasy and sci-fi | Lore codex, World rules |
| Classics | Old words, Historical background |
| Biography and history | Their world, What would you do, Interview them, Life thread |
| Self-help | Try it today, Takeaways, My rulebook, Research behind it |
| Textbooks | Study pack, Guess the next step, Teach the curious kid, Confusion pin |
| Ideas and philosophy | Debate the author, Steelman me, Mind-shift meter, Make it click |
| Poetry and plays | Sit with a line, Voices by role, Recital, What this line holds |
| Children | Story corner, Read along, Your turn |

Every tool, these included, also opens by typing its name in the **Ask** box:
- **Read it in my language:** the page translated, either flipped or **Side by side**.
- **This sitting:** pick **5 min**, **15 min** or **30 min** to see how many pages that is and where to stop.
- **Rewind to a moment:** "when did they first meet?" jumps to that page, then back.
- **Snap my page:** photograph the page of your paper copy, and the app moves to the same place.
- **Word bank:** the words you kept, due for review.

### Keeping the habit
- **Streak** (You): 5 minutes a day counts, with skip days.
- **Morning line** (Today): a line you kept comes back one morning.
- **Offline tonight** (You): save the next stretch, with narration, for the metro.

### Your own books (account needed)
**Library → Add a book.**
- You can upload a PDF, EPUB or TXT, or photos of printed pages (JPG, PNG or a ZIP). Sarvam Vision reads scanned pages.
- Your uploads are private to you.

### Reading with others (account needed)
- **Community:** every book has a room. Posts from readers further ahead stay sealed until you reach that point.
- **Friends and chats:** add a friend from Today → Friends → **Invite a friend**, then send lines or chat.
- **Voice notes that wait:** leave a voice note on a line; a friend hears it when they reach that page.
- **Guess duel:** you and a friend seal guesses on the same question.
- **Gift a sealed line:** a line that opens when your friend reaches it.
- **Share card:** a line, your take, and a clip in the cast's voice.

### If something goes wrong
| You see | What it means |
| --- | --- |
| "That needs an account." | You're in the demo. Sign in to post, add books or keep your place. |
| "You've used a lot of the book's voice and AI today…" | You hit the per-reader Sarvam limit. Wait an hour, or raise the `SARVAM_READER_*` settings. |
| "The demo has used today's AI share…" | The demo's limit is used up. Sign in, or raise `SARVAM_DEMO_*`. |
| "Sarvam credits have run out." | The API key is out of credits. Top up the Sarvam account. |
| "The demo has ended." | Demo sessions last 6 hours. Open one under Try a book again. |
| The demo opens on an empty Today | Pride and Prejudice isn't on this server yet. Do Part 1, step 3. |
