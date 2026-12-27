# The Living Book pass (Sid, 27 Dec): what changed in the UI and why

Branch `sid/ui`, cut from `saarthak/ideas` at 050877c. **A proposal for Saarthak to review, not merged.**
Every mechanism is Saarthak's: room, leaf, LivingText, moments, pins, desk, dossiers, CommandLine, traits, cast and scene light.
This pass changes how they look and adds one new thing, read-along. Nothing was removed from the feature set.

## What readers asked for (research)

Reddit threads, App Store reviews and reading-app roundups kept asking for the same things:

1. **Three reading modes.** Light, sepia and dark, with a few good serif fonts. Literata, Lora and EB Garamond come up again and again.
2. **Calm, distraction-free pages.** No nagging and no busy chrome.
3. **Read-along.** The text lights up as narration plays, like Audible's immersion reading. People love this feature.
4. **Tap a name to see who it is.** Kindle X-Ray style, with a strong fear of spoilers.

Our product already has the hard parts: spoiler-safe "who is this", the full cast and the traits decision.
What it lacked was looking and behaving like a book people want to sit with.

## Changes

| Area | Before | After | Files |
| --- | --- | --- | --- |
| Palette | Maroon-black room, maroon accent | Three modes: **Night** (ink blue, not black), **Paper**, **Sepia**. Brass accent. Wax red kept for sealed envelopes. Token *names* unchanged, so every component recolours itself. | `src/index.css` |
| Hard-coded colours | Many hard-coded maroon `rgba(...)` glows | `rgba(var(--glow), a)` / `--glow-deep` / `--wash`, defined per mode | many (sed) |
| Type | EB Garamond book face, mono readouts, tracked caps | **Literata** (made for long reading on screens) with optical sizing and line-height 1.72. Labels in sentence case, in the UI face. | `index.css`, `main.tsx`, `features/kit.tsx` (Kicker), `reader/Moments.tsx`, `pages/*` |
| Modes | Dark/light toggle | Night → Paper → Sepia, remembered in `bb:mode` | `shell/Shell.tsx` (`useMode`, `ModeIcon`), `main.tsx` |
| Room | Horizon, stars and grain everywhere | Reader: only a lamp pool, still driven by the scene light (`RoomLight`). Home: horizon and stars at night only. | `ui/Room.tsx` |
| **Read-along** (the one bold thing) | Speaker shown as a tiny label | The passage being voiced gets a wash in the **speaker's colour** and their name in the margin, like a play script. A Listen button and a "who's speaking" chip sit in the dock. | `backend/app/cast.py` (clips now carry `passages`), `lib/api.ts` (`CastClip.passages`), `reader/Leaf.tsx` (`voicing` prop), `ReaderPage.tsx` |
| Character colours | All names the same | Each person keeps one colour all book long: name, margin label, voice chip. Assigned in the order the Book Brain met them. | `ui/who.ts`, `.who-name` in `index.css` |
| Chapter opening | "A NEW CHAPTER" kicker, title in caps "CHAPTER I.]" | "Chapter I", then what the system noticed: `traits.active[].why`, each tappable to open that tool. When full cast is on, a "Hear this chapter with the full cast" button. This makes PRD 5.3's decision visible. | `ReaderPage.tsx` (`ChapterOpening`, `cleanTitle`) |
| Bottom chrome | Bottom-left readout, bottom-right counter, floating speaking caption | One dock: Listen + speaker · Ask the book (CommandLine, unchanged) · page + Book Brain | `ReaderPage.tsx` |
| Moments | Dropped in at the top with scrambled caps | A quiet note bottom-left (bottom sheet on phones), in sentence case | `reader/Moments.tsx` |
| Ponder card | Popped up 2.2 s after the passage, even while listening | Waits 9 s and never interrupts listening. Bottom sheet below `xl`. | `ReaderPage.tsx`, `reader/Conversations.tsx` |

## Bugs fixed on the way

- `[Illustration: …]` and `[Copyright …]` plates were shown as story text. They are now hidden when rendered; positions are untouched, and the cast already kept them silent.
- Chapter titles like "CHAPTER I.]" are now "Chapter I".
- The opening card could show the same person twice. It now shows each person once.
- Onboarding could come back after "Skip" if the server profile was reset. The device flag `bb:onboarded` is now respected.
- High contrast now gives black text on Paper and Sepia, not white.

## Known, not fixed

- **Voice gender is 105B's guess.** Mr. Bennet got a female voice once. The chosen voice should be made sticky per character and the guess checked against pronouns in the text.
- **Meditations opened at "TWELFTH BOOK"** while the counter said 01/23. This looks like a chapter-order or start-position bug in ingest; not investigated.
- **One 969 KB JS chunk.** Same as before; code-splitting the features would help.
- **PRD §6.3 still describes the maroon reading room.** If this branch is merged, §6.3 and the change log need updating; that is a real change, so it needs the team's yes first.

## How to see it

```bash
git fetch origin && git checkout sid/ui
cd frontend && pnpm install          # once: this branch adds @fontsource-variable/literata
```

Then run both servers as usual (README): `uv run uvicorn app.main:app --port 8000` in `backend/`, `pnpm dev` in `frontend/`. Your existing `backend/.env` works unchanged. Open http://localhost:3000, open a book, then:

- Press "Hear this chapter with the full cast", or the Listen button bottom-left.
- Switch modes with the sun/book/moon button in the header (Night, Paper, Sepia).
