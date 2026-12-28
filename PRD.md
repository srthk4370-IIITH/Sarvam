# PRD: Reading companion (working name, to be decided)

**Sole source of truth** for what we build. Code and this document must never disagree (see `CLAUDE.md`, "Changing the PRD").
Detailed design notes and every discussed alternative: `features.md`. Research behind every decision: `psychology.md`. If those files disagree with this PRD, the PRD wins.

| | |
| --- | --- |
| Event | Sarvam Year-End Hackathon, 25-30 December 2026 (online) |
| Track | Read More Books: build something that helps people read more and remember it |
| Team | Saarthak, Suhaan, Sid. All code is written by Claude sessions directed by the team |
| Hard requirement | Built on Sarvam models through the Sarvam API; no non-Sarvam AI models |
| Status | Draft v1, 2026-12-26 |

---

## 1. Summary

**One line:** bring any book (photo, scan, PDF or e-book) and read or listen to it with a spoiler-free companion that fits its genre, speaks your language, and helps you remember it, without ever spoon-feeding you.

**Problem.** Many Indians "used to read". They buy books and don't finish them: tired eyes, the commute, forgetting the plot after a break, big casts, dense non-fiction, and books in a language they read less comfortably. Existing e-readers and audiobooks help with access but not with *staying* in a book or *remembering* it, and AI summaries make people skip reading rather than do it.

**Solution.** A web app (installable PWA) that:
1. Turns any book into a clean e-book, including scanned paper and Indian-language print (Sarvam Vision).
2. Builds a **Book Brain** (who, where, what happened, open questions, ideas) tied to page positions, behind a **spoiler wall**.
3. Detects the book's genre and each chapter's **traits**, and switches on the right **building blocks**.
4. Lets you read or listen (full-cast voices, mood music) in your language, and talk about the book by voice in another.
5. Hooks you with *the book's own curiosity* (sealed predictions, your own questions, echoes of earlier chapters) instead of points or guilt.
6. Brings it back to you daily (Today audio episode) so you remember it.

**Who it's for.** Lapsed readers in India; what sets us apart is reading and discussing a book in your own language.

**Guiding rule (Saarthak):** the reader must feel in control, never spoon-fed. Not everything has to be strictly logical, but everything must be cohesive, useful and sellable.

### Goals
- A judge can open the live link, pick a free classic and feel the product within 60 seconds, with no sign-up.
- The 2-minute demo shows at least six Sarvam products working in one flow.
- Every feature reinforces a named psychological principle (section 4).
- Score well on every judging question: does it work, Sarvam depth, usefulness, originality, polish.

### Non-goals
- Not a book store or a piracy tool: uploaded books stay private; only public-domain books are shared.
- No chapter summaries as a way to skip reading. Recaps exist only for pages already read.
- No points per page, no leaderboards, no guilt notifications.
- No non-Sarvam AI models.
- No native mobile app (the PWA covers phones).

---

## 2. Definitions

| Term | Meaning |
| --- | --- |
| **Book** | One title in a user's library: a clean text of chapters → passages → sentences, each with a stable **position** |
| **Position** | A sentence index across the whole book; the reader's current position is the spoiler limit |
| **Book Brain** | The structured map of a book built at import: people (aliases, relations), places, events and dates, threads and clues, ideas, terms and quotes, each with first-seen (and, where relevant, resolved/ended) positions |
| **Spoiler wall** | The rule and mechanism that nothing past the reader's position is ever shown, retrieved or sent to a model (section 5.2) |
| **Genre blend** | Book-level category scores from Prism; the top category sets the session loop, a second strong category adds its lenses |
| **Trait** | A chapter-level property detected by Prism (dialogue-heavy, defines concepts, argues a case, long description, action steps, worked examples, verse). Traits decide which blocks run where |
| **Building block** | One reusable module that powers many features across genres (section 5.3). A feature = block + type + trigger |
| **Lens** | A visual view over the Brain (relationship web, timeline, map, clue board, argument map, glossary, formula sheet), always behind the spoiler wall |
| **Session** | One sitting: Before → During → After → Between (section 5.4) |
| **Bite session** | A ~10-20 minute stretch ending at a natural break |
| **Breath mark** | A scene or section break; the only place prompts may appear |
| **Sealed envelope** | A reader's prediction with a confidence rating, sealed until the book resolves it |
| **Hmm pin** | A question the reader owns, which the book answers later; it chimes when the answer page is passed |
| **Echo hook** | A chapter-end prompt that reactivates an earlier moment that is about to matter |
| **Help dial** | Per-book setting deciding where help starts: Explorer (hints first), Companion (passage first, default), Guide (straight answer) |
| **Recall ladder** | The steps all help climbs: you try → point to the passage → hint → answer |
| **Today** | The daily 3-5 minute audio episode plus the spaced-repetition queue across all books |
| **Companion mode** | Reading a paper book while the app follows along: snap the page you're on to set your position |
| **Outside the book** | Content not from the book's text (era cards, research, author's world). Always labelled as such |
| **Free classics shelf** | Public-domain books pre-processed by us, open to anyone without sign-in |

---

## 3. Users and core journeys

### Persona
**Ananya, 27, Bengaluru.** Bought eight books last year, finished one. Reads English, thinks in Tamil. Commutes 40 minutes by metro. Abandoned *Pride and Prejudice* at chapter 9 because she lost track of who was who.

Also served: students with set texts in their mother tongue; parents reading to children; low-vision and low-literacy readers (audio-first).

### Journeys (each must work end to end)
1. **First visit (judge path):** open link → voice onboarding in her language (or skip) → free classics shelf → opening card with three silhouettes → reading or listening in under a minute.
2. **Comeback:** "Started this before?" → snap the old bookmark page → "Previously in *Pride and Prejudice*": tell what she remembers first, or just play the recap → full cast picks up mid-scene.
3. **Paper book in Tamil:** snap a page of a Tamil novel → companion mode sets the position → listens in English, asks by voice in Tamil → answers in Tamil voice, spoiler-free.
4. **Daily:** cliffhanger push at the end of the day → next morning the Today episode on the metro (offline) → one recall question, one envelope reveal.
5. **Upload:** sign in with Google → upload a PDF → chapter 1 opens in about a minute while the Brain builds ahead.

---

## 4. Design principles (the psychological spine)

### 4.0 Baseline: four drop-off pillars and one loop
Features are derived from **why people quit books**, not from a list of principles. Every feature belongs to exactly one pillar; psychology explains why the pillar works.

| Why readers drop a book | Pillar | What we do | Sarvam | Core features |
| --- | --- | --- | --- | --- |
| Can't get in: format, language, tired eyes, no time | **Reach** | Any book, any language, eyes or ears | Vision, Translate, Bulbul, Saaras | 1.1 any input, 1.4 companion snap, 2.4 listen, 2.7 translation, F1 full cast |
| Get lost: who's who, dense or old text | **Follow** | Understanding on request, never past your page | 105B, Prism | 5.1 Book Brain, 2.12 ask + help dial, 5.2 spoiler wall, F7 who's in this scene |
| Lose the pull | **Pull** | Questions the reader owns, which only the book closes | 105B, Prism | 2.11 hmm pins, 2.10 sealed envelopes, 2.9 echo hooks, T1 talk to a character |
| Forget after a break | **Keep** | The book comes back to you | 105B, Bulbul, Prism | 2.20 previously in, G1 Today, G2 one queue |

**One loop:** *Question → Read → Answer → Remember.* Every hook is a question the reader owns, and **the book is always the answer**: pins, envelopes and echoes are open loops that only reading closes; Today brings the closed loops back. Genre features are the same pillars tuned by traits (section 5.3); in the pitch they appear as "the system adapts", not as a list.

Every feature must reinforce at least one principle, and its presentation (UI, voice, timing) must reinforce the same one. Evidence and sources: `psychology.md`.

### 4.1 Five feelings the app keeps returning to

| Feeling | Principles | Examples |
| --- | --- | --- |
| **"I'm in charge"** | Self-determination theory (autonomy), reactance, sense of agency | Help dial, every feature optional, stop when you like, "who's in the scene" only on request, spoilers by choice |
| **"I need to know"** | Information gap, curiosity improves memory (Gruber 2014), resumption urge (Ovsiankina) | Opening silhouettes, hmm pins, echo hooks, open threads, lore codex, stop at a cliff |
| **"I called it"** | Pretesting effect, hypercorrection, competence | Sealed envelopes, reveal reactions, suspicion replay, decision points, guess the next step |
| **"I'm there"** | Narrative transportation, parasocial bonds, music and emotion | Full cast, mood music, soundscape, scene light, talk to a character, farewell card |
| **"This is mine"** | IKEA effect, investment, identity-based motivation, self-reference | Reader-signed cards, name your chapter, world rules notebook, my edition, library constellation |

### 4.2 Twelve rules every feature follows
1. **The reader steers.** Every feature optional, explainable, switch-off-able. The AI acts when asked or at agreed moments. *(SDT, reactance, agency)*
2. **Guide, don't tell.** Help climbs the recall ladder, starting where the help dial says. *(Bastani et al. 2025: answer-giving AI made students 17% worse; hint-giving didn't)*
3. **Guess before you're told.** Predictions, decision points, optional "guess first". *(Pretesting, hypercorrection)*
4. **Never fill a gap the reader didn't ask to fill.** Strict spoiler wall; threads show questions, not answers. *(Information gap)*
5. **Protect the scene.** Prompts only at breath marks; voices and music serve immersion. *(Transportation)*
6. **Daily rhythm, not binge pressure.** Bite sessions and Today; bingeing allowed, never pushed. *(Horvath 2017; spacing)*
7. **End on a high.** Sessions end on a tease, a correct guess or a great line. *(Peak-end)*
8. **The reader builds it.** The app suggests, the reader confirms, names, pins. *(IKEA effect)*
9. **Inform, don't pay.** No points per page; feedback about growth and discovery. *(Overjustification)*
10. **Forgive.** Streak freezes; a lapse becomes a fresh start and a recap. *(Lally; fresh start effect)*
11. **Hand them the controls.** Pace, rewind, help level, language. *(Pace control and comprehension)*
12. **Grow a reader identity.** Show who they're becoming. *(Identity-based motivation)*

### 4.2a Guardrails from the psychology review (2026-12-27)
- **One prompt per breath mark.** At a chapter end at most one moment shows, in priority order: envelope reveal > echo hook > prediction > wrap-up. The others wait or go to Today. *(Prompt fatigue, transportation)*
- **Meaning over trivia.** Recall items ask why and what it meant, not names and dates; never graded as a score. *(Overjustification; testing effects were shown on facts, not stories)*
- **The text comes first.** Music and cast duck under narration; talk to a character is offered after reading a scene, never instead of it. *(Seductive details, displacement)*
- **Streak is opt-in** and the nudge is one per day at most, off by default for minors. *(Rule 6 vs G3/G4 conflict)*
- **Principle tags are honest.** IKEA effect only where the reader actually makes something (names, rules, notes), not for confirming a suggestion.

### 4.3 Dark patterns we never use
Nagging (max one push a day), obstruction (one-tap off, export your notes), forced action (no content behind quizzes), confirmshaming, fake urgency (forgiving streak), endless feed (natural stops). Under-18 profiles use declared choices only, no behavioural tracking (India's DPDP rules).

---

## 5. Core system

### 5.1 Book Brain
Built once per book by `sarvam-105b` with JSON-schema output, in reading order, always ahead of the reader's position (chapter 1 is readable in about a minute).

| Part | Contents | Feeds |
| --- | --- | --- |
| People and relations | Name, aliases, gender, age, voice, relationships with start/end positions | Full cast, talk to a character, relationship web, people map, interview, cards |
| Places, events, time | Places; events with dates or era; cause-effect links | Timelines, maps, journey line, era cards, decision points, where it happened |
| Threads and clues | Open questions, promises, clues, their resolve positions | Open threads, echo hooks, envelopes resolve, hmm pins, clue tracker |
| Ideas and terms | Key ideas, arguments, principles, formulas, hard/old words, quotes with speakers | Rulebook, debate, argument map, glossary, lore codex, word bank, flashcards |
| Passage labels | Per passage: dialogue (with speaker), narration, description, idea, argument, action step, example, verse | Traits, voice cast, fold/filter |

### 5.2 Spoiler wall (five layers)
1. **Filter before search:** only passages and Brain items at or before the reader's position can be retrieved.
2. **Other books:** library-brain links only to parts the reader has read; unread books are never discussed beyond the title.
3. **Prompt rule:** answer only from the given passages; matters for famous books the model already knows.
4. **Final check:** Prism judges whether an answer reveals anything later; if so, rewrite or decline.
5. **Future questions:** become hmm pins ("The book answers this. Keep it as your question?"), or in talk mode are refused in character.

Layers 3-4 reduce leaks but cannot guarantee none; we test them on well-known books. **Spoilers by choice:** a reader can explicitly unlock one answer, with a warning.

### 5.3 Traits and building blocks (Sid)
The product is a system that decides which experience fits where, so "all genres deep" is built from a few shared parts.

```
Book ──▶ 1. Understand ──▶ 2. Detect ──▶ 3. Decide ──▶ 4. Protect ──▶ Reader
         Book Brain        genre blend +  which blocks    spoiler wall
         (105B)            chapter traits run where        (filter + Prism)
                           (Prism)
```

- **Understand:** build the Brain and label passages.
- **Detect:** Prism scores book-level genre and chapter-level traits. Book traits set defaults; chapter traits add extras (a philosophy sermon inside a novel switches on concept help for that chapter only).
- **Decide:** each feature declares what it needs ("needs dialogue"). The system picks features per chapter, caps how many show at once, and can say why ("lots of dialogue here → full cast on"). The reader can switch anything on or off.
- **Protect:** every block reads the Brain through the spoiler wall.

| Block | What it does | Fiction | Biography / history | Self-help | Ideas | Academic |
| --- | --- | --- | --- | --- | --- | --- |
| **Reminder** | Who/what/where, on request | Who is Ravi? | Who was Gokhale? | This is the habit-stacking rule | What did "ressentiment" mean? | What's a Laplace transform? |
| **Claim check** | Prism yes/no against the text | Spoiler guard | "Did he really say this?" | Spoiler guard | "Does the author say this?" | Answer grading |
| **Voice cast** | Bulbul voices by role | Full cast | Author voice + quoted people | One narrator | One author voice | One narrator |
| **Fold / filter** | Optional compact views | Long descriptions folded | Context folded | "Just the ideas" | "Just the arguments" | "Just the steps" |
| **Recall** | Memory items to Today | Character facts, threads | Decisions, era cards | Rulebook, experiments | Concept cards, positions | Flashcards, formulas |
| **Converse** | Voice/chat persona grounded at position | Talk to a character, book club | Interview at that age, letters | (Teach-back) | Debate, steelman, thinkers' table | Teach the curious kid |
| **Lens** | Visual Brain views | Relationship web, map, threads | Timeline, people map, real map | Checklist | Argument map | Formula sheet |
| **Moment** | Prompts at breath marks | Envelopes, echoes, reveals | Decision points | Try-it, when-then | Mind-shift meter | Guess the next step |

**Fold / filter rule:** off by default. When on, a folded passage shows as a one-line stub ("▸ The valley at dawn, 40 s") and **the reader can always tap to read or hear the full description**. Nothing is ever removed.

A new genre = a new column of settings, not new code.

### 5.4 Session loop + palette
Every book follows one rhythm; genre changes what fills each slot. Every tool is also reachable from a menu (palette) at any time.

| Moment | What happens |
| --- | --- |
| **Before** | "Previously in <title>" (tell-me-first or recap), open threads, era card (biography), rulebook (self-help) |
| **During** | Read or listen; ask; lenses; moments at breath marks only |
| **After** | 60-90 s skippable wrap-up: one genre moment (name your chapter, decision compare, pick an experiment, quiz); optional journal note; "stop at the cliff or one more scene?" |
| **Between** | One cliffhanger push a day; Today episode; experiment check-ins |

### 5.5 Five patterns (one mechanism, every genre)
| Pattern | Definition | Principle |
| --- | --- | --- |
| **P1 Recall ladder** | You try → point to the passage → hint → answer; starting step from the help dial; the answer is always one tap away | Guide, don't tell |
| **P2 Sealed envelope** | Any guess + one-tap confidence, sealed until the resolving page; cracks open with a sound | Pretesting, hypercorrection, discovery reward |
| **P3 Hmm pin** | A reader-owned question answered later by the book; chimes on the answer page | Information gap, resumption urge |
| **P4 Reader-signed Brain** | The app suggests (character, rule, clue); the reader confirms, nicknames, pins | IKEA effect |
| **P5 Breath marks** | Prompts only at scene/section breaks | Transportation |

---

## 6. App layout

### 6.0 First run, the bottom bar, glimpses and envelopes (agreed 28 Dec; supersedes anything below that disagrees)
Full decisions, word for word, in `FIRST_RUN_PLAN.md`. A stranger test showed the tutorial was too long and the prompts made no sense without context; the rule is now the four laws: **obvious, easy, attractive, satisfying**. No feature is removed; each one reaches the reader at its own moment.
- **Accounts:** sign in first, on one screen (Google, or email and password through Firebase). There are no guests, and guest data has been deleted. Email accounts can read at once but must verify before posting. Age band is one tap at sign-up. A shared demo login exists for judges and is not shown in the UI.
- **First minute:** pick a public handle (three suggestions from your name, or type one), then language (one tap), then pick from the three best covers ("Hear it" plays the first line in full cast), then page 1. Nothing else is asked up front; personal details are asked at the moment they matter, and remembered.
- **Reader:** only the page, plus one bottom bar `◀ · Listen · Ask · Tools · Aa · ▶` on every device. Pages turn by tap zones, swipe or a Next button, and each new page starts at the top. Holding any line opens one menu (keep, keep word, voice note, comment, ask, I'm lost here, what's going on here, hear it read, hear it in Hindi, make a prediction, share card). The desk shows the 3 tools picked for this book and chapter, each with its reason; every other tool sits below, grouped.
- **Glimpses** (no input needed: world/history, a word, then and your city, a new person, a change of narrator, readers stopped here, a recap after a break) appear in the margin on laptops and above the bar on phones, without stopping the reading. **Envelopes** (anything that needs input: guess, wonder, pin, a line for future you, hot seat, book club, try it, practice, debate) float closed and glow ("I want to ask you something"). An open envelope says who is asking and why, quotes the line, and offers one action with its payoff, plus "Not now" and "Never this kind". At most one envelope per chapter, and none on page 1. Frequency is the reader's choice (default: often), with separate off switches for glimpses and questions in Aa and Settings. The first glimpse asks the reader to choose. Only three things may interrupt: a sealed guess comes true, a pinned question is answered, a friend's voice note on this line.
- **Memory:** learned from what readers say (with an undo chip), asked at the moment it matters (city at the first custom, talk language at the first Ask; never a daily goal or a reading time: the goal has a default in settings and the nudge time is inferred), all of it visible and editable on a memory page. Health, religion, caste, politics, money and relationships are never stored.
- **Language** chosen once drives every AI reply, every voice and the app's own screens.
- **Story map exposure** (the Book Brain's name on screen): a live counter in the bar, a reveal at the end of chapter 1, "see in the Story map" on every name card, and a Story map line on Today and in the Library. It counts up to the reader's line, not just finished chapters.
- **Names on screen:** "Story map" (not Brain), "Make a prediction" (the action of sealing a guess), "Hands-free" (mic commands), "Today's reading" (the session heartbeat), "Cream page" (the light theme). Voice commands still understand the old words. The people panel beside the page shows names and state only, no codes or graphs; phone tabs have icons, with the ribbon on the current one.
- **Chapter end:** at most one envelope, then "Stop at the cliff, or one more?" The streak is kept by 5 minutes of reading; the daily goal is a separate ring.

### 6.1 Navigation
Four tabs (bottom bar on phone, top on desktop): **Today · Library · Community · You**. Chats live inside Community (Rooms · Chats · Friends). The reader opens full-screen with its own bottom bar (6.0).

| Tab | Purpose |
| --- | --- |
| **Today** (home) | New reader: pick your first book. Returning: the door back in, the feed, words to review |
| **Library** | The room's shelf and your shelf, catalogue, add a book |
| **Community** | Book rooms by chapter, chats (people and characters), friends |
| **You** | Your reading life: constellation, streak and goal ring, memory, rulebook, kept lines and words; settings behind the gear |

### 6.2 Screens
| Screen | Contents |
| --- | --- |
| **Onboarding** | Voice-first in the chosen language: reading language, talk language, daily goal; skippable; "try a classic" without sign-in |
| **Library** | Covers as shelf cards; "Add a book" (upload / scan / companion mode); free classics shelf; import progress shown as the waking-Brain constellation |
| **Import / scan** | Smart capture camera (edge detection, retake prompts), page check report, title/author/cover confirm, genre blend confirm |
| **Opening card** | Three silhouettes from chapter 1; optional "why this book?" voice line; narrator audition for single-voice books |
| **Reader** | Paginated text; listen bar (play, speed, 10 s rewind, tap sentence to jump); hold-to-talk button; language toggle (translated / parallel / code-switch dial); lens side panel (2-3 by genre); margin marks (envelopes, pins, echoes); breath-mark prompts; scene light background |
| **Lens panel / Book Brain page** | Relationship web with time slider, timeline, maps, threads board, clue board, glossary/lore codex, argument map, formula sheet; cards to sign |
| **Talk** | Character or persona picker (only characters met so far), voice chat, two-character hot seat |
| **Envelope drawer** | Sealed predictions with confidence; opened ones with outcomes |
| **Wrap-up** | Genre moment, heartbeat (optional), stop or one more scene |
| **Today: your next sitting** | One question: "How long do you have?" 5 / 15 / 30 min (or just listen). The app composes the sitting as a thread of up to four beads, skipping what isn't needed: warm-up ("previously in", only after 2+ days away) → pull one thread (one meaning-based recall question) → read or listen to the nearest breath mark that fits the time → end on a knot (envelope reveal) or a cliff. "Just listen" plays the audio episode. One line for loose threads across books. Remembers the reader's own slot ("your metro sitting") |
| **Export** | PDF or EPUB, original or translated language |

### 6.3 Look and feel: the reading room (rewritten 28 Dec)
**Why rewritten:** Saarthak, 27-28 Dec: the patched UI still felt static and arbitrary (gold light, a confusing right edge, a toolbar of icons "just there", pins and envelopes that were only labels, a glaring graph). The whole frontend is rewritten from scratch on Vite + React; the backend stays.

**Mood: a reading room at night.** Dark mode first: a deep maroon-black room, warm white light (a reading lamp's white, never gold), maroon in the shadows and for everything that is *yours* (seals, pins, ribbons). Light mode: a deep maroon room around white pages. Fine grain, soft vignette, slow dust in the light. EB Garamond for the book and headings, Manrope for the interface.

**Everything expresses itself through motion, always on the reader's command:**
- **The book is a book.** Pages turn with a curl you can drag (or arrow keys); a silk ribbon marks your place.
- **Hmm pins actually pin.** Select a line (or tap the margin) and pin a question: a maroon pin drops into the margin with a spring and a shadow, holding a small paper note that sways. When the book answers, the pin pops out and the note unfolds with the answer.
- **Sealed envelopes actually seal and open.** Your guess is written on a card, slides into an envelope, the flap folds, wax is stamped. On reveal the seal cracks in two, the flap lifts, the card rises: your guess beside what happened.
- **Tools come to the text.** Selecting words brings a small floating bar (ask, pin, explain, talk to the speaker). A short dock at the bottom holds only what you reach for (listen, ask by voice, people, Brain) and wakes with a spring when the pointer comes near.
- **Your desk at the right edge.** A drawer, clearly labelled, slides out on hover or tap: your pins, sealed envelopes and open threads as objects. It replaces the old fore-edge strip.
- **Characters enter and leave.** Cameos slide into the left margin when a person is in the scene and fade out when they leave; the one speaking glows. Tap to talk.
- **The Brain is a calm web.** A soft 2D web of cameos with thin white threads that settle with gentle physics; hover lights a person's ties and dims the rest. No bloom, no glare. A map in ink, a timeline, your threads.
- Reduced-motion settings replace movement with fades. Nothing moves beside the text while you read; motion happens on your action or at a breath mark.

### 6.4 The living page (from 27 Dec; rules and evidence in `ui-psychology.md`)
**Problem (Saarthak, 27 Dec):** every feature works, but its benefit is not *felt*. The Brain is behind a button, so it is never seen; talk to a character is hidden behind a key; the page looks like any e-reader. Reading must feel anything but mundane.

**Principle: calm technology.** Information lives at the periphery and moves to the centre only when the reader reaches for it or the story earns it (Weiser and Brown). The reader always sees *that* something is there before they see *what*; opening it is their choice. Nothing covers the text uninvited; everything fades if ignored.

| Layer | What the reader feels | How |
| --- | --- | --- |
| **Ambient light** | The room changes with the story | A soft lamp behind the page takes its colour and warmth from the scene (candle, dawn, rain-grey, ballroom gold), with surface grain, slow diffusion and vignette. Crossfades over seconds at scene changes; static under reduced motion |
| **Soundscape** | Being there | On by default in every book: generative music in the browser plus texture layers (rain, fire, wind, crowd, sea, birds, carriage) picked from the scene's place, time and mood. Starts at the first tap (browsers block autoplay); one tap mutes for good |
| **Living names** | The Brain is present on the page | Names the reader has already met carry a faint dotted underline. Tapping one opens a presence card: who they are *so far*, how they relate to the reader's own pins and guesses, and "Talk to them". Places work the same way |
| **Presence rail** | Characters are in the room | Characters in the current scene appear as small lit initials in the left margin; the speaker glows while the cast reads. Tap = talk to them. Ask-any-character is always one tap away in fiction |
| **Wisps** | The book noticing things with you | At most one ember per page drifts into the margin when the engine has something worth noticing (in priority order: your pin is close to an answer, a character returns after a long gap, a clue you pinned resurfaces (mystery), a line echoes an earlier one (quoted exactly, tap jumps back), a word meant something else then, the mood turns). Tap: one line, then the full tool if wanted. Ignore: it fades by the page's end. Mutable |
| **Pondering stops** | Being moved, not quizzed | One emotionally loaded passage per chapter (chosen by the Brain) gets a slow glow; when the reader reaches it, a single open question appears beside it ("Would you have said yes?"). Answer by voice or text, seal it as a guess, or keep reading. Counts as that breath's one prompt (4.2a) |
| **Brain tab** | The whole book in your head, visible | A full-screen tab: a 3D relationship graph (people as lit nodes, ties as threads that grow as you read), a map of places with your path through them, a timeline of what you have read, and your open threads. Strictly bound to the spoiler wall |
| **Library brain** | Your reading life connected | Across books: shared themes, echoes and people who resemble each other, as threads between spines |
| **Narrator** | A storyteller, not a screen reader | Expressive voice, pace and pitch shaped by the scene's mood; dialogue in character voices (full cast) |

**Dynamic by default.** A per-book *reader model* (what the reader asks about, pins, guesses, skips, lingers on, and their stated mood and goal) steers every feature mid-read: which wisp appears, which lens wakes, how deep answers go, which pondering stop is chosen, and what Today composes. Features keep their core idea; the reader model only changes *when* and *how* they show.

**Reader-model adaptations (built 27 Dec, R3).** Each adaptation announces itself with an animated "adapted · why" chip, and You shows the whole model ("How it reads you") with a log of every adaptation. Five more places where the reader model (`/books/{id}/reader/profile`: favourite people, open curiosities, interests, pace, depth, prompt appetite) should change *how* a feature shows, never *what* it is:

| # | Feature it tunes | Signal | Change | Principle |
| --- | --- | --- | --- | --- |
| RM1 | Pondering stops | depth (light / medium / deep) | Light: a stop every other chapter, one short question. Medium: as now. Deep: the same stop plus one follow-up after the reader answers | Flow (challenge matched to the reader) |
| RM2 | Wisps | pace + prompt appetite | Slow, willing readers: up to one per page. Fast readers or those who let wisps fade: one per chapter at most, and only the strongest kind (pin near answer, returning character) | Calm technology; ignoring counts as an answer |
| RM3 | "Previously in…" (1.14, 2.20) | time since last sitting | Under a day: just the last line. 1-3 days: short recap. Over 3 days: full recap, chapter by chapter, with "tell me first" offered | Retrieval matched to forgetting |
| RM4 | Brain web (F10) | favourite people | The web opens on the person the reader asks about most, already lit, with their dossier ready | Self-reference |
| RM5 | Sealed envelopes (2.10) | open curiosities | When the reader has an open "will…/does…/who will…" question of their own, the offered envelope uses it instead of the Brain's suggestion | Self-reference, pretesting |

**Every kind of book gets its world.** Fiction: scene light, cast, characters to talk to. Biography and history: the era's light and sound, the subject at the reader's own age. Self-help: the reader's own rulebook growing at the margin. Academic and ideas: the argument's shape drawn as you read, thinkers to argue with. Poetry and plays: recital, roles, the line's sound. Children's: read-along glow and storyteller voice.

---

## 7. Features

Tiers set **build order** (all tiers are in scope, 2026-12-27): **P0** engine + demo path · **P1** genre depth · **P2** last. Type: R = Read better, L = Learn better. Pillar per section: 7.1 Reach · 7.2 mixed (see 4.0) · 7.3-7.8 genre tuning of Follow and Pull · 7.9 Follow · 7.10 Pull · 7.11 Reach · 7.12 Keep. IDs match `features.md`, which holds fuller descriptions.

### 7.1 Ingest
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| 1.1 | Any input | P0 | R | PDF (text layer read directly), EPUB, TXT; image pages and photos → Sarvam Vision | Ability (low friction) |
| 1.2 | Read instantly, Brain builds ahead | P0 | R | Chapter 1 in ~1 min; Brain stays ahead of the reader | No wait, no drop-off |
| 1.3 | Smart capture | P1 | R | Edge detection, crop, curl flattening, spread split, blur → retake | Ability |
| 1.4 | Companion mode / snap-to-position | P0 | R | Snap the page you're on; matched to the text; becomes your position | Autonomy |
| 1.5 | Digitise mode | P1 | R | Batch-snap pages into an e-book | Ownership |
| 1.6 | Mixed-language pages | P1 | R | Language detected per page/paragraph | Ability |
| 1.7 | Auto title, author, cover | P1 | R | Read from the title page; one-tap confirm | IKEA-lite |
| 1.8 | Waking Brain progress | P1 | R | Import shown as a constellation gaining unnamed silhouettes | Anticipation, endowed progress |
| 1.9 | Already on the shelf? | P1 | R | Processed classic opens instantly | Ability |
| 1.10 | Page check report | P1 | R | Unreadable pages listed with one-tap retake | Honest failure handling |
| 1.11 | Genre blend | P0 | R | Prism category scores; user can edit | Relevance |
| 1.12 | Bite sessions | P0 | R | ~10-20 min sessions at natural breaks | Spacing |
| 1.13 | Export PDF / EPUB in any language | P1 | R | Original or translated; uploads for private use only | Ownership; India angle |
| 1.14 | Pick up where you stopped | P0 | R+L | Snap/scrub to old page; "Previously in <title>": tell me first or just recap; depth choice | Endowed progress, retrieval by choice |

### 7.2 General (every book)
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| 2.1 | Opening card: silhouettes + "why this book?" | P1 | R+L | 3 shadowed chapter-1 elements light up when met; "why I started" plays on the last page | Curiosity gap, self-reference, peak-end |
| 2.2 | Narrator audition (single-POV books) | P1 | R | Pick from 3 voices for memoir/non-fiction; fiction uses the cast | Autonomy, parasocial |
| 2.3 | Head-start progress | P1 | R | Never 0%; chapter-level goals | Endowed progress, goal gradient |
| 2.4 | Read aloud, synced | P0 | R | Listen and read, shared position, sentence highlight, paginated | Transportation; paging > scrolling |
| 2.5 | Pace controls | P0 | R | Speed, 10 s rewind, tap to jump | Pace control |
| 2.6 | Voices by genre | P0 | R | Cast / author + quoted / narrator | Transportation |
| 2.7 | Translation, rolling + parallel | P0 | R | Ahead of position, cached; translated / side by side; tap to flip | Autonomy |
| 2.8 | Code-switch dial | P1 | R+L | 20% dialogue → 60% paragraphs → 100% whole book in the weaker language | Flow, identity |
| 2.9 | Echo hooks | P0 | L | Chapter-end bell recalls an earlier moment about to matter; payoff plays your answer; strength setting | Retrieval, spacing, curiosity |
| 2.10 | Sealed envelopes | P0 | L | Guesses + confidence, sealed until resolved; confident misses return in Today | Pretesting, hypercorrection |
| 2.11 | Hmm pins + "wait for the book" | P0 | R+L | Mark curiosity; future questions become pins that chime on the answer | Information gap |
| 2.12 | Ask anything (help dial decides) | P0 | R | Typed/spoken, any language, source passage shown, ladder start from the dial | Guide don't tell |
| 2.13 | Read in one language, discuss in another | P0 | R | Ask in Telugu/Hinglish about an English book | Relevance |
| 2.14 | Rewind to the moment | P1 | R | "Go back to when she found the letter" + back chip | Agency |
| 2.15 | Spoilers by choice | P1 | R | Explicit one-answer unlock with warning | Autonomy |
| 2.16 | Reader-signed cards | P1 | L | Confirm and nickname characters; nicknames work everywhere | IKEA |
| 2.17 | Lenses: panel + Brain page | P0 | R | 2-3 genre lenses beside the text; full page for exploring | Competence |
| 2.18 | Fold / filter | P1 | R | Off by default; folded stubs always expandable to the full description | Autonomy |
| 2.19 | Book journal | P1 | L | Voice notes (Dictate) → personal summary | IKEA, self-reference |
| 2.20 | "Previously in <title>" on every return | P0 | L | Tell-me-first or recap, by choice | Retrieval |
| 2.21 | Session wrap-up | P1 | L | 60-90 s skippable genre moment, only after sittings of 10+ min | Retrieval, peak-end |
| 2.22 | Stop at a cliff / one more scene? | P1 | R | Choice at natural stops; suggests stopping after tension | Resumption urge |
| 2.23 | Session heartbeat | P2 | R | Optional tension line of today's pages with the peak replayable | Peak-end |
| 2.24 | Library brain | P1 | L | Optional notes linking to your other books and interests | Elaboration |

### 7.3 Fiction (all sub-genres)
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| F1 | Full cast | P0 | R | Distinct voice per character, emotion by scene | Transportation |
| F2 | Mood music | P1 | R | Prism mood → royalty-free tracks; subtle; off switch | Music and emotion |
| F3 | Ambient soundscape | P2 | R | Rain, crowds, bells, cued by scene | Transportation |
| F4 | Scene light | P2 | R | The horizon glow follows the scene's time, mood and weather inside the maroon + white palette only: brighter for day, low maroon for night, flicker for candlelight, a far flash in storms | Transportation |
| F5 | Breath marks rule | P0 | R | Prompts only at scene breaks | Transportation |
| F6 | Cliff bookmark | P1 | R | Resume one beat before where audio stopped | Resumption urge |
| F7 | Who's in this scene (button only) | P1 | R | 2-4 present characters, only when tapped | Load reduction, autonomy |
| F8 | Name your chapter | P1 | L | Your titles form the contents page | Generation effect, IKEA |
| F9 | Open threads board | P0 | L | Open mysteries/promises at your page; pins live here | Resumption urge |
| F10 | Time-scrub relationship web | P1 | L | Relationships with a time slider | Visual memory |
| F11 | AI book club | P2 | L | Fan, critic, theorist voice discussion after a part | Relatedness |
| T1 | Talk to a character | P0 | R | Answers in voice, knows only your page | Parasocial |
| T2 | Spoilers refused in character | P0 | R | "You'll see soon enough, my friend" | Transportation |
| T3 | Characters remember you | P1 | R | Recall your earlier chats | Relatedness |
| T4 | Two-character hot seat | P2 | R | Same question, two voices disagree | Elaboration |
| T5 | Reveal reactions | P1 | L | Fires only if you'd pegged them, at the reveal | Hypercorrection, peak-end |
| T6 | Farewell card (optional, off by default; parked for discussion) | P3 | L | When a character you talked to leaves: last line + your chats | Parasocial closure |
| FS1 | Glossary + lore codex unlocks (fantasy) | P1 | R+L | Terms locked until the book explains them | Information gap |
| FS2 | Places/factions map + journey line (fantasy) | P2 | R | Route draws itself as you read | Goal gradient |
| FS3 | World rules notebook (fantasy) | P2 | L | Your rules; "did that break a rule you wrote?" | IKEA, prediction error |
| M1 | Clue tracker (mystery) | P1 | R | Clues you pin | IKEA |
| M2 | Suspect board + suspicion replay (mystery) | P1 | L | Sliders; replay at the reveal | Hypercorrection |
| M3 | Predict the twist (mystery) | P0 | L | Whodunit envelope (uses 2.10) | Pretesting |
| M4 | Fair-play check (mystery) | P2 | L | "3 clues pointed here, you pinned 2" | Competence |
| RD1 | Relationship map (romance) | P1 | R | Uses F10 | Visual memory |
| RD2 | Relationship weather (romance) | P2 | R+L | Sun/cloud/storm per link; forecasts as envelopes | Pretesting |
| RD3 | First impressions (all fiction) | P1 | L | At a character's first scenes, tap one word for them; at a turning point the presence card shows your old word beside now ("you said *proud*. Still?") | Self-reference, hypercorrection |
| C1-C2 | Old words inline, historical background (classics) | P1 | R | Tap for meaning; era context labelled | Flow, elaboration |
| C3 | Then-and-now converter (classics) | P1 | R | "Four annas ≈ ₹X today" | Self-reference |
| C4 | Author's world card (classics) | P2 | R | The author's own era, labelled | Elaboration |
| C5 | Then vs your city (classics) | P2 | R | Customs mapped to your life | Self-reference |
| C6 | Word bank (classics) | P1 | L | Tapped words → spaced deck | Spacing |
| K1 | Expressive narration, picture-word meanings, fun questions (children's) | P1 | R | As named | Transportation |
| K2 | Your turn, storyteller (children's) | P2 | L | Child predicts aloud; sound shelf of recalled voices | Pretesting, retrieval |
| K3 | Read-along glow (children's) | P2 | R+L | Words light up as the child reads correctly; no stars, no scores. Word timing: estimated or exact (Saaras alignment), chosen in settings | Competence |
| K4 | Sound-effect taps (children's) | P2 | R | Tap the cow to hear it | Delight |

### 7.4 Biography, memoir, history
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| B1 | Life timeline, people map, "what was happening then" | P1 | R | Context labelled outside the book | Elaboration |
| B2 | Era mind-mashup | P1 | L | "What the world felt like" card per period | Elaboration |
| B3 | Mind in its time | P1 | R+L | The person's state at a moment (from the book) against the era's social/psychological climate (labelled) | Elaboration, empathy |
| B4 | Decision points + agreement ledger | P0 | L | "What would you do?"; tally "you and Gandhi chose alike 6 of 11" | Pretesting, self-reference |
| B5 | Interview them at that age | P1 | R | Talk to the person as of your page | Parasocial |
| B6 | Letters across time | P2 | L | Your letter at a decision point; reply on the last page | Resumption urge, peak-end |
| B7 | Where it happened | P2 | R | Real map with present-day places | Place memory |

### 7.5 Self-help
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| S1 | Takeaways, checklist, worked examples with your numbers, reflection questions | P1 | R | As named | Self-reference |
| S2 | Research behind it | P2 | R | Supports / mixed / contradicts at key claims; from a curated source list per book (no invented citations; claims without a listed source say so) | Critical reading |
| S3 | Try-it experiments + when-then chip | P1 | L | 1-day experiments; your own if-then plan quoted back in the nudge | Implementation intentions |
| S4 | My rulebook → My edition | P1 | L | Your verdicts; a one-page edition in your words | IKEA, identity |

### 7.6 Academic
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| A1 | Formula sheet, step-by-step, code explained, compare concepts, flashcards, practice tasks, quizzes | P1 | R+L | As named | Retrieval, spacing |
| A2 | Guess the next step | P1 | L | Blurred next line; predict; Prism scores closeness | Pretesting, generation |
| A3 | Teach the curious kid | P2 | L | Explain to a persona; one follow-up on what you missed | Self-explanation |
| A4 | Confusion pin | P1 | L | "??" on a paragraph; comes back later, often resolved | Desirable difficulty |
| A5 | Exam mode | P2 | L | Spacing planned back from a test date | Spacing |
| A6 | Shaky map | P1 | L | In the Brain tab a concept glows steadily only once you have explained or used it after a delay; read-but-untested flickers; confident misses are marked. Growth, never a score | Metacomprehension, delayed self-test |

### 7.7 Ideas, philosophy, essays
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| I1 | Argument map, counterpoints, analogies, jargon explainer | P1 | R | As named | Elaboration |
| I2 | Debate the author + mind-shift meter | P1 | L | Agreement 0-10 before/after; your view's line over the book | Self-reference |
| I3 | Steelman me | P2 | L | Strongest author-side case from the book; you rebut | Elaboration |
| I4 | Thinkers' table | P2 | L | A thinker from another book you read answers this author | Relatedness |
| I5 | The other voice | P1 | R+L | Passages voicing the opponent get a second voice and a side-lit margin; on the first few: "Who is speaking: the author or the one they will answer?" | Pretesting, signalling |

### 7.8 Poetry and plays
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| P1 | Line meanings, expressive recital, voice per role, read one role yourself | P1 | R | As named | Transportation |
| P2 | Many readings of a line | P1 | R | Several interpretations; pick or add your own | Autonomy |
| P3 | The line that hit you | P2 | L | Your anthology; a "morning line" in Today | Self-reference |

### 7.8a Indian epics and mythology
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| EP1 | Who is telling this | P1 | R | A thin nested thread shows the frame (narrator inside narrator); the narrator's voice shifts per layer | Structure signalling |
| EP2 | The way I heard it | P1 | L | Before a famous episode, optionally say how you know it (voice, any language); afterwards see where *this* telling differs, comparing only your words with this text. Never invents other tellings or ranks them; respectful tone | Self-reference, prediction error |

### 7.9 During reading
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| D1 | Hold-to-talk + magic word (magic word on/off in settings, foreground tab only) | P0 (hold) / P2 (magic word) | R | Commands ("who is this", "go back", "translate") and questions | Agency |
| D2 | Inline moments | P0 | L | Envelopes, decision points, old words, at breath marks | Pretesting |
| D3 | Guess-first fork | P1 | L | "Let me guess first" / "Just tell me" on why-questions | Pretesting, autonomy |
| D4 | Dynamic moments | P1 | L | Reveal reactions, farewells, echo payoffs, seal cracks, pin chimes fire only when the reader's actions meet the story | Prediction-error reward |

### 7.10 Sharing (your words, never the book's pages)
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| SH1 | Take card | P1 | R | Capped quote + 10 s cast clip + your take | Identity; feeds social posts |
| SH2 | Guess duel | P2 | L | Sealed predictions between friends; open at the resolving page (free classics) | Relatedness |
| SH3 | Page-locked voice notes | P2 | R | A friend's note goes to your friends as it is saved and announces itself anywhere in the app; it plays once you reach the page, translated (free classics) | Curiosity, relatedness |
| SH4 | Recommend with a sealed hook | P2 | R | Recommendation carries a sealed question | Curiosity |

### 7.11 Personalisation
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| PE1 | Voice onboarding | P0 | R | Reading language, talk language, daily goal, by voice | Autonomy |
| PE2 | Help dial | P0 | R | Explorer / Companion / Guide per book | Guide don't tell, flow |
| PE3 | Reader profile | P1 | R | Languages, goal, interests, history | Self-reference |
| PE4 | Age bands | P1 | R | <13 / 13-17 / 18+; declared choices for minors (DPDP) | Flow, safety |
| PE5 | Your-world analogies | P1 | R | Examples from your city, job, interests | Self-reference |
| PE6 | UI in 11 languages | P1 | R | Interface follows your language | Relevance; language points |
| PE7 | Accessibility mode | P1 | R | Large text, voice navigation, screen-reader labels | Ability |

### 7.12 App-wide
| ID | Feature | Tier | Type | What it does | Principle |
| --- | --- | --- | --- | --- | --- |
| G1 | Today audio episode | P0 | L | Cold open on yesterday's cliffhanger, your clip, one recall question, one envelope reveal, a tease | Spacing, self-reference, peak-end |
| G2 | One Today queue | P0 | L | All memory items from all books, spaced repetition | Spacing |
| G3 | Daily streak + freezes | P1 | R | Freezes earned by reading; lost streak = fresh start | Softened loss aversion |
| G4 | Cliffhanger nudge | P1 | R | One PWA push a day, spoiler-free | Resumption urge |
| G5 | Library brain | P1 | L | Must-have; cross-book links (see 2.24) | Elaboration |
| G6 | Library constellation | P2 | L | People and ideas across your books as a linked sky | Identity, investment |
| G7 | Reading stats | P1 | R | Minutes, pages, books, words learned | Competence |
| G8 | Offline commute pack | P2 | R | Next session's text + audio downloaded | Ability |
| G9 | Free classics shelf | P0 | R | Pre-processed public-domain books, no sign-in | Low friction |
| G10 | End of a book | P1 | L | No special screen; "why I started" plays, envelopes crack, letters answered | Peak-end (light) |
| G11 | Accounts | P0 | — | Try first; Google sign-in (Firebase) to upload or save | Low friction |

### 7.13 Immersion pass (agreed 28 Dec)
Before porting the remaining features into the new UI, close the holes that break immersion and add the layers that make the app feel alive. Order: voice agent, immersion fixes, score + story animation, For-you feed.

| ID | Feature | Tier | What it does | Principle |
| --- | --- | --- | --- | --- |
| V1 | Voice agent | P0 | Own pipeline on our backend: browser mic → Saaras v4 realtime (WebSocket) → sarvam-105b with tool calling → app actions → Bulbul v4-flash streaming reply. Tools cover every tab and feature: turn/go to page, rewind to a moment, read aloud, pause, pace, ask, pin, seal a guess, talk to a character, open the Brain (any section), translate, recap, open the library or a book, Today. Multi-step requests are planned and run in order ("take me to where Darcy insults her, read it in Hindi, then let me ask him why"). Push-to-talk plus the magic word (D1). Speaking over the reply stops it. Character names are passed as key terms | Agency, ability |
| V2 | Call a character | P1 | A live voice conversation with a character (same pipeline, sarvam-105b-conversations for the reply, the character's Bulbul voice), bound to the reader's position | Parasocial, transportation |
| IM1 | Moments at breaks, in the margin | P0 | Moment captions fire only at breath marks or page ends and sit in the margin by their passage, never across the text | Calm technology |
| IM2 | Talk inside the page | P1 | The character steps into the margin; the page, light and sound stay; full stage only when asked | Transportation |
| IM3 | Synced listening | P0 | Next page's audio prefetched, sentence highlight follows the voice, the page turns itself | Transportation, paging |
| IM4 | Answers as marginalia | P1 | Ask answers appear as a margin note in the narrator's hand and voice, not a chat sheet | Transportation |
| IM5 | Varied moment wording | P1 | Moment lines are written from the scene and the reader's own actions, not templates | Novelty, self-reference |
| SC1 | Composed score | P1 | sarvam-105b writes a score per scene (key, tempo, intensity per passage, a short leitmotif per main character); the browser plays it on sampled instruments with CC0 ambience; a character's motif plays softly when they enter or speak; silence on the tense line, a swell at the pondering passage. Sarvam has no music model, so it composes and the browser performs | Music and emotion |
| SC2 | Genre narrators | P1 | Bulbul storytelling personas chosen by genre and mood (e.g. aditi_en_stories, rustom_en_suspense, shubh_en_audiobook), temperature for expressiveness | Transportation |
| AN1 | Story-beat animation | P1 | The page engine tags beats per passage (a letter, a storm, music, a door, a carriage, a death); reaching that passage plays a small motion in the margin or horizon; the horizon follows story time (dawn, evening, night); a live tension line in the margin | Transportation, dual coding |
| FY1 | For-you feed (absorbs Today) | P1 | Today becomes a personalised feed that keeps every Today element (next sitting, last thought, sealed guesses, recall, nudge) plus cards: a character "posts" as of your position, your highlighted line resurfaces, a one-line recall question, an envelope countdown, "Previously" as swipeable stories. Ranked by a taste vector (Sarvam embeddings of lingered passages, highlights, questions) and spacing due dates | Spacing, retrieval, self-reference |
| LC1 | Living covers | P1 | A book's cover grows with your reading: an ornament per person met, colour from the chapters' moods, a crack where you stopped | Endowed progress, ownership |
| MM1 | Mirror moments | P2 | When the story is about to meet something the reader told us (onboarding, journal, talks), a quiet margin note ties the two. Gated by a Decisions API yes/no probability; adults only; off switch | Self-reference |
| CR1 | Characters remember you | P1 | Characters keep a memory of each conversation and how the reader treated them; tone shifts accordingly; teach-back: "tell Jane what happened at the ball, she wasn't there" (recall disguised as role-play). Extends T3 | Relatedness, retrieval |
| RA1 | Read aloud yourself | P1 | The reader reads aloud; Saaras realtime with word timestamps follows the voice, highlights the current word and turns the page hands-free; gives children's read-along (K3) exact timing | Fluency, agency |
| VC1 | Your voice, cloned | P2 | With explicit consent, Sarvam instant voice cloning (10-15 s sample) lets a parent's voice narrate children's books, and replays the reader's own pondering answers at the payoff in their voice. Consent screen, delete any time, never for other people's voices | Relatedness, self-reference |
| TR1 | Register dial + roman script | P1 | Mayura modes per book: classic formal, modern colloquial (e.g. Hinglish), code-mixed; output in native or roman script for readers who speak a language but read Latin script. Feeds 2.7/2.8 | Ability, identity |

### 7.14 Social: accounts, friends, chats, forums, spoiler-sealed (agreed 27 Dec; API in `backend/SOCIAL_API.md`)
Any book can be social, never its text: items may quote at most 25 words with a chapter; friends read from their own copy. One community per *work* (same title + author), so copies line up.

**Spoiler rule:** every item carries its book and the furthest chapter it references (the author picks; sarvam-105b may raise it, never lower). Anyone below that chapter sees a sealed card, not the content, unless they turn protection off for that book or everywhere (Settings), or open one item anyway.

| ID | Feature | What it does | Principle |
| --- | --- | --- | --- |
| SO0 | Accounts + profiles | Sign-in first: Google or email/password (Firebase); no guests (28 Dec), @handle, avatar, bio, now reading; shelf/lines/progress friends-only unless made public | Low friction, autonomy |
| SO5 | Friends | Requests, invite links, search, block, report | Relatedness, safety |
| SO1 | DMs + book clubs | Real-time chat (WebSockets): text, voice notes (Saaras transcript, optional translation via Sarvam Translate + Bulbul), shared lines; clubs around one book with a shared pace and a weekly AI prompt from chapters everyone has passed | Relatedness, spoiler wall |
| SO2 | Send a line | Select a line, send it with a note or a voice note; it glows in the friend's margin when they reach it | Relatedness, curiosity |
| SO6 | Book forums (Wattpad + Reddit) | A community per book: posts with flairs (theory, question, discussion, fan take, meme, review), votes, threaded comments, an auto thread per chapter, paragraph comments with counts in the margin | Relatedness, elaboration |
| SO7 | Moderation | sarvam-105b screens public text in any language; report, block, rate limits; no public posting under 13 | Safety |
| FY2 | For you, social | Adds friends' progress and lines, forum highlights at or below your chapter, book discovery from readers like you, and swipeable reels (lines with cast audio, character posts, theories) | Spacing, relatedness |
| YO1 | You page | Favourites (lines, pages, posts, comments, messages) grouped by book; public profile; your notes and voice across books. Analytics ("How it reads you", stats) move to Settings → Your data | Ownership |
| SO3 | Read Jam (later) | Live co-reading over the same socket; designed now (`backend/app/social/READ_JAM.md`), built after the deploy | Relatedness, transportation |
| SO4 | Character posts | Characters post in your feed as of your position; replying opens a talk (built, FY1) | Parasocial, spacing |

---

### 7.15 Tools that come out on their own, Their world, catalogue, richer reels (agreed 27 Dec)
**Tools offer themselves (TO1).** Desk tools stay on the desk, and the ones below also surface on their own as a margin offer when the page calls for them (a tense two-person scene, a clue, a new word, a chapter end). One offer at a time, only at a pause; no fixed cap, but the pace adapts to the reader: offers they open come more, offers they let pass come less, and any tool can be muted per book. Each offer says why it came ("a new person just walked in").

| Category | Offers itself |
| --- | --- |
| Every book | Word bank (an unusual word), People you've met (a new person), Heartbeat (the tensest moment), Who is telling (the narrator changes) |
| Fiction | Hot seat, Clue tracker (mysteries), Book club (chapter end), plus Relationship weather, World rules (fantasy), Fair-play check (mysteries) |
| Life and history | Their world (new, below), Interview them, Letters across time |
| Self-help | Takeaways (chapter end), Try it today, My rulebook |
| Academic | Guess the next step, Teach the curious kid, Study pack (chapter end) |
| Ideas | Debate the author, Thinkers' table |
| Poetry and plays | Voices by role / Recital |

**Their world (TW1).** Lives and histories: when the page names a year, place, custom or event, a card offers itself with when this is, what was going on around them, and why the author writes this way (audience, era, purpose). Background is marked as background; anything about the book comes from its text.

**Category is visible.** Every book shows its category (and sub-genre) on the shelf and in the reader; the reader can correct it.

**Plays are voiced by speaker.** Speech prefixes ("MACBETH.") name the speaker directly; no guessing.

**Catalogue and recommendations (FY3).** A catalogue of books (title, author, description, category) is downloaded and stored as metadata only, never the text. For you suggests books from it, based on what you read and enjoy, and adds any of them to the shelf in one tap (the text is fetched then). It also suggests readers with overlapping books (public profiles only).

**Book page and reviews (FY4).** Every catalogue or shelf book has its own page: the real cover image, description, category, author, and reader reviews with a 1–5 rating. Reviews are checked by sarvam-105b before they post: anything that gives away plot past the opening (deaths, twists, the ending, who ends up with whom) is refused with the reason, so the reader can rewrite it; the usual moderation (harm, spam, rate limits) applies too. Reviews belong to the work (title + author), so every copy shares them. The Library and shelves show the app's own designed covers in 3D with light that follows the cursor; the photographed cover appears only on the book page.

**Reels (FY2b).** Reels mix in community posts and discussions about the same books (sealed by the spoiler rule), so scrolling can drop you into a good discussion; cards vary in form and motion.

## 8. Sarvam usage map

All Sarvam calls live in one backend module (`backend/app/sarvam/`), with model IDs defined in one place (`backend/app/sarvam/models.py`). The key is read from `SARVAM_API_KEY` on the server only.

| Product | Model / API | Jobs |
| --- | --- | --- |
| Sarvam 105B | `sarvam-105b` | Brain extraction, passage labels, dialogue attribution, recaps, era cards, quizzes, Today script, debate, steelman |
| 105B conversations | `sarvam-105b-conversations` | Talk to a character, interview, book club, teach the curious kid, fast voice replies |
| Sarvam Prism | `sarvam-prism` | Genre blend, chapter traits, scene mood, spoiler check, grading spoken answers, envelope closeness, claim check |
| Saaras | `saaras:v4` | Voice questions (codemix/Hinglish), onboarding, commands, read-along |
| Bulbul | `bulbul:v4-flash` | Read aloud, full cast, character replies, Today episode, nudge previews |
| Sarvam Translate / Mayura | `sarvam-translate:v1`, `mayura:v1` | Book and UI translation (23 langs); colloquial / code-mixed talk (Mayura) |
| Document AI | `sarvam-vision-v1` | Scanned and photographed pages, companion-mode page matching, title pages |
| Dictate | `dictate-v1` | Book journal, try-it check-ins, letters across time |
| Token Factory | `embeddinggemma-2` | Spoiler-safe passage search, rewind to the moment, library brain |

Rules: back off and retry on 429/503; never retry 402 (credits out: tell the user); cache Brain builds, audio, translations and parses; show slow and failed calls visibly in the UI.

---

## 9. Architecture

### 9.1 Stack
| Part | Choice |
| --- | --- |
| Repo | Monorepo: `frontend/` (UI only) and `backend/` (engine, API, worker, all Sarvam calls) |
| Front end | Vite + React 19 single-page app (TypeScript strict, React Router), Tailwind CSS v4, Motion (springs, gestures, layout), d3-force for the Brain web; EB Garamond (book) + Manrope (UI); PWA later; pnpm |
| Back end | Python 3.11, FastAPI, Pydantic, `sarvamai` SDK, PyMuPDF (PDF text layer), ebooklib (EPUB); uv |
| Worker | Same codebase as the API, separate process; pulls jobs from MongoDB |
| Auth | Firebase Auth (Google sign-in); backend verifies ID tokens with `firebase-admin` |
| Documents | MongoDB Atlas (books, passages, Brain items, envelopes, pins, cards, memory queue, jobs, caches); Atlas Vector Search for embeddings (to confirm). Until Mongo is connected (roadmap step 3), books and Brains are stored as JSON files in `backend/data/` behind the same `store` interface |
| Graph | Neo4j AuraDB (people, relations with start/end positions, events, places); projected from the Brain in Mongo |
| Files | Firebase Storage (audio, scans, covers, exports) |
| Hosting | Vercel (frontend), Fly.io Mumbai (backend API + worker); see 9.5a |
| Formatting | Prettier + ESLint (frontend), Ruff (backend) |

### 9.2 Components
```
Browser (Vite React SPA) ──HTTPS──▶ FastAPI ──▶ sarvam module ──▶ Sarvam API
        │                          │  ▲
   Firebase Auth             MongoDB  │ jobs
   (ID token)               Neo4j  ◀──┴── Worker (ingest → Brain → traits → audio/translation ahead)
                             Firebase Storage
```

### 9.3 Data model (first cut)
**MongoDB collections:** `users` (profile, languages, help dial default, age band, streak) · `books` (owner or public, metadata, genre blend, status) · `passages` (book, chapter, position range, text, labels, speaker) · `brain_items` (book, type, data, first_pos, resolve_pos) · `traits` (book, chapter, scores, active blocks) · `progress` (user, book, position, sessions) · `envelopes` · `pins` · `cards` (reader-signed) · `memory_items` (spaced-repetition state) · `chats` (character memory) · `journal` · `jobs` (type, book, status, attempts, error) · `cache_translations` · `cache_audio` (refs to Storage).

**Neo4j:** `(:Person)-[:RELATES {kind, start_pos, end_pos}]->(:Person)`, `(:Event)-[:AT]->(:Place)`, `(:Person)-[:IN]->(:Event)`, `(:Event)-[:CAUSES]->(:Event)`, all with `book_id`. Queries always filter `start_pos <= reader_pos`.

### 9.4 Pipeline
1. **Ingest:** detect input; per page: text layer (PyMuPDF) or Sarvam Vision; split into chapters → passages → sentences with positions.
2. **Brain:** process chunks in reading order with `sarvam-105b` (JSON schema): entities, relations, events, threads, ideas, passage labels. Write to Mongo, project to Neo4j.
3. **Detect:** Prism genre blend (book) and traits (chapter) → active blocks.
4. **Ahead-of-reader work:** translation and audio for the next pages, cached.
5. **Per request:** question + position + profile → retrieve passages ≤ position (embeddings) → answer (105B) → Prism spoiler check → stream text, then voice.

### 9.5 API (first cut)
`POST /books` (upload) · `POST /books/scan` · `POST /books/{id}/position-from-photo` · `GET /books/{id}/passages?from=&to=` · `GET /books/{id}/brain?upto=` · `GET /books/{id}/lenses/{lens}?upto=` · `POST /ask` · `POST /talk` · `POST /tts` (stream) · `POST /stt` · `POST /translate` · `POST /envelopes` · `POST /pins` · `GET /today` · `POST /memory/{id}/answer` · `GET /jobs/{id}` · `POST /export`.

### 9.5a Deployment
| Part | Where | Why |
| --- | --- | --- |
| Frontend | **Vercel** | Static Vite build, SPA rewrites, preview deploys per branch |
| Backend API + worker | **Fly.io, Mumbai region (`bom`)**, one machine kept running (no auto-stop), Docker image | Near Sarvam and Indian readers; long jobs (Brain builds, exports) need a persistent process, not serverless |
| Book data and caches | Fly volume mounted at `backend/data` and `backend/.cache` until MongoDB + Firebase Storage take over | JSON store and Sarvam cache survive restarts |
| Secrets | `fly secrets set SARVAM_API_KEY=...`; Vercel env `VITE_API_URL` | Key never reaches the browser |
| Warm start | Free classics pre-ingested and their Brains, cast audio and translations pre-built before the demo | A judge gets instant answers |

Rejected: Render free (sleeps ~50 s), Cloud Run (ephemeral disk, background threads stop), Railway (fine, but no India region).

### 9.6 Non-functional targets
- First audio within ~1.5 s (streaming); first chapter readable within ~60 s of upload.
- Every slow call shows progress; every failure shows a plain message and a retry.
- 105B is limited to 60 requests/min per account: the worker queues and backs off.
- Works on a mid-range Android phone over 4G; offline playback for the commute pack.
- Secrets never reach the browser; `.env` never committed; `.env.example` maintained.

---

## 10. Privacy, safety, copyright
- Uploaded books are private to the uploader. Only public-domain books are shared. Sharing features share the reader's words, reactions and capped quotes, never pages.
- Exports of uploaded books are for private use.
- Under-18 profiles: declared choices only, no behavioural tracking; parental involvement for under-13 (DPDP rules start May 2027; we design for them now).
- Anything not from the book is labelled "outside the book". Never invent quotes, page numbers or plot points.

---

## 11. Roadmap

All code is written by Claude sessions; the team directs, tests, gathers content and handles accounts, posts and the demo. Steps run in this order because each depends on the one before. Dates are targets; if a step slips, cut P2 first, then P1, never P0.

### Order from 28 Dec night (Saarthak; supersedes everything below)
Build all of `FIRST_RUN_PLAN.md` with six parallel agents (accounts and security, reader shell, glimpses and envelopes, memory and language, shelf/Today/Community/You/Brain, tool rescues and bugs), merge, deploy to main everywhere, then rerun the stranger test. Buddy reads come later.

### Order from 28 Dec (Saarthak; superseded)
1. Port every feature the backend has into the new UI · 2. R1 · 3. R2 · 4. R3 · 5. R6 · 6. R6a · **7. Beta deploy before 21:00 IST on 28 Dec, containing all of 1-6** · 8. R4 · 9. R5 (extended) · 10. R7b · 11. R8. Before each pass Claude asks Saarthak its questions, advice and extra feature ideas, and starts only after the answers.

### Roadmap from 27 Dec evening (strict: follow this unless a teammate says otherwise)
Claude (main session) builds all UI; backend and feature work goes to cheaper Sonnet agents, reviewed and merged by the main session. Order by day:

| Step | Day | What | Done when |
| --- | --- | --- | --- |
| **R1. Living page** | 27-28 Dec | 6.4 ambient light, soundscape on by default, living names + presence cards, presence rail with talk, wisps, pondering stops; reader redesign; Home polish | Reading P&P ch. 1-3 feels like a room: names glow, Elizabeth talks, the sound follows the scene |
| **R2. Page engine (backend)** | 27-28 Dec | One `page/annotations` call per page: entity spans known to the reader, scene tags (place, time, weather, mood, light, sound), wisp candidate, pondering stop; reader model (events in, profile out); narrator expressiveness | Annotations under 1 s from cache; spoiler eval still 0 leaks |
| **R3. Dynamic features** | 28 Dec | Every feature reads the reader model and adapts mid-read without changing its core idea | Two readers with different questions get visibly different wisps, stops and Today |
| **R4. Brain tab + library brain** | 28 Dec | 3D relationship graph, places map, read timeline, threads; cross-book threads on Library | Brain tab opens from the reader; nothing past the reader's position appears |
| **R5. Genre gaps** | 28 Dec | Research missing dynamic features per genre; add only pieces that fit (Saarthak picks) | Each genre has one "this is alive" moment |
| **R6. Mongo + Neo4j** | 28 Dec | `store` interface on MongoDB, Brain graph projected to Neo4j; JSON stays as local fallback | App runs on both stores; Neo4j feeds the 3D graph |
| **R6a. Immersion pass** | 28-29 Dec | 7.13 in order: V1 voice agent (+V2), IM1-IM5, SC1-SC2 + AN1, FY1 For-you feed, LC1, CR1 (MM1 last) | Every tab and feature works by voice; listening turns its own pages; the score follows the scene |
| **R7. Deploy + demo** | 29 Dec | Fly.io Mumbai + Vercel, warm 4 classics ch. 1-3, DEMO.md (fiction + one non-fiction), demo video | Live link works for a stranger |
| **R7b. Social** | after the beta deploy | 7.14 SO1-SO4 with real accounts | Two real accounts exchange a sealed message and a voice note on a classic |
| **R8. Submit** | 30 Dec | Fixes only, Sarvam feedback, submission | Submitted |

### Build sequence (26-27 Dec, done)
| Step | Target | Claude builds | Team does in parallel | Done when |
| --- | --- | --- | --- | --- |
| **0. Foundations** | 26 Dec | Monorepo (`frontend/`, `backend/`), FastAPI health route, Sarvam module with model IDs, Next.js + Tailwind + shadcn shell, README, `.env.example` | Create Sarvam key, MongoDB Atlas, Neo4j Aura, Firebase project; public repo settings; first social post | Both apps run locally; one real Sarvam call works |
| **1. Spike: one real chapter** | 26-27 Dec | Speaker labels and Brain extraction on one chapter of a demo book; measure cost and time | Pick and source the 4 public-domain demo books | We know 105B speaker labelling works well enough for full cast |
| **2. Ingest + reader** | 27 Dec | PDF/EPUB/TXT ingest, Vision for image pages, positions, paginated reader, read aloud synced, pace controls, job worker | Test with own PDFs and phone scans | A book opens and plays end to end |
| **3. Brain + spoiler wall** | 27 Dec | Brain in reading order, Neo4j projection, embeddings, five-layer spoiler wall, ask anything + help dial, hold-to-talk, translation (rolling + parallel) | Try to break the spoiler wall on famous books | Ask by voice in Tamil, answer spoiler-free |
| **4. Traits + blocks** | 28 Dec | Genre blend, chapter traits, block registry, fold/filter (always expandable), lens panel | Review which blocks fire per demo book | Each demo book shows the right blocks |
| **5. Hooks + voices** | 28 Dec | Sealed envelopes, hmm pins, echo hooks, breath marks, full cast, talk to a character (+ spoilers refused in character), decision points, "previously in" | Play through the demo path daily | The P0 demo path works on `main` |
| **6. Today + accounts + deploy** | 28-29 Dec | Today queue + audio episode, voice onboarding, Firebase sign-in, free classics shelf, companion mode, deploy (Vercel + Fly.io Mumbai) | Record a first demo clip; "Send update" form | Live link works for a stranger |
| **7. Genre depth (P1)** | 29 Dec | Fiction, mystery, biography, self-help, academic, ideas, classics, children's, poetry P1 features; streak, nudge, stats, sharing take card, UI languages, accessibility | Test each genre with its demo book; daily posts | Each genre has its P1 set |
| **8. Polish + submit** | 30 Dec | Bug fixes, loading/error states, motion, README with setup, DEMO.md, P2 stretch | Final demo video, Sarvam feedback form, submission | Submitted before the deadline |

### Daily (every step)
Commit real work every day; one social post per person (tag @SarvamAI and @SarvamForDevs, #SarvamYearEndHackathon) logged through the "Add a social post" form; HANDBOOK entry; keep `main` demoable.

---

## 12. Demo (details in `DEMO.md` once built)
1. **"Previously in *Godaan*", in Tamil:** snap a half-read paper page → tell-me-first → the app fills only the gaps → full cast resumes.
2. **Wait for the book:** a future question becomes a hmm pin, which chimes on the answer page.
3. **Echo hook:** chapter-end bell; the reader's answer plays back at the payoff.
4. **Talk to a character:** a spoiler refused in character; later a reveal reaction.
5. **Today:** next morning's episode opens on a cracked seal in the reader's own voice.

Demo books (public domain): an Indian classic (Premchand or Tagore), Gandhi's *The Story of My Experiments with Truth*, an English classic (Sherlock Holmes or *Pride and Prejudice*), a self-help classic (*As a Man Thinketh* or Franklin's autobiography).

---

## 13. Hackathon scoring checklist
| Item | Plan |
| --- | --- |
| Progress (started → building → shipped) | Public repo calling Sarvam (step 0), demo clip (step 6), README + live link (step 8) |
| Sarvam products in code | 105B, Prism, Saaras, Bulbul, Translate, Document AI, Dictate, Token Factory |
| Build streak | Commit every day |
| Indian languages | At least 10 working (Translate + Bulbul + UI) |
| Live link, demo video, README | Steps 6 and 8 |
| Social posts | Up to 5/day each, logged |
| Product feedback | `SARVAM_FEEDBACK.md` → feedback form before 30 Dec |

---

## 14. Open questions (later)
- **Product name.**
- **Memory palace:** no form chosen (book palace map dropped).
- **More fantasy depth** beyond shared fiction tools.
- **Atlas Vector Search vs another vector store** for embeddings.
- **Bulbul emotion range** for the full cast and children's narration.
- **Final submission requirements** (announced on Discord).
- **Public sharing of the Book Brain** (parked).

## 15. Risks
| Risk | Mitigation |
| --- | --- |
| Scope (~110 features) | Tiers; blocks and patterns reuse; cut P2 first |
| Speaker attribution errors in full cast | Spike in step 1; narrator fallback for unsure lines |
| Spoiler leaks from model's prior knowledge | Five-layer wall; test on famous books |
| Echo hooks foreshadow too much | Strength setting (off / light / full) |
| 105B rate limit (60/min) | Worker queue, caching, `-conversations` for live talk |
| Two databases (Mongo + Neo4j) drift | Mongo is the source; Neo4j is projected from it |
| Children's data | Declared choices only; DPDP design |
| Credits | Cache everything; 402 shown to the user |

---

## 16. Change log
| Date | Who | Change | Reason | Solution |
| --- | --- | --- | --- | --- |
| 2026-12-26 | Saarthak (Claude) | Dev store + front matter rule | Checkpoint 2 due tonight; Mongo not set up yet. Prefaces discuss the whole plot and leaked characters into the Brain | JSON file store behind the `store` interface until step 3; the Brain skips front matter when the book has chapter headings |
| 2026-12-26 | Saarthak (Claude) | First PRD draft | No PRD existed; ideas spread across `team/*.md`, `psychology.md`, `features.md` | Compiled all three teammates' ideas, the psychology spine, Sid's traits and blocks (fold/filter always expandable), tiers, architecture and a Claude-built roadmap |
| 2026-12-26 | Saarthak | Look and feel: dark by default, summon-on-demand tools, browser-generated mood music | Saarthak found the light UI poor and wanted nothing shown before it is needed | Dark night-reading theme; panels open only on button, shortcut or chapter break; Web Audio mood music off by default |
| 2026-12-27 | Saarthak | Baseline: four drop-off pillars (Reach, Follow, Pull, Keep) and one loop | Psychology review found the feature list principle-tagged after the fact, with no single model of the reader a judge could repeat | Section 4.0: features derive from why people quit books; one loop Question → Read → Answer → Remember; guardrails 4.2a (one prompt per breath mark, meaning over trivia, text first, opt-in streak, honest tags) |
| 2026-12-27 | Saarthak | Deployment: Vercel + Fly.io Mumbai | Backend has long jobs and disk state; Render free sleeps; judges need a live link | Section 9.5a: Fly machine in `bom` with a volume, always on; Vercel frontend; pre-warmed free classics |
| 2026-12-27 | Saarthak | Look and feel: book as a world | Saarthak found the UI poor; wants the feel of tryfarsight.space | Section 6.3: living constellation home, cinematic ingest, glass edge panels, `/` command bar, mono readouts; calm reader |
| 2026-12-27 | Saarthak | Scope: build every feature properly (all tiers) | Saarthak wants all ~110 features built deep, since Claude builds fast | Tiers now set build order only; pitch still shows the four pillars and lets genre features appear through traits |
| 2026-12-27 | Saarthak | Look and feel: "Sutra, the thread" replaces "book as a world" | A globe or constellation copied tryfarsight.space's idea rather than growing from books | Thread metaphor from palm-leaf manuscripts: fore-edge strip, loose threads on spines, marginalia Brain, typesetting ingest, vermilion rubrication |
| 2026-12-27 | Saarthak | Texture of tryfarsight.space with Sutra only where meaningful; new Today; UI psychology | Saarthak wants Farsight's feel and texture (not its UI); the thread was forced everywhere; the old Today page didn't make sense; UI needed its own evidence base | 6.3 rewritten; Today = "your next sitting" (time-boxed, composed session ending on a knot or cliff); `ui-psychology.md` added (aesthetic-usability, isolation effect, Hick, labor illusion, positive polarity, peak-end, implementation intentions) |
| 2026-12-27 | Saarthak | Open questions settled: night ink always; wrap-up after 10+ min; farewell card optional; curated sources for S2; magic word with a settings toggle; read-along glow with timing choice; hybrid spines; Brain extras pre-built on import; Mongo + Neo4j before the demo | ~30 open questions waited in team/saarthak.md | Answers recorded here and in team/saarthak.md; team-level items moved to vote.md (non-binding) |
| 2026-12-27 | Saarthak | Living page (6.4) + strict roadmap R1-R8; soundscape on by default; ambient light behind the page allowed | Features worked but their benefit wasn't felt: Brain unseen, talk hidden, reader page mundane | Calm-technology layers (light, sound, living names, presence rail, wisps, pondering stops, Brain tab), a reader model steering every feature, roadmap followed strictly |
| 2026-12-27 | Saarthak | R5 genre pieces: RD3 First impressions, A6 Shaky map, I5 The other voice, EP1-2 epics; Mongo Atlas + Neo4j Aura free tiers | Research (research/living-page.md) found these missing pieces fit existing parts; mystery, biography, self-help need nothing new | Built on Brain, presence card, Brain tab, voice cast, pondering stops; databases hosted so Fly deploy works |
| 2026-12-28 | Saarthak | Frontend rewritten from scratch on Vite + React; reading room look (maroon-black + white light, EB Garamond + Manrope); motion-first pins, envelopes, page turns, desk drawer, dock | Patched Next.js UI still felt static and arbitrary; gold light disliked; right edge confusing; tools looked "just there" | New SPA with physical metaphors that move only on the reader's command; backend unchanged |
| 2026-12-28 | Saarthak | Proposed reader-model adaptations RM1-RM5 in 6.4 (noted, not built) | Features still felt the same for every reader; the reader model was only steering a few things | Five tunings listed for team discussion before building |
| 2026-12-28 | Saarthak | 7.13 Immersion pass: voice agent (own pipeline), immersion fixes, Sarvam-composed score, story-beat animation, For-you feed replacing Today, living covers, mirror moments, characters remember; roadmap step R6a | Features exist but reading is not yet immersive: prompts interrupt, talk leaves the page, listening has gaps, music is generic, nothing is personal like social apps | Close the holes first, then port the remaining features; Sarvam composes music (no music model), voice agent built on Saaras realtime + 105B tools + Bulbul streaming |
| 2026-12-28 | Saarthak | RA1 read aloud yourself, VC1 your voice cloned, TR1 register dial; 7.14 social (spoiler-sealed chats, voice notes on lines, Read Jam, character posts), built after the beta deploy (R7b) | Reading and sharing were not yet personal or social the way people use apps today; several Sarvam products (word timestamps, cloning, Mayura modes) fit unmet needs | Added as P1/P2 rows; social deferred so the beta deploy stays stable |
| 2026-12-28 | Saarthak | Build order changed: port remaining features, R1, R2, R3, R6, R6a, beta deploy today before 21:00, then R4, R5, R7b, R8; ask before each pass | Many backend features had no screen; deploy needed today | New order recorded in section 11 and HANDBOOK |
| 2026-12-27 | Saarthak | Brain is a theatre in full-screen acts (curtain transitions, deep maroon stage); open threads shown as a red-string board, each grounded in the book's own lines; relationship web grouped by family, hover shows each bond's story and the key; map spread across the stage | Brain read as plain boxes and a dense graph; threads made no sense without knowing where they came from | `/brain` returns grounded `sources` per thread (exact sentences at or before the reader); UI rebuilt as acts |
| 2026-12-27 | Saarthak | R2: wisp kinds clue, echo and word added; `POST /books/{id}/page/prefetch` warms the next page; narrator lines in cast audio take the page mood's pace, pitch, loudness and expressiveness | Turning a page should be instant; the narrator read every scene the same way | Annotations ~5 ms cached, 0.3-0.5 s first hit; spoiler eval 0 leaks in 28 asks (P&P) |
| 2026-12-27 | Saarthak | Correction: change-log rows dated 2026-12-28 above were written on 2026-12-27 | System clock confirmed the date | Dates in later rows are correct |
| 2026-12-27 | Saarthak | R3 built: RM1-RM5, an animated "adapted" chip wherever the reader model changes something, and a "How it reads you" panel in You | Adaptation nobody notices does not help the reader or the demo | RM1 ponder depth (+ deep follow-up), RM2 sparse wisps for fast readers, RM3 recap by time away, RM4 web opens on the favourite, RM5 envelope from the reader's own question |
| 2026-12-27 | Saarthak | R6 live: MongoDB (Atlas) is the document store, Neo4j feeds the web; write-through memory cache in the Mongo store | Every read crossed to Atlas (0.5-2 s) | Repeat reads from memory; one backend process assumed |
| 2026-12-27 | Saarthak | R6a part 1 built: V1 voice agent (`/agent/turn`, `/agent/voice`: Saaras v4 -> sarvam-105b JSON plan of steps -> Bulbul; hold Space, orb, magic word "Saathi", barge-in, typed "Ask Saathi"); IM1 margin moments at breaks; IM2 talk in the margin; IM3 synced listening (highlight + page turns itself); IM4 answers as marginalia in the narrator's voice; IM5 varied moment lines; SC1 composed score (`/books/{id}/score`, WebAudio synthesis, no samples); SC2 genre narrators | Immersion holes found on 27 Dec | FY1, LC1, CR1, MM1, V2, AN1 move after the beta deploy |
| 2026-12-27 | Saarthak | Deploy moved later; built FY1 For-you feed (Today), LC1 living covers, CR1 characters remember you + teach-back, V2 call a character, RA1 read aloud yourself, TR1 register dial + roman script, VC1 your voice cloned (consent first), G5 library brain, PE7 accessibility working on every route | Saarthak: finish what's left before deploying | Captions show only when listening in a language other than the book's (the glowing passage is the caption otherwise) |
| 2026-12-27 | Saarthak | Social redesigned: accounts (Firebase Google), friends, DMs + clubs over WebSockets, send a line / voice notes, book forums (Wattpad + Reddit), chapter-tag spoiler rule with opt-out, For-you social feed with reels, You page of favourites/profile/notes (analytics to Settings); any book (never its text) instead of classics only | Saarthak: social is the next big section; classics-only shut out most books | Contract in `backend/SOCIAL_API.md`; spoiler helper `app/social/spoilers.py`; Read Jam designed now, built later |
| 2026-12-27 | Saarthak | Tools offer themselves per category (TO1), Their world (TW1), category shown, plays voiced by speaker, book catalogue + recommendations (FY3), reels mix in community posts (FY2b) | Saarthak testing as a new reader: features hid on the desk, the guess offer had nowhere to write, autobiographies gave no sense of their time, Macbeth was all narrator, For you never suggested books, reels felt mundane | Margin offers chosen per category by Saarthak and paced by the reader model; Gutenberg-catalogue metadata store; reels interleave community posts |
| 2026-12-27 | Saarthak | Book page with spoiler-free AI-moderated reviews (FY4); designed 3D covers in the Library; Today as a motion hero; Your next book moved to Library | Saarthak: catalogue photos looked poor on shelves, Today felt like a dashboard, books needed somewhere to read about them and hear from readers | Photo only on the book page; reviews refused if they spoil past the opening |
| 2026-12-28 | Saarthak | First-run redesign (6.0): sign-in first with no guests, email/password plus Google, bottom reader bar, page turn, hold-a-line menu, glimpses vs envelopes with off switches, personal memory, language everywhere, Brain exposure, 4 tabs, a moment for every tool, Sid's UX_PLAN merged | Stranger test: "tutorial too long, I just want to read", "no context, what does the question even mean"; we failed obvious and easy; adopt-guest security hole; features hidden or empty | `FIRST_RUN_PLAN.md` (answers verbatim); nothing removed, every tool gets its moment |
| 2026-12-28 | Saarthak | Handle asked first thing after sign-in, with suggestions | Social features dead-ended on "pick a handle" | Handle screen right after sign-in; every account has one |
| 2026-12-28 | Saarthak | No daily-goal or reading-time questions | They made reading a chore | Default goal, editable in settings; nudge time inferred from reading |
| 2026-12-28 | Saarthak | Plainer names (Cream page, Hands-free, Today's reading, Make a prediction, Story map); people panel without codes; icons on phone tabs (FIRST_RUN_PLAN Round 24) | A fussy first-time reader found the names unclear, the codes noise and the dot tabs unreadable; testers expected "Paper" to be a light app | Rename on screen only (code, routes and API stay; old words still work by voice); drop the codes; icons plus ribbon |
| 2026-12-28 | Saarthak | Sid's UI changes: 3D book on Today, a cover engine for every book, phone page count and ribbon tabs, calm start, "Hear it" from the first real sentence, title dots not spoken, Sepia; maroon palette and EB Garamond kept (FIRST_RUN_PLAN Round 23) | Sid's branch had better book objects and calmer first pages; the merged branch had drifted to navy and brass; some voices paused at "Mrs." | Port the chosen pieces into our reader and shell; drop abbreviation dots in the one Sarvam TTS path |
| 2026-12-28 | Sid (proposal, on `sid/ui` only; needs a team yes) | "Try it without an account": a 6-hour read-only Pride and Prejudice reader, no social, no uploads | Judges and strangers have to sign in before they see anything; competitors let you straight in | A signed demo token (not a guest account: nothing saved, nothing posted), rate-limited and capped; G11 and SO0 would change if agreed |
| 2026-12-28 | Saarthak | No-account reader agreed, in a reduced form: three books, 10 questions, nothing stored on the server (replaces "no guests" in G11 and SO0) | Judges and strangers must be able to try it; anything that needs saving needs an account | Prepared books, a server allowlist, and storage that drops a guest's writes |
| 2026-12-28 | Saarthak | Tools: up to five picks; back: Sound taps, The way I heard it, Thinkers' table, Exam mode, Read it like..., Library story map; the rest of Sid's cut stays | A shorter, clearer set without losing distinctive tools | `HIDDEN` in `features/registry.ts` (FIRST_RUN_PLAN Round 25) |
| 2026-12-28 | Saarthak | What to read: a guide made from what the reader needs, for every book, also from chapters not read yet; stories are guarded | Some readers need only part of a self-help book, textbook or life story | Prism judges each chapter against the need, 105B says why; plot only one chapter at a time after a warning |
| 2026-12-28 | Saarthak | Send: friends' chats, a public line link, or the book's community. Community: Rooms and Chats, posts with a picture, voice, line or book, reactions, reading together. Reels find the next book. Public text is screened by AI; private chats are not | Social was scattered, new chats and people were hard to find, and "post publicly" reached only friends | FIRST_RUN_PLAN Rounds 26 to 28, `backend/SOCIAL_API.md` |
| 2026-12-28 | Saarthak | A line sent to you opens on its page, is announced there, and hinted before ("X left you a line in chapter N"). Reels also count classics saved without the public mark, and go round them again once all are on your shelf | A friend could not see a sent line; reels showed nothing but a sealed card | Sealing follows the page being read; reels never run out of shared books |
| 2026-12-28 | Saarthak | Discovery nudges, and quiet help on the first page: dotted hard words, "Listen from here", one margin note after 15 s, optional 30-second tour; guessing games only from a chapter's end or a later chapter. The one note is an exception to calm start | Readers and judges didn't find the features; paragraph comments were invisible on touch | One static registry and popup (`frontend/src/moments/nudges.ts`), stops once used or refused; no model calls |
| 2026-12-29 | Saarthak | Notification centre (bell) and chapter switcher in the reader | Friend requests, comments and voice notes had no one place; changing chapter was hidden | Bell lists requests, accepts, comments, replies, posts in joined communities and voice notes ("Read more to find out" until the page is reached); previous/next/pick chapter above the page. Phone push stays one a day |
| 2026-12-29 | Saarthak | Eight small fixes: nudge asked on Today, back after a jump, Library search, minutes left, comment notices open the comment, accept/decline in the bell, undo remove friend, leave a book community | Things were buried or could not be taken back | As listed; community search and the Community unread badge already existed |
| 2026-12-29 | Saarthak (Claude) | SH3 notes, and voice notes in chat and on sent lines, arrive by themselves | A note reached nobody without a second share tap, and was easy to miss | Friends get it on save; a non-blocking popup, one tap to play, silent about content while ahead |
| 2026-12-29 | Saarthak (Claude) | Popups are a queue: everything a page allows is offered one after another, one on screen across all sources; a page turn rebuilds it | Popups overlapped, waited 30-120 s apart, and many never got a turn | `moments/stage.ts` gives one turn at a time (friend and book before nudges); 2.5-3 s gaps; each times out |
