# Reading companion (Sarvam Year-End Hackathon)

Bring any book and read or listen to it in your language with a spoiler-free companion. Built on Sarvam AI. What we're building: [`PRD.md`](PRD.md).

## What works now
- **Ingest (PRD 1.1):** PDF (text layer), EPUB, TXT, and scanned PDFs or page photos (JPG/PNG/ZIP) read by **Sarvam Vision** (Document AI). Split into chapters → passages → sentences with positions. Try `samples/pride-and-prejudice.txt` or `samples/scan-page.pdf`.
- **Companion mode (1.4):** photograph the paper page you're on; Sarvam Vision reads it and the app finds your position in the book.
- **Reader, listen in your language (2.4, 2.7):** Sarvam Translate + Bulbul, 9 Indian languages + English, side by side.
- **Book Brain + spoiler wall (5.1, 5.2):** `sarvam-105b` extracts people, places, events and open questions per chapter; people appear at their first mention, events only after their chapter; front matter skipped.
- **Ask anything, agentic (2.12):** `sarvam-105b` uses tools (`search_book`, `book_brain`, `read_around`) that only see pages already read. Help dial: Explorer (hint), Companion (points to the passage, then answers), Guide (straight answer). Prism checks every answer for spoilers; questions about the future become hmm pins.
- **Talk to a character (T1-T3):** in character, refuses spoilers in character, remembers earlier chats, replies with a Bulbul voice.
- **Hooks:** sealed envelopes (predictions opened when the book resolves them, closeness scored by Prism), hmm pins (answered when a later chapter resolves them, checked by Prism), echo hooks (chapter-end "do you remember…?" about an earlier moment that matters next, graded by Prism), "Previously in" recap (spoken) or "tell me first" with gaps filled.
- **Mood (F2):** Prism picks the scene mood (calm / tense / sad / joyful / mysterious) for ambient music.
- **Hold-to-talk:** Saaras speech-to-text (codemix, Hinglish).

## Setup

Requirements: Node 20+ with pnpm, Python 3.11 with [uv](https://docs.astral.sh/uv/), a Sarvam API key.

```bash
# Backend (FastAPI)
cd backend
cp .env.example .env        # then put your key in SARVAM_API_KEY
uv sync
uv run uvicorn app.main:app --port 8000

# Frontend (Next.js), in another terminal
cd frontend
pnpm install
pnpm dev                    # open http://localhost:3000
```

Optional: set `NEXT_PUBLIC_API_URL` in `frontend/.env.local` if the backend isn't on `http://localhost:8000`.

## Layout
- `backend/`: engine, API and every Sarvam call (`backend/app/sarvam/`, model IDs in `models.py`). Results are cached in `backend/.cache/` during development to save credits.
- `frontend/`: the web app (UI only).

## Sarvam usage map
| Model | Job | File |
| --- | --- | --- |
| `sarvam-translate:v1` | Translate book text | `backend/app/sarvam/client.py` (`translate`) |
| `bulbul:v4-flash` | Read aloud with a narrator voice per language | `backend/app/sarvam/client.py` (`speak`) |
| `sarvam-105b` | Book Brain, agentic ask and talk (tool calling), recaps, echo prompts, envelope outcomes | `backend/app/brain.py`, `backend/app/companion.py`, `backend/app/moments.py` |
| `sarvam-prism` | Spoiler check, scene mood, prediction closeness, echo grading, pin resolution | `backend/app/companion.py`, `backend/app/moments.py` |
| `saaras:v4` | Hold-to-talk speech-to-text (codemix) | `backend/app/sarvam/client.py` (`transcribe`) |
| `sarvam-vision-v1` (Document AI) | Scanned PDFs, page photos, companion mode | `backend/app/sarvam/client.py` (`parse_document`), `backend/app/ingest.py`, `backend/app/search.py` |

## Deploy (PRD 9.5a)
Backend on **Fly.io, Mumbai** (always on, one volume for book data and the Sarvam cache); frontend on **Vercel**.

```bash
# Backend (one time): install flyctl, then from backend/
fly auth login
fly launch --no-deploy --copy-config          # keeps fly.toml (region bom); change `app` if taken
fly volumes create rc_data --region bom --size 3
fly secrets set SARVAM_API_KEY=...            # never commit it
fly deploy
# After the frontend is live:
fly secrets set CORS_ORIGINS=https://<your-vercel-app>.vercel.app,http://localhost:3000

# Frontend: import the repo in Vercel, root directory `frontend`,
# env NEXT_PUBLIC_API_URL=https://reading-companion-api.fly.dev
```

