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

Optional: set `VITE_API_URL` in `frontend/.env.local` if the backend isn't on `http://localhost:8000`.

## Layout
- `backend/`: engine, API and every Sarvam call (`backend/app/sarvam/`, model IDs in `models.py`). Results are cached in `backend/.cache/` during development to save credits.
- `frontend/`: the web app (Vite + React SPA, UI only). `pnpm build` writes a static site to `frontend/dist`.

## Sarvam usage map
| Model | Job | File |
| --- | --- | --- |
| `sarvam-translate:v1` | Translate book text | `backend/app/sarvam/client.py` (`translate`) |
| `bulbul:v4-flash` | Read aloud with a narrator voice per language | `backend/app/sarvam/client.py` (`speak`) |
| `sarvam-105b` | Book Brain, agentic ask and talk (tool calling), recaps, echo prompts, envelope outcomes | `backend/app/brain.py`, `backend/app/companion.py`, `backend/app/moments.py` |
| `sarvam-prism` | Spoiler check, scene mood, prediction closeness, echo grading, pin resolution | `backend/app/companion.py`, `backend/app/moments.py` |
| `saaras:v4` | Hold-to-talk speech-to-text (codemix) | `backend/app/sarvam/client.py` (`transcribe`) |
| `sarvam-vision-v1` (Document AI) | Scanned PDFs, page photos, companion mode | `backend/app/sarvam/client.py` (`parse_document`), `backend/app/ingest.py`, `backend/app/search.py` |

## Databases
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

Tests (no servers needed): `uv run pytest`.

## Book catalogue (Books for you)
Book suggestions come from a catalogue of public-domain books: metadata only (title, author, summary, subjects), from Project Gutenberg's catalogue CSV and [Gutendex](https://gutendex.com). A book's text is fetched only when a reader presses "Add to shelf". Download it once per database (from `backend/`):

```bash
uv run python scripts/download_catalogue.py                  # about 2500 popular English books plus Indian-language ones
uv run python scripts/download_catalogue.py --english 500    # smaller and quicker
uv run python scripts/download_catalogue.py --no-sarvam      # no credits: books the subjects can't sort stay unsorted
```

Gutendex is slow and often times out: re-run to resume (downloads are kept in `backend/data/catalogue_raw/`). The catalogue is saved to MongoDB when `MONGODB_URI` is set, otherwise to `backend/data/catalogue/`. A running server picks up a new catalogue within ten minutes.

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
# env VITE_API_URL=https://reading-companion-api.fly.dev
```


## Deploy (beta)
- **Site:** Cloudflare Pages project `the-reading-room` → https://the-reading-room-336.pages.dev
  `cd frontend && VITE_API_URL=https://the-reading-room-api.azurewebsites.net pnpm build`, copy `dist` to a folder **outside the repo** (wrangler's auto-setup rewrites `vite.config.ts` if run inside `frontend/`), then `npx wrangler pages deploy <folder> --project-name the-reading-room --branch main`.
- **Backend:** Azure App Service `the-reading-room-api` (B1 Linux, Python 3.11, Malaysia West: the student subscription allows few regions and only this one had quota), resource group `reading-room-rg`.
  Zip `backend/` **without** `.env`, `.venv`, `.cache`, `tests`, `data/backup-*`, `data/catalogue_raw` (a 250 MB zip with `.cache` stalled), then `az webapp deploy -g reading-room-rg -n the-reading-room-api --src-path backend-code.zip --type zip`. Oryx installs `backend/requirements.txt` (regenerate with `uv export --no-hashes --no-dev --no-emit-project -o requirements.txt`).
  Secrets live in App Service settings (from `backend/.env`), plus `CORS_ORIGINS=https://the-reading-room-336.pages.dev,http://localhost:3000`, `SCM_DO_BUILD_DURING_DEPLOYMENT=true`, `WEBSITES_PORT=8000`; WebSockets and Always On are enabled; startup `python -m uvicorn app.main:app --host 0.0.0.0 --port 8000`.
- **Firebase:** add the site's domain under Authentication → Settings → Authorized domains.
