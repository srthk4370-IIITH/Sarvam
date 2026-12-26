# Reading companion (Sarvam Year-End Hackathon)

Bring any book and read or listen to it in your language with a spoiler-free companion. Built on Sarvam AI. What we're building: [`PRD.md`](PRD.md).

## What works now
- **Read aloud in your language:** paste a passage, pick a language (9 Indian languages + English); Sarvam Translate (`sarvam-translate:v1`) translates it and Bulbul (`bulbul:v4-flash`) reads it aloud with a narration voice for that language.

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
