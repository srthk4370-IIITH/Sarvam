# Demo
**Pitch:** A reading room for any book, in your language, built entirely on Sarvam: the page comes alive (scene light, a composed score, a full cast), characters step into your margin to talk, a voice agent does anything you ask, and nothing ever spoils what you haven't read.
**Setup:** `cd backend && uv run uvicorn app.main:app --port 8000` (MongoDB + Neo4j from `.env`; leave `MONGODB_URI=` empty to use the JSON store); `cd frontend && pnpm dev`; open http://localhost:3000. Book: Pride and Prejudice (already ingested). Click once in the page so the browser allows sound.

| Step | What we show | What we say | Sarvam product |
| --- | --- | --- | --- |
| 1 | Library turntable → open Pride and Prejudice; the room's light and composed score follow the scene | The book sets the room: light, sound and music written for this page | sarvam-105b (scene + score) |
| 2 | Press L: the cast reads, the passage glows, the page turns itself; the narrator softens in a sad scene | Listening follows the book, in your language | Bulbul v4 (cast, mood delivery), Translate |
| 3 | Hold Space: "who is Mr. Darcy so far?", then "pin why Darcy is so proud and read this slowly in Hindi" | One voice agent for everything; it chains steps | Saaras v4, sarvam-105b (plan), Bulbul |
| 4 | Ch 5: the ember in the margin ("Sir William Lucas is back"), tap it | The book notices things with you, one ember at a time | page engine |
| 5 | Tap Elizabeth → Talk: she steps into the margin and answers in voice; ask about the future, she keeps the secret | Characters know only what you've read | sarvam-105b, Bulbul, Prism spoiler check |
| 6 | Ask (A): the answer arrives as a margin note in the narrator's voice | Answers grounded in your pages, with the lines they came from | sarvam-105b, embeddings |
| 7 | Story map (B): acts; hover the web (bonds + key), the red-string threads tied to the lines that raised them | Everything so far, nothing ahead | sarvam-105b, Neo4j |
| 8 | You → How it reads you: the reader model and every adaptation ("opened on Mr. Bingley: you ask about them most") | It adapts how it shows, never what the book says | reader model |

**If something fails live:** Sarvam responses are cached (`backend/.cache/sarvam/`), so the scripted steps replay instantly; typed "Ask Saathi" in the command line (/) works if the mic fails; keep a screen recording as backup.

## On `sid/ui` only (not on main yet)
- **No-account start:** on the sign-in screen, tap a cover under **Try a book**. Three books open without an account: Pride and Prejudice, Franklin's Autobiography and Gitanjali. You can read, listen, ask 10 questions, translate a page, and use Historical background, Old words and What to read. Nothing about the visitor is kept on the server; the place in the book moves to the account on sign-in. Open each book once on the live site first, so the first pages are quick.
- **Ask in Hindi while reading English:** "मिसेज़ बेनेट नेदरफ़ील्ड को लेकर इतनी उत्साहित क्यों हैं?" The answer comes back in Hindi, from the same pages, read aloud in a Hindi voice (Translate, sarvam-105b, Bulbul).
- **The wall, shown:** while it thinks, Ask says "Reading only up to Chapter I, page 1. Nothing past it." and lists the pages. "Does Elizabeth marry Darcy?" is pinned, not answered.

## Presenting live (`sid/demo` only)
Run `backend/scripts/seed_presentation.py --warm`, open `http://localhost:3000/?present`, and follow `PRESENTATION.md`. The presenter card walks 15 features from Chapter VI of Pride and Prejudice.
