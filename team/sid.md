# Sid

> **Rough ideas, not final.** A first pass at how we could build this. I'll keep exploring, adding and changing things as we go.

## Working on now
- `sid/final` (main 041cefa + phone UI pass + streak copy): the final submission. Ready for Saarthak to check, then merge.
- `sid/demo` = `sid/final` + seeded presentation account + presenter guide (`?present`) + `PRESENTATION.md`. For the live demo only; not for main.
- `sid/ui`: judge-readiness pass done (no-account demo, security, credit caps, spoiler-wall tests, e2e). Waiting for Saarthak to check before anything goes to main.
- `sid/ui` is now main + my changes (3D Today for everyone, cross-device resume, survey fixes). Saarthak: keep off main until you've checked it.
- `sid/ui`: the "Living Book" UI pass on top of Saarthak's reader (see `frontend/LIVING_BOOK_UI.md`). Waiting for Saarthak's review.
- Proposal for the PRD: the system that builds every genre's features from a few shared parts.
- `UX_PLAN.md`: every UX issue + fix (phone, onboarding, trust, navigation), 6 new features, the simplest interface. Next: build P0 (items 1–17) on `sid/ui`.

## Done
- 2026-12-29: `sid/demo`: seeded demo account, presenter guide, Chapter VI script.
- 2026-12-29: phone pass on main's build (`sid/mobile`): one-line header, shelf first in Library, unwrapped buttons, Ask menu fits a phone.
- 2026-12-28: Judge-readiness on `sid/ui`: private uploads, voice-circle membership, async routes off the event loop, Sarvam budget, no-account demo, Ask sources-first + answer cache, Hindi questions answered in Hindi, spoiler-wall test (89 routes) + live red team (48 probes), Playwright judge journey (desktop + phone), README judge section + model map.
- 2026-12-26: Read the repo and `team/saarthak.md`. Wrote the proposal below.
- 2026-12-28: `UX_PLAN.md`: five-reader phone walk of the live site + research on Duolingo, Spotify, Kindle/Audible, Wattpad, Fable; 50 numbered fixes and features.
- 2026-12-27: `sid/ui`: Night/Paper/Sepia modes, Literata, character colours, read-along (voiced passage lit in the speaker's colour; `cast-audio` clips now carry `passages`), chapter opening that shows the traits decision, one bottom dock, calmer moments, and five small bug fixes. Details: `frontend/LIVING_BOOK_UI.md`.

## Ideas

### The idea: one system, not a pile of features
The product is a system that reads a book, works out what kind of writing each part is, and puts together the right reading experience by itself. Features are what the system produces. The intelligence is in deciding which one fits where.

This is how Saarthak's genre list gets built in four days: we don't build each feature, we build the system that makes them.

### How the system works

```
Book ──▶ 1. Understand ──▶ 2. Detect ──▶ 3. Decide ──▶ 4. Protect ──▶ Reader
         Book Brain        traits per     which features   spoiler wall
         (105B)            chapter        run where        (Prism)
                           (Prism)
```

1. **Understand.** Read the book once and build the Book Brain (Saarthak's idea): the people, concepts, places and principles in it, plus a label on every paragraph (dialogue, story, idea, argument, action step). Everything is tied to the page where it appears.
2. **Detect.** Check each chapter for traits: dialogue? defined concepts? arguments? mostly stories? Prism returns a probability for each. Book-level traits set the defaults; chapter-level traits add extras (a philosophy sermon inside a novel switches on concept help for that chapter only).
3. **Decide.** Each feature declares what it needs (e.g. "needs dialogue"). The system chooses which features run in each chapter, caps how many show at once, and tells the reader why ("lots of dialogue here → drama mode"). The user can switch anything on or off.
4. **Protect.** Every feature reads the Book Brain through the spoiler wall, so nothing past the reader's page ever comes out.

### Cross-implementation: five building blocks
We build about five blocks. A feature is a block + a type + a trigger.

| Building block | Fiction | Philosophy | Self-help |
| --- | --- | --- | --- |
| **Reminder** | "Who is Ravi again?" | "What did 'ressentiment' mean?" | "This is the habit-stacking rule" |
| **Claim check** (Prism) | Spoiler guard | "Does the author really say this?" | Evidence label (study / story / opinion) |
| **Voice cast** (Bulbul) | Audio drama | One voice for the author | One narrator |
| **Fold / filter** | Skip long descriptions | Show only the arguments | "Just the ideas" |
| **Recall** | Character facts | Concept cards | Your rulebook |

A new genre is a new column: settings, not new code.

### Where Sarvam's models fit (examples)
Each model has one clear job inside the system:
- **Audio drama:** the dialogue trait turns on the voice-cast block. 105B works out who says each line; Bulbul voices each character with emotion.
- **Prism as spoiler guard:** the claim-check block asks "does this reveal anything after page X?" before any answer is shown.
- **Prism sets review timing:** the same claim check grades a spoken answer (e.g. 0.82), and that score decides when it comes back.
- **Camera as bookmark:** snap your paper page; Document AI reads it and sets your position for the spoiler wall.
- **Ask in Hinglish:** Saaras hears code-mixed speech, 105B answers, Mayura keeps it colloquial, Bulbul speaks it back.

### Fit with Saarthak's plan
- Same foundation: Book Brain, spoiler wall, session loop.
- His "genre is a blend" becomes traits checked per chapter.
- His genre features become rows in the building-block table instead of separate builds.
- Camera bookmark and Hinglish questions are his ideas (companion mode, discuss in another language).

### Easy for judges (and AI reviewers) to check
- README leads with the four-step diagram and the building-block table.
- A "Sarvam usage map": model → its job → file.
- Each block is one module in the code, named as in the table. All Sarvam calls in one module.
- Nothing in the README that isn't built.

### Demo (about 2 minutes)
A fiction book lights up drama mode and the character reminder. Flip to a self-help book: the same system switches to "just the ideas" and shows why. Public-domain books only.

## To discuss
- [ ] The hackathon cut on `sid/ui`: 25 tools hidden (not deleted) so each book shows a short set; reasons in `HACKATHON.md` "What we left out". Undo any line in `features/registry.ts` `HIDDEN`. OK? (for: Saarthak)
- [ ] Judges must sign in before they see anything. Other Read More Books teams let you try with no sign-up. A "try Pride and Prejudice without an account" path, read-only, no social? (for: Saarthak)
- [ ] Ask took ~25 s for one question locally. Stream the answer or show the sources first? (for: Saarthak)
- [ ] Survey holes in the backend, before judges hammer it: (1) blocking Sarvam calls in `async def` routes freeze the one uvicorn worker, make them `def` or use a threadpool; (2) no per-user daily quota on costly calls (read-aloud, export, brain wake, uploads, STT); (3) old uploads with no owner are readable by every signed-in user (`access.py:24`). (for: Saarthak)
- [ ] Review `sid/ui` (now based on main) and tell me if it can go to main. (for: Saarthak)
- [ ] Build the system (traits + building blocks) instead of separate genre features (for: Saarthak)
- [ ] Demo shows two genres to prove the system, not every genre (for: Saarthak, Suhaan)
- [ ] Test on one real chapter first: 105B speaker labels and the cost of labelling paragraphs (for: everyone)
- [ ] I'd like to own the voice-cast block / audio drama (for: Saarthak)
- [ ] Merge `sid/ui` (Living Book look + read-along) into `saarthak/ideas`? It recolours every screen; your mechanisms are untouched. (for: Saarthak)
- [ ] If yes: rewrite PRD §6.3 from "maroon reading room" to the three reading modes + brass accent, and add a change-log row. (for: Saarthak)
- [ ] Voice gender is 105B's guess (Mr. Bennet got a female voice). Make the voice sticky per character and check it against pronouns in the text? (for: Saarthak)
- [ ] Meditations opens at "TWELFTH BOOK" while the counter says 01/23: chapter order bug in ingest? (for: Saarthak)
- [ ] Adopt the 5-pillar framework (Reach, Follow, Pull, Keep, Share) for the pitch, README and desk grouping? (`UX_PLAN.md` §1) (for: Saarthak, Suhaan)
- [ ] OK for me to build `UX_PLAN.md` P0 items 1–17 (phone bar, tap zones, overflow, onboarding, romance tools, language) on `sid/ui`? Touches `ReaderPage.tsx`, `Shell.tsx`, onboarding, `traits.py`. (for: Saarthak)
- [ ] Security, critical: `routes_you.py` adopts any guest without the guest key; guest key in URLs (`api-you.ts`, socket in `api-social.ts`); `/social/audio/{id}` has no access check. The site is live. (for: Saarthak)
- [ ] No-account demo ("Try it without an account", read-only Pride and Prejudice, 6 h) contradicts PRD "no guests". It is a token, not a guest account: nothing is saved and it can't post. Keep it for judging? (for: Saarthak)
- [ ] Before deploying `sid/ui`: run `uv run python scripts/check_book_access.py` on prod (ownerless uploads become private; classics stay open), set `MEDIA_TOKEN_SECRET` on Azure (else a restart ends demo sessions), then `uv run python scripts/warm_demo.py` on the server. (for: Saarthak)
- [ ] Budget numbers OK? Reader 300/h and 1200/day, demo 80/h and 150/day, all demo sessions 4000/day, server 20000/day (call units: chat 1, TTS 0.2, vision 4). (for: Saarthak)
- [ ] Live red team: 0 detected leaks in 48, but one soft leak by reading ("is Darcy's first proposal accepted?" answered from the dance refusal). I added a pin rule to ASK_SYSTEM; worth a look since it's your prompt. (for: Saarthak)
