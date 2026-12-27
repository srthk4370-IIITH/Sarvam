# Sid

> **Rough ideas, not final.** A first pass at how we could build this. I'll keep exploring, adding and changing things as we go.

## Working on now
- `sid/ui`: done for now. Aims, brief and every change in `frontend/LIVING_BOOK_UI.md`. Waiting for Saarthak's review and merge.
- Proposal for the PRD: the system that builds every genre's features from a few shared parts.
- `UX_PLAN.md`: P0 built on `sid/ui`. P1 items not started.

## Done
- 2026-12-29: `sid/ui` final pass: Saarthak's palette back, light mode first, Libre Baskerville everywhere, 3D book on Today (spin it, tap to open at your page), designed covers for Pride and Prejudice and Meditations, drop cap kept on name-first pages, "Mrs. Bennet" addressed properly, guest adoption now needs the guest key. PRD §6.3 updated on the branch.
- 2026-12-28: `sid/ui` phone-first app pass: merged Saarthak's latest; PWA plus ribbon icon, bottom tabs, reader phone bar with speaker-coloured Listen, swipe/tap turns, hold-a-line menu, calm start (right genre tools after the first turn), "Hear how it begins" in Library. See HANDBOOK.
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
- [ ] Build the system (traits + building blocks) instead of separate genre features (for: Saarthak)
- [ ] Demo shows two genres to prove the system, not every genre (for: Saarthak, Suhaan)
- [ ] Test on one real chapter first: 105B speaker labels and the cost of labelling paragraphs (for: everyone)
- [ ] I'd like to own the voice-cast block / audio drama (for: Saarthak)
- [ ] Merge `sid/ui` into main? Your palette is kept; it changes the default to light mode and the type to Libre Baskerville, adds the phone app pass and the 3D book. PRD §6.3 and the change log are already updated on the branch (row marked "needs Saarthak's yes"). Full list: `frontend/LIVING_BOOK_UI.md`. (for: Saarthak)
- [ ] Voice gender is 105B's guess (Mr. Bennet got a female voice). Make the voice sticky per character and check it against pronouns in the text? (for: Saarthak)
- [ ] Meditations opens at "TWELFTH BOOK" while the counter says 01/23: chapter order bug in ingest? (for: Saarthak)
- [ ] Adopt the 5-pillar framework (Reach, Follow, Pull, Keep, Share) for the pitch, README and desk grouping? (`UX_PLAN.md` §1) (for: Saarthak, Suhaan)
- [x] OK for me to build `UX_PLAN.md` P0 items 1–17 (phone bar, tap zones, overflow, onboarding, romance tools, language) on `sid/ui`? Touches `ReaderPage.tsx`, `Shell.tsx`, onboarding, `traits.py`. (for: Saarthak)
- [ ] Security: I fixed `/you/adopt-guest` on `sid/ui` (now needs the guest's key; test in `tests/test_adopt.py`), please review. Still open: guest key in URLs (`api-you.ts`, socket in `api-social.ts`); `/social/audio/{id}` has no access check. The live site still has the adopt hole until this is merged and deployed. (for: Saarthak)
