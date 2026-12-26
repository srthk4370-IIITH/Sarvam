# Reading companion (Sarvam Year-End Hackathon)

Bring any book and read or listen to it in your language with a spoiler-free companion. Built on Sarvam AI. What we're building: [`PRD.md`](PRD.md).

## What works now
- **Ingest (PRD 1.1):** upload a PDF (text layer), EPUB or TXT; it is split into chapters → passages → sentences with stable positions, and paginated. Try `samples/pride-and-prejudice.txt`.
- **Reader with listen-in-your-language (PRD 2.4, 2.7):** paginated pages; "Listen" translates the page with Sarvam Translate and reads it aloud with Bulbul in any of 9 Indian languages + English, original and translation side by side, speed control.
- **Book Brain + spoiler wall (PRD 5.1, 5.2 layer 1):** `sarvam-105b` builds people, places, events and open questions chapter by chapter, up to the reader's chapter only (front matter skipped); the side panel shows only what is known at the reader's page.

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
| `sarvam-105b` | Book Brain extraction (JSON) | `backend/app/sarvam/client.py` (`chat_json`), `backend/app/brain.py` |
