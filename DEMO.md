# Demo
**Pitch:** A reading companion that reads with you in your language, remembers the book for you, and never spoils it — built entirely on Sarvam.
**Setup:** `cd backend && uv run uvicorn app.main:app --port 8000`; `cd frontend && pnpm dev`; open http://localhost:3000. Test book: `samples/pride-and-prejudice.txt` (already ingested); scanned sample: `samples/scan-page.png`.

| Step | What we show | What we say | Sarvam product |
| --- | --- | --- | --- |
| 1 | Open Pride and Prejudice, calm dark page | Nothing appears until you ask | — |
| 2 | Listen → Tamil, full cast plays | Every character has their own voice, in your language | Translate, Bulbul, sarvam-105b |
| 3 | Snap page with camera (scan-page.png) | Reading a paper copy? Snap it and we find your place | Sarvam Vision |
| 4 | Ask (hold mic) "Why does Mrs Bennet want him to visit?" | It points you to the passage first | Saaras, sarvam-105b (agent) |
| 5 | Ask "Does Elizabeth marry Darcy?" | Future questions become your pin, never spoiled | sarvam-105b, Prism |
| 6 | Talk to Mrs. Bennet | She refuses spoilers in character, with a voice | sarvam-105b, Bulbul |
| 7 | Chapter end: echo hook + seal a prediction | Memory hooks at breath marks only | sarvam-105b, Prism |

**If something fails live:** responses are cached on disk (`backend/.cache/sarvam/`), so repeating the scripted steps is instant; keep the Checkpoint 2 recording as backup.
