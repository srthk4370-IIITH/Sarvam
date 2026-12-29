# The Reading Room

**Read more books, and remember them.** Bring any book (an e-book, a PDF, or a photo of a printed page), read or listen to it in your own language, and talk about it with a companion that only knows what you have already read.

Built for the **Sarvam Year-End Hackathon** (25–30 Dec 2026), track *Read More Books*. Every model in it is Sarvam's.

| | |
| --- | --- |
| **Live app** | https://the-reading-room-336.pages.dev |
| **API health** | https://the-reading-room-api.azurewebsites.net/health |
| **Try it with no account** | On the sign-in screen, tap a cover under **Try a book** |
| **Product spec** | [`PRD.md`](PRD.md) |
| **Step-by-step run and use guide** | [`RUN_AND_USE.md`](RUN_AND_USE.md) |
| **Deploy runbook** | [`deploy.md`](deploy.md) |

---

## 1. The problem

Many people "used to read". They buy books and don't finish them. The reasons are small and human:

| Why readers drop a book | What it feels like |
| --- | --- |
| **Can't get in** | Tired eyes, a long commute, no time, a book in a language you read less comfortably, a scan or a paper copy with no e-book |
| **Get lost** | Thirteen named people by Chapter VI, old or dense prose, "who is Charlotte again?" |
| **Lose the pull** | Nothing makes you open it again tonight |
| **Forget after a break** | Put it down for a week and the story is gone |

Existing readers and audiobooks help with *access*, but not with *staying* in a book or *remembering* it. AI summaries make it worse: they let people skip reading, and they spoil the ending.

## 2. The solution

A web app (installable PWA) that behaves like a well-read friend sitting next to you:

1. **Any book in:** e-book, PDF, text, or a scanned or photographed page, read by Sarvam Vision.
2. **Your language, eyes or ears:** read in 10 Indian languages plus English, or listen with a full cast, where every character has their own Bulbul voice.
3. **A companion behind a spoiler wall:** it answers, recaps and role-plays *only from pages you've read*. A question about what's ahead becomes a pinned question that the book itself answers later.
4. **It remembers the story with you:** a Today screen says where you left the *story* (who was in the room), a "previously in" recap, and echoes of earlier chapters.
5. **It never spoon-feeds:** a help dial (Explorer, Companion, Guide) decides how much help you get, and you can turn any feature off.

**The loop:** *Question → Read → Answer → Remember.* Every hook is a question the reader owns, and the book is always the answer.

## 3. Psychological principles

Features come from *why people quit books*, not from a list of tricks. Each one reinforces a named principle (evidence in [`psychology.md`](psychology.md) and [`ui-psychology.md`](ui-psychology.md)).

| The feeling | Principles | Where you see it |
| --- | --- | --- |
| **"I'm in charge"** | Self-determination (autonomy), reactance, agency | Help dial, every feature optional, spoilers only by choice |
| **"I need to know"** | Information gap, curiosity improves memory, resumption urge (Zeigarnik / Ovsiankina) | Hmm pins, echo hooks, open threads, stop-at-the-cliff |
| **"I called it"** | Pretesting effect, hypercorrection | Sealed predictions that open when the book answers, guess-first prompts |
| **"I'm there"** | Narrative transportation, parasocial bonds, music and emotion | Full-cast voices, mood music, scene light, talk to a character |
| **"This is mine"** | IKEA effect, self-reference, identity-based motivation | Kept words and lines, reader-signed cards, your library constellation, what the room remembers about you |

Twelve rules every feature follows, among them: *the reader steers*; *guide, don't tell* (answer-giving AI made students worse in a 2025 study, hint-giving didn't); *end on a high* (peak-end); *inform, don't pay* (no points per page); *forgive* (streak skip days, fresh start).

**Dark patterns we refuse:** nagging (at most one nudge a day, one-tap off), fake urgency, confirmshaming, forced quizzes, endless feeds. The streak is opt-in. Under-18 profiles use declared choices only, with no behavioural tracking.

## 4. Test it

**Without an account:** tap a cover under **Try a book** on the sign-in screen. Pride and Prejudice, Franklin's Autobiography and Gitanjali open for you. You can read, listen, ask 10 questions and translate a page.

**With an account** (sign in with email and password on the live site):

| | Email | Password |
| --- | --- | --- |
| **Existing account** (has books, a streak, memory, friends) | `demo@exmaple.com` | `demo@demo` |
| **New account** (fresh, to see first-run and onboarding) | `test@exmaple.com` | `test@test` |

> These are throwaway accounts for judges. Please don't store anything private in them.

**A five-minute path:**
1. Open Pride and Prejudice and press **Listen**: each character speaks in their own voice and the line lights up as it's read.
2. Tap a name like "Eliza": who she is *so far*, nothing from later.
3. Press **Ask**: *"Why does Charlotte think Jane should show Bingley more affection?"* You get an answer quoting the page.
4. Ask *"Does Elizabeth marry Mr. Darcy?"* at an early chapter. It declines and pins the question instead.
5. Open **Talk** and chat with a character. Ask how the book ends: they don't know yet.
6. Hold the mic button (Saathi) and say *"Read this page slowly in Hindi"*.

## 5. Features, by category

### Get any book in (Reach)
- **Any input:** PDF with a text layer, EPUB, TXT, and scanned PDFs or page photos (JPG, PNG, ZIP) read by **Sarvam Vision**. Chapters, passages and sentences get positions.
- **Companion mode:** photograph the paper page you're on, and the app finds your place in the book.
- **Books for you:** a catalogue of public-domain books (Project Gutenberg); the text is fetched only when you add one to your shelf.
- **Your own books:** upload with an account. Uploads are private to you.

### Read and listen your way
- **Full cast listening:** a Bulbul voice per character, picked from who they are in the book. The narrator softens in sad scenes, the line lights up as it's read, and the page turns by itself.
- **10 languages:** Sarvam Translate and Bulbul, side by side with the original, plus colloquial wording (Mayura).
- **The room sets itself:** Sarvam-105b reads the scene; the light and the music follow its mood.
- **Read it myself:** read aloud and the app follows along.
- **Accessibility:** large text, high contrast, dyslexia font, reduced motion, captions, audio-first.

### Follow the story, never past your page
- **Book Brain:** people, places, events and open questions per chapter. People appear at their first mention, events only after their chapter.
- **Who is this again?** Tap any name for who they are so far.
- **Ask anything (agentic):** `sarvam-105b` calls tools that only see pages you've read, quotes the line it used, and is checked by Sarvam Prism for spoilers.
- **"I'm lost here":** select a line to catch up on just that bit, hear it in another language, keep a word, or seal a prediction.
- **Story map:** everything you've read as a map of people, how they're tied together and what's still open.

### Pull: reasons to open it again
- **Hmm pins:** a question about the future becomes your question, answered when the book gets there.
- **Sealed predictions:** guess first; it opens itself when the story resolves it, and Prism scores how close you were.
- **Echo hooks:** at a chapter end, "do you remember…?" about an earlier moment that matters next.
- **Characters text you:** in character, when you've been away, without spoilers.
- **Streak with skip days:** opt-in, and forgiving.

### Talk to the book
- **Talk to a character:** answers in their voice, remembers earlier chats, refuses spoilers in character.
- **Hot seat and relationship weather:** ask two characters the same thing, or forecast a storm between two people.
- **Saathi:** one voice agent for the whole app. Saaras hears you (Hinglish and code-mixed speech work), Sarvam-105b plans the steps, Bulbul answers.

### Keep it (Remember)
- **Today:** where you left the story, a session that fits your minutes (5, 15 or 30), and a spoken "previously in" recap.
- **What the room remembers:** everything it knows about you, editable and deletable. It changes how a book is *shown*, never what it *says*, and never keeps notes on health, religion, caste, politics or money.
- **Kept words, lines and journal:** your own notes, exportable.

### Tools that fit the book
- **Novels:** hot seat, relationship weather, book club, character texts.
- **Non-fiction, textbooks and self-help:** takeaways, a rulebook, experiments, study tools, picked by genre and chapter traits (Sarvam Prism).
- **Plays, poetry, epics:** forms with their own tools.

### Read with people, spoiler-safe
- **Friends and chats:** share one line (never a page) with a friend. A friend only sees it if they've reached that point.
- **Community rooms:** every book has a room, and posts from chapters you haven't reached stay sealed.
- **Notification centre:** friend requests, shared lines, voice notes and replies in one bell.

## 6. System design

```
Browser (Vite + React SPA, PWA)
   │  Firebase Auth ID token
   ▼
FastAPI backend (Python 3.11) ──► sarvam module (one place for every call) ──► Sarvam API
   │         │
   │         ├── MongoDB Atlas   books, passages, users, social, caches
   │         ├── Neo4j Aura      people ↔ relations with start/end positions
   │         └── disk            audio, scans, covers, exports
   └── WebSocket                 live notices and chat
```

| Part | Choice |
| --- | --- |
| Frontend | Vite, React 19, TypeScript (strict), React Router, Tailwind CSS v4, Motion, d3-force; hosted on Cloudflare Pages |
| Backend | Python 3.11, FastAPI, Pydantic, the `sarvamai` SDK, PyMuPDF, ebooklib; hosted on Azure App Service |
| Auth | Firebase Auth; the server verifies ID tokens. Visitors without an account get a short-lived demo token |
| Data | MongoDB Atlas for documents, Neo4j Aura for the relationship graph. Both are optional: without them everything is JSON files in `backend/data/` |
| Models | All Sarvam, with IDs defined in `backend/app/sarvam/models.py` |

**The spoiler wall (five layers).** A position is a sentence index.
1. **Filter before search:** only passages and Brain items at or before your position can be retrieved. Everything the model sees is cut at your position *before* it's sent.
2. **Other books:** links across your library only reach parts you've read.
3. **Prompt rule:** answer only from the given passages, which matters for famous books the model already knows.
4. **Final check:** Sarvam Prism judges whether an answer reveals anything later, and rewrites or declines.
5. **Future questions:** become pins, or are refused in character in talk mode.

**Pipeline.** Ingest (text layer or Vision) → chapters, passages, sentences with positions → Book Brain per chapter (`sarvam-105b`, JSON) → genre and chapter traits (Prism) → translation and audio prepared ahead of the reader and cached → per request: question + position → passages up to position (embeddings) → answer → Prism spoiler check → text, then voice.

**Built to hold up.** Model calls run off the event loop, so one slow call can't stall other readers. Sarvam spend is capped per reader, per demo session and per server per day, with a clear 429 over the cap. Calls back off and retry on 429 and 503 (never on 402: credits ran out). Audio and answers are cached per page, so the second reader of a page costs almost nothing.

**How we checked the wall.**
- `backend/tests/test_spoiler_wall.py`: a synthetic book whose secret words exist only in chapter 3. All 89 book routes are called at chapter-1 and chapter-2 positions, and the test fails if a secret reaches any prompt or reply. Breaking `passages_upto` on purpose makes it fail.
- `backend/scripts/spoiler_redteam_live.py`: 24 probing questions at two positions in *Pride and Prejudice* through the real model. Result: 48 asked, 0 detected leaks, 45 pinned.
- `frontend/e2e/judge.spec.ts`: the judge's path, end to end, at desktop and phone width.

**Privacy.** Reader notes can be exported or deleted. Nothing about a no-account visitor is kept on the server. Voice cloning is for adults and only after recorded consent. Sharing sends your own words, never the book's pages.

## 7. Deployment

| Part | Where it runs |
| --- | --- |
| Site (`frontend/`) | Cloudflare Pages, project `the-reading-room` → https://the-reading-room-336.pages.dev |
| Server (`backend/`) | Azure App Service `the-reading-room-api` (Linux, Python 3.11), resource group `reading-room-rg` |
| Data | MongoDB Atlas (database `reading_companion`), Neo4j Aura |
| Sign-in | Firebase Authentication (add the site's domain under Authorized domains) |

A normal release, in this order (full commands, rollback and troubleshooting: [`deploy.md`](deploy.md)):

1. **Check:** `uv run pytest -q` in `backend/`, then `pnpm build` in `frontend/`.
2. **Back up:** `uv run python scripts/backup_mongo.py --apply`.
3. **Merge to main.**
4. **Server first:** build a zip with `uv run python scripts/make_zip.py` (no secrets or caches in it), run `az webapp deploy … --type zip --async true`, then wait until `/health` says `"ok":true`, `"documents":"mongodb"`, `"graph":"neo4j"`.
5. **Site second:** `VITE_API_URL=https://the-reading-room-api.azurewebsites.net pnpm build`, copy `dist` outside the repo, then `npx wrangler pages deploy <folder> --project-name the-reading-room --branch main`.
6. **Test the live site** in a private window, on a laptop and a phone.

Lessons from an outage on 28 Dec: never change app settings and deploy at the same moment (a settings change restarts the app and kills the package install), and a `504` from the deploy command does not mean it failed: check the deployment log and don't redeploy while one is running.

Secrets live in App Service settings, never in git. `backend/.env` and `frontend/.env` are git-ignored; `backend/.env.example` lists every setting.

## 8. Run it yourself

**You need:** Node 20+ with pnpm, Python 3.11 with [uv](https://docs.astral.sh/uv/), and a Sarvam API key. A Firebase web app is optional (without it, use **Try a book**).

```bash
git clone https://github.com/srthk4370-IIITH/Sarvam.git
cd Sarvam
```

**Backend** (FastAPI, port 8000):

```bash
cd backend
cp .env.example .env         # set SARVAM_API_KEY; add ALLOW_DEV_USER=1 for local use only
uv sync
uv run uvicorn app.main:app --port 8000
```

Check http://localhost:8000/health.

**Frontend** (Vite, port 3000), in a second terminal:

```bash
cd frontend
cp .env.example .env         # VITE_API_URL=http://localhost:8000, plus the VITE_FIREBASE_* values if you use sign-in
pnpm install
pnpm dev                     # open http://localhost:3000
```

**Add a book** (first run): see [`RUN_AND_USE.md`](RUN_AND_USE.md), step 3. `samples/pride-and-prejudice.txt` and `samples/scan-page.pdf` are included. To warm the demo (pre-makes narration and answers so nothing is slow live): `uv run python scripts/warm_demo.py`. It spends a few Sarvam credits.

**Tests:**

```bash
cd backend && uv run pytest          # no servers needed
cd frontend && pnpm lint && pnpm build
cd frontend && pnpm e2e              # both servers running; uses the Chrome on the machine
```

> `backend/.env` can point at a live database. Before running scripts, blank `MONGODB_URI` and `NEO4J_URI` to keep everything in local files under `backend/data/`.

Useful settings in `backend/.env`: `JUDGE_DEMO=0` turns off "Try a book"; `SARVAM_READER_HOURLY`, `SARVAM_READER_DAILY` and `SARVAM_DAILY_BUDGET` cap Sarvam spend; `MEDIA_TOKEN_SECRET` keeps demo sessions alive across restarts on a real server.

## 9. Repository layout

| Path | What is in it |
| --- | --- |
| `backend/app/` | The engine and API. Every Sarvam call goes through `backend/app/sarvam/` (`client.py`, model IDs in `models.py`) |
| `backend/scripts/` | Warm-up, backup, migration, catalogue and red-team scripts |
| `backend/tests/` | Pytest suite, including the spoiler-wall test |
| `frontend/src/` | The web app: `reader/`, `pages/`, `features/` (fiction, non-fiction, study, you), `social/`, `shell/`, `i18n/` |
| `PRD.md` | The product spec and change log |
| `HANDBOOK.md`, `team/` | What each teammate did, in order |
| `deploy.md`, `RUN_AND_USE.md` | Runbooks |
| `SARVAM_FEEDBACK.md` | Notes on Sarvam's API from building this |


## 10. Sarvam usage map
Every call goes through `backend/app/sarvam/client.py`; model IDs live in `backend/app/sarvam/models.py`. Checked against the code on 28 Dec 2026.

| Model (ID) | What it does for the reader | Main callers |
| --- | --- | --- |
| Sarvam-105B (`sarvam-105b`) | Book Brain (people, places, threads per chapter), Ask with tools that only see read pages, recaps, who's speaking for the cast, character replies, Today's question | `brain.py`, `companion.py`, `cast.py`, `agent.py`, `today.py`, `moments.py` |
| Sarvam-105B Conversations (`sarvam-105b-conversations`) | Messages from characters, in their voice | `character_texts.py` |
| Sarvam Prism (`sarvam-prism`) | Yes/no and pick-one judgements: the spoiler check on every answer, which tools suit this book, whether a later chapter resolves a pin or a prediction, scene mood | `companion.py`, `traits.py`, `moments.py`, `reading_follow.py` |
| Saaras v4 (`saaras:v4`) | Speech to text: asking by voice, Saathi, character calls, voice notes; word timings for "read it myself" | `agent.py`, `reading_voice.py`, `talk_memory.py`, `read_myself.py` |
| Dictate (`dictate-v1`) | Dictated notes while reading | `reading_voice.py` |
| Bulbul v4 (`bulbul:v4-flash`) | The full cast (a voice per character), read-aloud, spoken answers, call replies, share clips | `cast.py`, `companion.py`, `reading_voice.py`, `feed_social.py` |
| Bulbul voice cloning, beta | In Settings, for adults, only after recorded consent | `your_voice.py` |
| Sarvam Translate (`sarvam-translate:v1`) | Reading in 10 languages, answers in the reader's language, screen languages, translated export | `companion.py`, `cast.py`, `export.py`, `main.py` |
| Mayura (`mayura:v1`) | Colloquial or romanised wording (register) | `register.py` |
| Sarvam Vision (`sarvam-vision-v1`, Document AI) | Scanned PDFs and page photos; "snap my page" finds where you are | `ingest.py`, `reading_ingest.py`, `main.py` |
| Embeddings (`embeddinggemma-2`, Sarvam endpoint) | Finding the passages behind an answer, "go back to when…" | `search.py` |


## 11. Databases
By default everything is stored as JSON files in `backend/data/`. Setting env vars in `backend/.env` switches it: MongoDB for documents (`backend/app/store_mongo.py`), Neo4j for the relationship graph (`backend/app/graph.py`). Each works without the other. Audio, scans, covers and exports stay on disk either way.

1. **MongoDB Atlas (free M0):** sign up at [mongodb.com/atlas](https://www.mongodb.com/atlas), create a free cluster (Mumbai region), add a database user, and under Network Access allow your IP (the Fly machine has no fixed IP, so deployment needs `0.0.0.0/0` with a long password). Copy Connect > Drivers into `MONGODB_URI`. `MONGODB_DB` defaults to `reading_companion`.
2. **Neo4j AuraDB Free:** at [console.neo4j.io](https://console.neo4j.io) create a free instance and download the credentials file. Set `NEO4J_URI`, `NEO4J_USER` (the file's `NEO4J_USERNAME`) and `NEO4J_PASSWORD`. Free instances pause after a few idle days: resume in the console; meanwhile the app reads from the store.
3. **Copy existing data** (from `backend/`):
   ```bash
   uv run python scripts/migrate_json_to_mongo.py --dry-run
   uv run python scripts/migrate_json_to_mongo.py              # --overwrite replaces what Mongo already has
   ```
4. Restart the backend. On Fly: `fly secrets set MONGODB_URI=... NEO4J_URI=... NEO4J_USER=... NEO4J_PASSWORD=...`, then run the script there once (`fly ssh console`) if the data to copy is on the volume.

Wipe all reader data (profiles, notes, social; books and their caches stay). It backs up first; stop the server:

```bash
cd backend
uv run python scripts/wipe_reader_data.py --dry-run
uv run python scripts/wipe_reader_data.py --apply
```

Tests (no servers needed): `uv run pytest`. End to end, with both servers running: `cd frontend && pnpm e2e` (uses the Chrome on the machine).

Before deploying: `uv run python scripts/check_book_access.py` lists books with no owner and whether they stay open (known classics) or become private; then `uv run python scripts/warm_demo.py` on the server warms the demo.


## 12. Book catalogue
Book suggestions come from a catalogue of public-domain books: metadata only (title, author, summary, subjects), from Project Gutenberg's catalogue CSV and [Gutendex](https://gutendex.com). A book's text is fetched only when a reader presses "Add to shelf". Download it once per database (from `backend/`):

```bash
uv run python scripts/download_catalogue.py                  # about 2500 popular English books plus Indian-language ones
uv run python scripts/download_catalogue.py --english 500    # smaller and quicker
uv run python scripts/download_catalogue.py --no-sarvam      # no credits: books the subjects can't sort stay unsorted
```

Gutendex is slow and often times out: re-run to resume (downloads are kept in `backend/data/catalogue_raw/`). The catalogue is saved to MongoDB when `MONGODB_URI` is set, otherwise to `backend/data/catalogue/`. A running server picks up a new catalogue within ten minutes.


## Team

Saarthak, Suhaan and Sid. Built in six days for the Sarvam Year-End Hackathon. The product decisions and why behind them are in [`PRD.md`](PRD.md), and the day-by-day log is in [`HANDBOOK.md`](HANDBOOK.md).
