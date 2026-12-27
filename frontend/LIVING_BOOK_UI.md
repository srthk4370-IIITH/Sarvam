# `sid/ui`: aims, brief and every change (Sid, 27–29 Dec)

Branch `sid/ui`, built on Saarthak's latest `saarthak/ideas` (merged at c43d608). **A proposal for Saarthak to review, not merged to main.**
Every mechanism is Saarthak's (room, leaf, moments, pins, desk, dossiers, CommandLine, traits, cast, scene light). This branch changes how they look and behave on phones and adds a few things on top. Nothing was removed from the feature set.

## Aims

The framework the team agreed (see `team/sid.md`, `UX_PLAN.md`): **one Book Brain per book, behind a spoiler wall, where the book decides which tools appear.** Five pillars, one for each reason people quit books:

| Pillar | Reason people quit | What answers it in the app |
| --- | --- | --- |
| Reach | Can't get in | Listen in your language with a full cast; onboarding remembers your language |
| Follow | Get lost | Tap a name for who they are so far; Book Brain |
| Pull | Lose the pull | Guesses you seal and open later; the 3D book on Today that opens at your page |
| Keep | Forget after a break | "You left it in…, with…" on Today; resumes at your page |
| Share | Nobody to share with | Community, chats, sending a line |

The engine runs in four steps: Understand → Detect (Prism traits) → Decide (rules, at most 4 tools active, each with a reason shown) → Protect (spoiler wall).
Tagline: *hooked between sessions, calm inside the book.*

## Brief for this branch

1. **Make it an app, not a website.** Phone first: thumb-reach navigation, touch page turns, installable.
2. **Don't look like a generic AI build.** One signature element, book typography, no tracked-caps labels, no scramble effects, no card grids. (Checked against the anti-patterns in [impeccable](https://github.com/pbakaus/impeccable).)
3. **Keep Saarthak's look.** His maroon palette stays; Sid liked his Today screen and asked that its layout not change.
4. **Calm inside the book.** Nothing pops up until the reader has turned a page.
5. **Fix what the five-reader review found** (`UX_PLAN.md`, P0 items).

## Changes

### Look

| Area | Before (main / live site) | Now on `sid/ui` | Files |
| --- | --- | --- | --- |
| Default mode | Dark | **Light**: deep maroon room around white pages; a saved choice still wins. Dark and Sepia one tap away. | `src/main.tsx`, `src/index.css` |
| Palette | Saarthak's maroon | **Unchanged.** Sepia added as a third mode, with the maroon accent. One colour per character (`--who-*`), darker on the white page. | `src/index.css` |
| Type | EB Garamond (book), Manrope (interface), monospace labels | **Libre Baskerville for everything**: book, headings, buttons, labels. Reads like a printed novel. Book text set slightly smaller because Baskerville runs large. | `src/index.css`, `src/main.tsx` |
| Light-mode headings | "Still up?" and the genre intro title were dark on maroon, nearly invisible | Readable | `src/index.css` |
| Drop cap | Lost whenever a page starts with a name ("Mr. Bennet") | Kept: the first letter stays plain, the rest of the name is the link | `reader/Leaf.tsx` |
| App icon | Vite logo / a dot | A maroon ribbon bookmark (favicon, home-screen icons) | `public/favicon.svg`, `public/icon-*.png` |

### Today

| Change | What it does | Files |
| --- | --- | --- |
| **3D book** | The book you're reading is a real 3D volume: covers, spine with the title, page edges. Drag to spin it (a flick keeps it turning), arrow keys too. Tap it: it turns to face you, the cover opens on its spine, and you land on the page where you left off. | `ui/Book3D.tsx`, `pages/Today.tsx` |
| **Designed demo covers** | Pride and Prejudice: green cloth with a gilt peacock tail, after the 1894 peacock edition tradition. Meditations: oxblood leather with a gilt laurel wreath. Original SVG art; used everywhere `Cover` is (Today, Library). Other books keep the generated cover. | `ui/ClassicCovers.tsx`, `ui/Cover.tsx` |
| "You left…" line | Long names jumped to their own lines | Wraps word by word like prose | `pages/Today.tsx` |

### Phone and touch

| Change | What it does | Files |
| --- | --- | --- |
| Installable app | Manifest, icons, `viewport-fit=cover`, safe areas, no sideways scroll, no pull-to-refresh bounce | `index.html`, `public/manifest.webmanifest`, `src/index.css` |
| Bottom tabs | Today, Library, Community, Chats, You in thumb reach; the ribbon marks where you are | `shell/Shell.tsx`, `ui/Ribbon.tsx` |
| Reader bar | ◀ · **Listen** (shows who is speaking, in their colour) · Ask · Brain · ▶, with "Page 3 of 4 · 1 to the chapter's end" and a chapter-progress line | `reader/ReaderPage.tsx` |
| Page turns | Swipe, or tap the outer edge (Kindle style). Each new page opens at the top | `reader/ReaderPage.tsx` |
| Press and hold a line | Opens the line menu: Ask, Explain, Pin, Send, **Comment**, **Hear it**, favourite | `reader/ReaderPage.tsx`, `reader/Tools.tsx` |

### Calm start and first run

| Change | What it does | Files |
| --- | --- | --- |
| Nothing pops up on open | The genre intro, wonder card, guess offer and tool offers wait until the first page turn; the wonder card hides behind open panels | `reader/ReaderPage.tsx` |
| Right tools for the book | The genre intro lists the tools the traits engine picked (`traits.active`), so a romance no longer gets mystery tools | `reader/ReaderPage.tsx` |
| Reader tour | 3 steps (names, Listen, hold a line), centred when its target is off screen, no scramble | `tour/Tour.tsx` |
| Onboarding | The language you pick sticks for reading and talking; the grid fits phones | `features/you/Onboarding.tsx` |
| Library | "Hear how it begins" on books you haven't opened: reads the first real sentence aloud (Translate + Bulbul) and shows it | `ui/Opening.tsx`, `pages/Library.tsx` |

### Smaller fixes

- Community: no duplicate books, the book you're reading listed first, counts in plain words ("1 reader", "Quiet so far. Start the first thread.").
- Streak chip: sentence case ("3-day streak"), closes on a tap outside, explains the streak and the daily goal separately.
- The "??" confusion mark in the margin is an icon.
- Characters are addressed properly: "How are you feeling, Mrs. Bennet?", "Talk to Mrs. Bennet" (was "Bennet" / "Mrs Bennet").

### Security (in Saarthak's code; Saarthak to review)

- `POST /you/adopt-guest` now needs the guest's own key (`X-Guest-Key`). Before, anyone signed in who knew a guest id could take that guest's reading, and guest ids are public on cards. An unknown guest fails closed. Files: `backend/app/routes_you.py`, `backend/app/you.py`; test in `backend/tests/test_adopt.py`.
- Still open, not changed: the guest key also travels in URLs (`?key=` for audio and the socket), and `/social/audio/{id}` has no access check.

## Checked

- Phone (375 px) and desktop (1280 px) in the browser: tabs, reader bar, swipe and tap turns, hold menu, tour, onboarding in Hindi, Community, the opening line in Library, the 3D book (spin, then tap opens Chapter II page 1, the saved spot), the drop cap, light mode.
- `tsc` clean, `pnpm build` OK, 80 backend tests pass.

## Not checked or not perfect

- **Not tried on a real phone**: vibration on hold, the iOS long-press popup, installing to the home screen.
- The cover-opening animation was too quick to capture in a screenshot; watch it once.
- Only the two demo books have designed covers.
- Most of the 60+ desk tools weren't opened in light or Sepia mode, so some may have low contrast.
- Six character colours: in a big cast two people can share one.
- Text to speech limits from the first pass still apply (voice gender is sometimes wrong, the highlight is per passage, every new page costs credits); not rechecked against Saarthak's latest streaming cast.

## How to see it

```bash
git fetch origin && git checkout sid/ui
cd frontend && pnpm install   # this branch adds @fontsource/libre-baskerville
```

Run both servers as usual (README): `uv run uvicorn app.main:app --port 8000` in `backend/`, `pnpm dev` in `frontend/`. Open http://localhost:3000. Compare with the live site at https://the-reading-room-336.pages.dev (switch it to light mode with the moon/sun icon).
