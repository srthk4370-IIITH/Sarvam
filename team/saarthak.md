# Saarthak

## Working on now
- `saarthak/notices`: notification bell and chapter switcher; pushed, untested in browser, not merged.
- `saarthak/queue`: popup queue (`frontend/src/moments`); pushed, not merged.
- `saarthak/nudges`: discovery nudges and first-page help (`frontend/src/moments`, `reader`); not merged.
- `saarthak/round28` is built and tested locally; waiting for the go to merge to main and deploy (`deploy.md`).

## Done
- 2026-12-29: `saarthak/fix-together`: friend's voice notes arrive by themselves, visible "here too" presence; not merged.
- 2026-12-29: phone popups and small-screen fixes (branch saarthak/phone)
- 2026-12-28: Reviewed Sid's `sid/ui` and took it in with changes (FIRST_RUN_PLAN Rounds 25 to 28): tools, What to read, Send and line links, Community, no-account reader, speed, moderation.
- 2026-12-28: Round 24 (FIRST_RUN_PLAN): plainer names (Story map, Make a prediction, Hands-free, Today's reading, Cream page), people tiles without codes, icon phone tabs.
- 2026-12-28: Chose what to take from `sid/ui` (FIRST_RUN_PLAN Round 23); ported with Claude: 3D book, cover engine, phone bar and tabs, calm start, speech fix for "Mrs.".
- 2026-12-28: Stranger test (friend) and Checkpoint 3 form; 109 findings in `improvements.md`; merged `sid/ui`; decided the first-run redesign with Claude (`FIRST_RUN_PLAN.md`, PRD 6.0).
- 2026-12-27: Social build, first-time tour, fresh shelf (7 categories), TO1 tool offers, TW1 Their world, FY3 catalogue + recommendations, FY2b reels, plays voiced by speaker.
- 2026-12-27: FY1 feed, LC1 covers, CR1 memory + teach-back, V2 call, RA1/TR1/VC1, G5 library brain, PE7 accessibility.
- 2026-12-27: R3 reader model, R6 Mongo + Neo4j live, V1 voice agent, IM1-IM5, SC1 score, SC2 narrators.
- 2026-12-27: Pass 1 (84 features ported + registry), R1 living page, Brain as acts + thread board, R2 page engine (wisps, prefetch, mood narration).
- 2026-12-27: Rewrote the frontend from scratch (Vite + React): reading room, moments, dossiers, flying envelope, command line, Book Brain with time scrubber.
- 2026-12-26: Compiled `features.md` (all team + creative-agent features mapped to psychology).
- 2026-12-26: Wrote `psychology.md` (research on hooks, control, curiosity and memory; design principles for the PRD).
- 2026-12-26: Read the hackathon page, checked the Sarvam docs, compiled the team's raw ideas, and decided the first product questions with Claude (see "Decisions so far").

## Ideas
- 2026-12-28 immersion pass (proposed, under discussion; not in PRD yet):
  - Holes: moment captions pull eyes off the text; Talk leaves the page; listening has gaps, no sentence follow, no auto turn; BGM is one generic synth for every book; Ask feels like a chatbot sheet; Brain lives outside the book; moment wording repeats.
  - BGM: Sarvam has no music model. Plan: sarvam-105b writes a score per scene (key, tempo, intensity per passage, a leitmotif per main character) played with real sampled instruments + CC0 ambience; silence at tense lines; Bulbul story speakers by genre (aditi_en_stories, rustom_en_suspense, shubh_en_audiobook).
  - Voice agent: Saaras v4 realtime WS -> sarvam-105b tool calling (turn, go to, read, talk, seal, pin, Brain, translate, recap, library) -> Bulbul v4-flash streaming TTS; push-to-talk + magic word; live voice call with a character.
  - Personalisation: taste vector from lingered passages, highlights, questions (Sarvam embeddings); "For you" feed of retrieval cards (character "posts" at your position, your highlight resurfacing, recall question, envelope countdown); recap as swipeable stories.
  - Learning: teach-back to a character who wasn't there; recall-before-resume; cross-book interleaving in the feed.
  - Book-driven animation: page engine marks story beats (letter, storm, music, door, carriage) -> small margin/horizon motion when that passage is reached; sky follows story time; live tension line.
  - Far-fetched: a character calls you at nudge time; mirror moments (story meets something you told us); living covers that grow with your reading; characters remember how you treated them; night-mode narrator.
  - Discovery ("Netflix of books, no books"): metadata-only catalog + trailers; build last.

Pre-PRD. Nothing here is final until it moves into `PRD.md`.

### The product in one line
Bring any book (photo, scan, PDF or e-book). The app turns it into a clean e-book, works out its genre, and gives a reading companion built for that genre. Every feature is either **Read better** (understand and enjoy while reading) or **Learn better** (remember it afterwards). Everything is spoiler-free and grounded in the book's own text.

### Decisions so far (2026-12-26)

| Topic | Decision |
| --- | --- |
| Models | Sarvam models only. Credits are not a constraint |
| Ingest | Digital PDF pages: read the text layer directly. Image pages, scans and photos: Sarvam Vision (Document AI). EPUB/TXT: parse directly |
| Scope | All categories built deep, not just one |
| Engine | "Book Brain + spoiler wall" (below) |
| Reading modes | Listen and read get equal weight, with position synced between them |
| Platform | Web app + PWA (installable on phone, camera for scanning) |
| Read more | Bite sessions + streak, cliffhanger nudge, reading stats |
| Remember | Full remember layer. General tools (voice recall, cards, recap, journal) suit academic books best; other genres get their own memory ideas |

### Core engine: Book Brain + spoiler wall
- At import, build a map of the whole book: characters (with aliases), places, events, terms, quotes with speaker, arguments, dates. Each item is tagged with the position where it first appears.
- Every genre feature is a view over this map: timeline, relationship web, glossary, argument map, open threads, talk to a character.
- **Spoiler wall:** the app only shows items before the reader's current position. Answers only use text up to that point. Prism can double-check an answer for spoilers.
- Import is slow (minutes, done once). After that every feature is fast and consistent.
- Why: it is the only way to make all genres deep in four days. One extractor plus reusable views, configured per genre.

### App shape: making it one product (discussed 2026-12-26)

**Guiding rule (Saarthak):** not everything has to be strictly logical, but everything must be cohesive, useful and sellable. No feature should feel thrown in.

**Who it's for:** lapsed readers (Indians who "used to read", buy books and never finish them: commute, tired eyes, forgetting the plot after a break), with "in your own language" as the thing that sets us apart (read Premchand in English or Harry Potter in Telugu, discuss it in your mother tongue).

**Spine: session loop + palette.** Every book follows the same session rhythm, and genre changes what fills each slot. Every tool can also be opened any time from a menu.

| Moment | What happens | Examples by genre |
| --- | --- | --- |
| Before | Warm-up | "Previously on" recap; open threads (fiction); era card (biography); your rulebook (self-help); last formulas (academic) |
| During | Read or listen, ask, genre lenses, inline moments | Predict the twist, decision points, old words explained, "who is this?" |
| After | Short wrap-up | Open threads updated, relationship changes (fiction); compare your decision with theirs (biography); pick an experiment (self-help); quiz (academic); journal voice note |
| Between | Pull you back | Cliffhanger nudge, reviews due in Today, experiment check-in |

**Talking features stay separate.** Ask anything, talk to a character, interview the person at that age, debate the author and the AI book club are each their own feature and flow, not one merged companion.

**Memory: one "Today" queue.** Every memory item from every book (cards, voice recall, old words, rulebook, decision comparisons, open threads, experiments) goes into one spaced-repetition queue. The home screen "Today" shows: continue reading, plus a mixed review.

**Lenses in two places.** A side panel in the reader shows 2-3 lenses picked by genre (relationship web, timeline, map, glossary, clue board, argument map, formula sheet), all behind the spoiler wall; tapping a name in the text opens its entry. A full "Book Brain" page per book has every lens for deeper exploring.

**Import: read instantly, Brain builds ahead.** Chapter 1 is ready in about a minute. The Brain is built in reading order, always ahead of your page (you only ever need it up to where you are). Progress shows in the UI.

**Paper books, two modes.**
- Companion mode: keep reading your paper book, snap the page you're on; that becomes your position and every feature works up to there.
- Digitise: batch-snap pages into a full e-book.

**Genre is a blend.** Prism scores every category. The top one sets the session loop; a second one above a threshold adds its lenses (historical fiction = fiction loop + era cards + timeline). The user can edit it.

**Onboarding:** done by voice in your language (Saaras + Bulbul). Asks your reading language and your talk/listen language (they can differ), and a daily goal (10/20/30 minutes, which sets bite-session length and streak).

**Translation: rolling + parallel.** Pages are translated just ahead of your position and cached. Toggle between translated only and side by side with the original; tap a sentence to flip it. Audio follows the chosen language.

**Voices by genre.** Fiction, plays and children's books get a full cast with emotion. Memoir and biography get one "author" voice plus distinct voices for quoted people. Other non-fiction gets a single narrator.

**Interrupting while listening:** hold-to-talk button, plus a magic (wake) word. Commands: "who is this", "go back", "explain that", "translate", plus any question.

**Session wrap-up:** 60-90 seconds and skippable. One moment picked for the genre, plus an optional voice journal note. Anything skipped still goes to the Today queue.

**Today = a daily mini audio episode.** A 3-5 minute "daily podcast" across your books: recap, questions you answer by voice (Saaras, graded by Prism), and one era card or rulebook item. Spaced repetition decides what goes in.

**Added features:**
- Offline commute pack: the PWA downloads the next session's text and audio (cast, translation) so it plays with no signal.
- Free classics shelf: public-domain books (English and Indian-language) already processed. Instant first use, instant demo, legal.
- Share a moment: turn a quote, a prediction or a chapter recap into a card or audio clip to share. Growth loop, and it feeds our daily social posts.
- Accessibility mode: large text, full voice navigation, screen-reader friendly. An audio-first app already serves low-vision and low-literacy readers.

**Nudges:** PWA push + in-app, at most one a day, with a spoken preview on tap.

**UI language:** the interface comes in all 11 Bulbul languages (strings translated once with Sarvam Translate at build time), following the onboarding choice.

**Accounts:** try first, sign in to save. Anyone (judges too) can open the live link and read a free classic straight away. Google sign-in through Firebase Auth only when uploading a book or saving progress.

**Copyright:** uploaded books are private to the uploader. Public sharing is skipped for the hackathon (kept as an idea below).

### Architecture (discussed 2026-12-26)

| Part | Choice |
| --- | --- |
| Front end | Next.js PWA (offline, push, camera) on Vercel |
| Backend | Python FastAPI on Railway or Render, `sarvamai` Python SDK, PyMuPDF (PDF text layer), ebooklib (EPUB). All Sarvam calls in one module |
| Auth | Firebase Auth (Google sign-in) |
| Documents | MongoDB (Atlas): books, chapters, sentences with positions, Brain entities, memory queue, jobs, cached translations |
| Graph | Neo4j (AuraDB free tier): characters, relationships, events as a graph, each edge with start/end position for the spoiler wall and time scrub |
| Files | Audio, scans and covers in Firebase Storage |
| Embeddings | `embeddinggemma-2` through Token Factory; vector search in Atlas (to confirm) |
| Long jobs | A worker process pulls from a jobs collection, works in reading order, backs off on 429/503, stops and tells the user on 402 |

Risk to watch: keeping Mongo and Neo4j in sync. Write the Brain to Mongo first, project the graph into Neo4j from it.

**Slow moments:** stream and prefetch. Bulbul audio streams so playback starts in about a second; the next pages' audio and translation are prefetched; replies stream text while the voice is generated; progress messages are honest, with retry on failure.

### Book Brain contents (all genres)
- **People and relations:** characters/people with aliases, gender, age and assigned voice; relationships with start/end position. Feeds full cast, "who is this", relationship web, people map, interview, talk to a character.
- **Places, events, time:** places; events with dates or era; cause-and-effect links. Feeds timelines, maps, era mind-mashup, decision points.
- **Threads and clues:** open questions, promises, clues, the reader's predictions, the position where each resolves. Feeds open threads, clue board, predict the twist.
- **Ideas and terms:** key ideas, arguments, principles, formulas, hard or old words. Feeds rulebook, debate, argument map, word bank, flashcards.
- Every item has a first-seen position (and a resolved/ended position where it applies), so the spoiler wall works the same way everywhere.

### Which model does what (Claude's proposal, easy to change)

| Job | Model |
| --- | --- |
| Scanned and photographed pages | Document AI (`sarvam-vision-v1`) |
| Genre blend, scene mood, spoiler check, grading spoken answers and predictions | Prism (`sarvam-prism`) |
| Brain extraction, dialogue attribution, recaps, era cards, quizzes, Today episode script | `sarvam-105b` (JSON schema output) |
| Live talk: ask, character, interview, debate, book club | `sarvam-105b-conversations` (fast); `sarvam-105b` when a deeper answer is needed |
| Voice input, onboarding, magic-word commands | Saaras (`saaras:v4`, streaming, codemix) |
| Journal notes, experiment check-ins | Dictate |
| All speech output | Bulbul (`bulbul:v4-flash`, streaming) |
| Book and UI translation | Sarvam Translate (23 languages); Mayura for colloquial / code-mixed talk |
| Passage search, library brain | `embeddinggemma-2` through Token Factory |

**Pitch framing:** it's a hackathon submission, so no business model in the pitch. Name: decide later.

### Demo (discussed 2026-12-26)
- **Lead flow, "paper book to Tamil talk":** snap a page of a paper novel → companion mode picks up the position → full-cast audio with mood music → hold-to-talk in Tamil, "why did he do that?" → the character answers by voice → session wrap-up → next morning's Today audio episode. Shows Vision, Prism, Bulbul, Saaras, 105B and Translate in one flow.
- **Demo books (public domain):** an Indian classic (Premchand or Tagore), Gandhi's *The Story of My Experiments with Truth*, an English classic (Sherlock Holmes or Pride and Prejudice), a self-help classic (*As a Man Thinketh* or Franklin's autobiography).
- **Team split:** to decide with Suhaan and Sid.

---

### 1. Ingest

**Read better**
- Upload a digital PDF: text taken straight from each page's text layer.
- Pages that are images inside a PDF, scanned PDFs and phone photos of a paper book: sent to Sarvam Vision (Document AI Parse). Keeps headings, paragraphs, lists, tables and reading order. 22 Indian languages + English, printed or handwritten. Up to 20 pages per request, so books are chunked and stitched; async job (submit, poll, download).
- EPUB / TXT: parsed directly.
- Chapters built from headings, with 105B as a fallback for messy books.
- Output is a clean e-book (chapters, then paragraphs, then sentences with positions). Option to export a real `.epub`.
- Scan a Hindi, Tamil or other Indian-language book that has no e-book, then read it in any language.

**Learn better**
- Book Brain built during import (above).
- Genre detection with Prism (choice question over the first chapters), and the user can override it.
- Book split into ~10-minute bite sessions at natural breaks.

---

### 2. Features every book gets (General)

**Read better**
- Read aloud with the current sentence highlighted (Bulbul narration voice). Listen and read with synced position.
- Translate the book and read the translation, or hear it aloud (Mayura / Sarvam Translate + Bulbul).
- Ask anything, typed or spoken, spoiler-free up to your page, with the source passage shown (105B + Saaras).
- Read in one language, discuss in another, e.g. read English and ask in Telugu or Hinglish (Saaras codemix + 105B + Bulbul).
- "Wait, who is this?": spoken, spoiler-free reminder of any character or term.
- Read more: bite sessions + daily streak, cliffhanger nudge (a spoiler-free reminder of where you stopped, read aloud in your language), reading stats (minutes, pages, books, words learned).

**Learn better**
- "Previously on" recap: reopen a book and hear a 30-second recap up to your page.
- Daily voice recall: 2-minute quiz. Bulbul asks in your language, you answer aloud (Saaras), Prism grades how right you were, weak items come back sooner.
- Spaced-repetition cards from key events, terms and your highlights.
- Book journal: voice notes while reading (Dictate) turned into a personal summary at the end.
- Library brain: links across all your books ("this habit loop echoes chapter 3 of Gandhi's autobiography"). Uses embeddings through Token Factory.

---

### 3. Fiction

#### Fantasy / Sci-fi
**Read better**
- Full cast: each character gets a distinct Bulbul voice, emotion follows the scene (105B attributes each line of dialogue to a speaker).
- World glossary (spoiler-safe).
- Map of places and factions.
- Mood music that follows the scene: Prism scores each passage (tense, calm, sad...) and royalty-free tracks shift with it. No Sarvam music model exists.
- Talk to a character: ask why they did something; they answer in their voice, knowing only what has happened up to your page (Saaras + 105B + Bulbul).

**Learn better**
- Open-threads board: tracks every open mystery, promise or conflict at your page ("Who sent the letter? Will Ravi leave?"). Shown when you return, ticked off when resolved. Based on the Zeigarnik effect (the mind holds unfinished things); also pulls you back to read more.
- Time-scrub relationship web: who loves, hates or owes whom, with a slider to see how relationships stood in chapter 3 against now.
- AI book club: after a part or the end, a voice discussion with 2-3 AI members holding different takes (the fan, the critic, the theorist). You join in, in any language.

#### Mystery / Thriller
**Read better**
- Clue tracker.
- Suspect board.
- Predict the twist: "who do you think did it?" The app remembers your guess and brings it up when the truth comes out (Prism scores how close you were).
- Full cast, mood music, talk to a character (shared fiction tools).

**Learn better**
- Open-threads board, relationship web, AI book club (shared fiction tools).

#### Romance / Drama
**Read better**
- Relationship map.
- Mood-based music.
- Talk to a character.
- Full cast.

**Learn better**
- Time-scrub relationship web (strongest fit here), open threads, AI book club.

#### Classics
**Read better**
- Old words explained inline.
- Historical background of the time.
- Full cast and read aloud.

**Learn better**
- Classics word bank: old or hard words you tapped become a personal vocabulary deck, reviewed with spaced repetition in your language.
- Open threads, relationship web, AI book club.

#### Children's stories
**Read better**
- Expressive narration.
- Picture-word meanings, in the child's mother tongue.
- Fun questions along the way.

**Learn better**
- Shared tools only for now. Needs better ideas (see "To discuss").

---

### 4. Life and history

#### Biography / Autobiography / Memoir
**Read better**
- Life timeline.
- People map.
- "What was happening then": historical backdrop of the period, and how it connects to what you have read so far. Labelled clearly as "outside the book".

**Learn better**
- Era mind-mashup: a "what the world felt like" card per period of the person's life (events, prices, technology, songs, common fears, the psychological mood of the times), so you see why the person thought as they did. Labelled "outside the book".
- Decision points: before a big choice in their life, the app pauses and asks "What would you do?" You answer, then read what they did. Later recall compares their choice with yours.
- Interview them at that age: talk to the person as they were at your current page (e.g. the 24-year-old lawyer), in their era's tone. They only know their life so far.

#### History
**Read better**
- Event timeline.
- Places on a map.
- Cause-and-effect chain.

**Learn better**
- Era mind-mashup and decision points (as above), plus cause-and-effect chain drills.

---

### 5. Self-help

#### Habits / Productivity
**Read better**
- Action checklist.
- Daily reminder.

**Learn better**
- Try-it experiments: each key idea becomes a tiny one-day experiment for your life. Next day a voice check-in asks how it went (logged with Dictate). Ideas you used, you remember.
- My rulebook: you pick 5-10 principles from the book in your own words; revisited weekly.

#### Money / Business
**Read better**
- Key takeaways.
- Worked examples with your own numbers.

**Learn better**
- My rulebook, revisited with your numbers. Try-it experiments.

#### Psychology / Wellbeing
**Read better**
- Reflection questions.
- Further reading links.

**Learn better**
- My rulebook with your reflections. Try-it experiments.

---

### 6. Academic

#### Science / Maths
**Read better**
- Formula sheet.
- Step-by-step explanations.

**Learn better**
- Quizzes, daily voice recall, spaced-repetition cards, "previously on" recap, book journal (the general remember tools fit academic books best).

#### Programming / Technical
**Read better**
- Code explained line by line.

**Learn better**
- Practice tasks, plus the general remember tools.

#### Humanities / Law
**Read better**
- Notes.
- Compare concepts.

**Learn better**
- Flashcards, plus the general remember tools.

---

### 7. Ideas (non-fiction)

#### Popular science
**Read better**
- Simple analogies.
- Jargon explainer.

**Learn better**
- Try-it experiments where they fit, library brain, general remember tools.

#### Philosophy / Politics / Essays
**Read better**
- Argument map.
- Counterpoints.

**Learn better**
- Debate the author: you argue against the book by voice, the AI defends the author using only the book's arguments, then switches sides. You remember arguments you fought over.
- My rulebook.

---

### 8. Poetry and plays

#### Poetry
**Read better**
- Line-by-line meaning.
- Expressive recital.

**Learn better**
- Shared tools only for now. Needs better ideas.

#### Plays
**Read better**
- A voice per role.
- Read one role yourself while the AI reads the rest.

**Learn better**
- Shared tools only for now. Needs better ideas.

---

### Ideas discussed and dropped (don't re-propose without a new angle)
- Character diary, retell to a friend, chapter trailers, predictions + "has this happened to you?" prompts (fiction memory, round 1: "not good").
- Character leitmotifs, the other side (retell from another POV), step into the scene, "who said it?" quiz (fiction memory, round 2).
- Age mirror (biography).
- Scenario recall quizzes (self-help).
- Memorise a poem by progressive hiding, kids' story replay game.
- Read with family / parent's cloned voice (not picked as a read-more hook).

### Sarvam products and what each does for us (docs checked 26 Dec 2026)

| Product | Model / API | Key facts | Use |
| --- | --- | --- | --- |
| Sarvam 105B | `sarvam-105b` | 128K context, JSON schema output, tool calling, reasoning, 10 Indian langs + English, 60 req/min | Book Brain extraction, dialogue attribution, answers, recaps, quizzes, timelines, debate |
| 105B conversations | `sarvam-105b-conversations` | 32K context, no reasoning, low latency | Talk to a character, interview, book club, voice Q&A |
| Sarvam Prism | `sarvam-prism` | Calibrated probabilities: yes/no, choice, score. No text output | Genre detection, scene mood, spoiler check, grading spoken answers and predictions |
| Saaras | `saaras:v4` | STT in 23 langs, codemix (Hinglish), speech-to-English, streaming | Voice questions, voice answers in quizzes, debate, book club |
| Bulbul | `bulbul:v4-flash` | 200+ persona voices (`name_lang_style`), 11 langs, pace/pitch/loudness, 2,500 chars per call, streaming | Read aloud, full cast, character replies |
| Mayura / Sarvam Translate | `mayura:v1`, `sarvam-translate:v1` | Mayura 11 langs, colloquial and code-mixed modes; Translate 23 langs, formal | Translate the book, cross-language discussion |
| Document AI | `sarvam-vision-v1` | PDF/images/ZIP, md/html/json out, 20 pages per Parse call, async | Scanned and photographed pages |
| Dictate | `dictate-v1` | Speech to clean text, live or up to 1 hour | Book journal, try-it check-ins |
| Token Factory | `embeddinggemma-2` | 768-dim embeddings | Library brain, spoiler-safe passage search |
| Content Studio | Voice cloning (beta) | Clone a voice, reuse `voice_id` | Not currently used (read-with-family dropped) |
| Voice Agents, Cowork | — | Dashboard platform / not in docs | Skip |

### Points and winning
- Final score: 90% judges (does it work, Sarvam depth, usefulness, originality, polish), 10% leaderboard.
- Leaderboard: progress 10 / 30 / 50 (started, building, shipped); products used in code 10 each for the first 3, then 5 each; 5 per commit day, +15 for all five days; project score up to 50; 2 per working Indian language, up to 10 languages; live link 10; demo video 10, README +5; social posts 4 each, up to 5 a day (tag @SarvamAI @SarvamForDevs #SarvamYearEndHackathon, then submit through the "Add a social post" form); product feedback form 10.
- Use the "Send update" form after each milestone (review takes ~3 hours, none from 12 to 8 AM IST).
- Winning the judges: one unforgettable two-minute demo, an India angle (scan an Indian-language book, discuss an English classic in your own language), Sarvam models chained in one flow, a visible "remember" half, and polish (fast first audio, visible loading and error states, cached demo book).

## To discuss
- [ ] Sid: your `UX_PLAN.md` is merged into `FIRST_RUN_PLAN.md` and `sid/ui` into `saarthak/ideas`. Saarthak's agents are building the plan on `saarthak/ideas` (reader, onboarding, Today, Community, auth). You keep working on `sid/ui`; tell Saarthak which files you touch, so we can merge without double work. (for: Sid)
- [ ] Suhaan: guests are gone (sign-in first, email/password plus Google); anything you build should assume a signed-in user. (for: Suhaan)
- [ ] Create MongoDB Atlas M0 (Mumbai) + Neo4j AuraDB Free; paste MONGODB_URI, NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD into backend/.env; Claude runs the migration (for: Saarthak)
- [ ] Sound on by default vs research (background sound slightly hurts silent reading): kept on per your call, soft and one-tap mute. Revisit after demo feedback? (for: Saarthak)
- [ ] Voices: audition the new expressive Bulbul narrators (aditi_en_stories etc.) — not listened to yet (for: Saarthak)

### Open questions from the full feature build (2026-12-27; my recommendation in brackets)
**Spoilers and honesty**
- [x] Book club "theorist" voice is dropped by the grounding check on famous books. Keep strict (often 2 voices) or loosen? [keep strict] (for: Saarthak) → **keep strict** (27 Dec)
- [x] Cliff suggestion peeks at the next page's tension (only a message is shown, never content). Allowed? [yes, message only] (for: Saarthak) → **yes, message only** (27 Dec)
- [x] Spoilers by choice: offer "turn this into a pin" after unlocking? [yes] (for: Saarthak) → **yes** (27 Dec)
- [x] S2 research behind it: keep "general evidence statements, labelled model knowledge, no citations", or build a curated source list later? [keep for hackathon] (for: Saarthak) → **curated source list per book** (27 Dec)
- [x] Decision points (biography): only the subject's own choices? Setup may show one page early (never the outcome) — OK or chapter breaks only? [subject only; OK] (for: Saarthak) → **subject only; one page early OK** (27 Dec)
**Psychology / UX**
- [x] Today warm-up: "tell me first" recall instead of a recap by default? (retrieval > re-reading) [yes] (for: Saarthak) → **recall first** (27 Dec)
- [x] Kids read-along gives 1-3 stars: does that break "no scores"? Words lighting up only? [words only] (for: Saarthak) → **words light up only, no stars** (27 Dec)
- [x] Mind-shift "before" statement: reader writes it (IKEA, honest) vs generated from page 1? [reader writes it] (for: Saarthak) → **reader writes it** (27 Dec)
- [x] Pin chime sits right after envelope reveal in the one-prompt order (4.2a doesn't mention pins). Keep? [yes] (for: Saarthak) → **keep order** (27 Dec)
- [x] Wrap-up only after ≥5 min sessions. Right threshold? [yes] (for: Saarthak) → **10+ min instead** (27 Dec)
- [x] Farewell cards: permanent exits only, or temporary ones (Bingley to London) too? [permanent only] (for: Saarthak) → **feature made optional, off by default; parked for later discussion** (27 Dec)
- [x] Streak freezes: 1 per 3 goal days, max 2; a day counts at min(goal, 5 min). OK? [OK] (for: Saarthak) → **OK** (27 Dec)
- [x] Daily nudge: what time, and triggered by a scheduled job or on session close? [scheduled, 8 pm IST] (for: Saarthak) → **scheduled, 8 pm IST** (27 Dec)
**Quality vs credits**
- [x] True word-timed highlighting (STT alignment of our own TTS) vs estimated timing? [estimated for now] (for: Saarthak) → **reader chooses estimated or exact in settings** (27 Dec)
- [x] Fiction relationship/map/old-words do a 3-pass read per chapter on first request (~45-60 s for 6 chapters). Pre-build on import or on demand? [pre-build for free classics only] (for: Saarthak) → **pre-build on every import for now; team vote in vote.md #1** (27 Dec)
- [x] Warm the other 4 classics before the demo (credits: ~1 Brain call per chapter + cast audio per page)? [yes, chapters 1-3 each] (for: Saarthak) → **yes, chapters 1-3 each** (27 Dec)
- [x] Translate era cards/takeaways into the reader's language (more Translate calls)? [yes when reader language ≠ book] (for: Saarthak) → **yes when reader language differs** (27 Dec)
- [x] Map: real map source for real places, or list-only when confidence is low? [list when unsure] (for: Saarthak) → **list when unsure** (27 Dec)
- [x] Digitise: build curl flattening/edge crop, or skip (Vision copes)? [skip] (for: Saarthak) → **skip** (27 Dec)
**Accounts and sharing**
- [x] Duels/voice notes/recommendations: require Google sign-in once Firebase exists? [yes] (for: Saarthak) → **yes, Google sign-in** (27 Dec)
- [x] Card links: a public /card/[code] page with the clip? [yes, small] (for: Saarthak) → **yes, small** (27 Dec)
- [x] Minors: we keep daily minute totals only; stats still show pages/books from reading position. OK under DPDP reading? [OK] (for: Saarthak) → **OK** (27 Dec)
- [x] UI translation: move all components' strings into en.json + a glossary override file? [yes] (for: Saarthak) → **yes** (27 Dec)
- [x] App icons (PWA 192/512) and product name still needed. (for: everyone) → **team decides later; vote.md #7** (27 Dec)
**New UI (2026-12-27)**
- [x] Reader header shows both "15 min to a pause" (bite meter) and "4 pages to the chapter's end". Keep one? [keep pages only] (for: Saarthak) → **pages only** (27 Dec)
- [x] Pulled book question: auto-open the Brain questions panel? [yes] (for: Saarthak) → **yes** (27 Dec)
- [x] Today warm-up: full "Previously in" screen or inline recap? [inline] (for: Saarthak) → **full screen** (27 Dec)
- [x] Day paper auto 7:00-18:00, or always night ink and remember? [auto, remember override] (for: Saarthak) → **always night ink (day paper one tap away)** (27 Dec)
- [x] Spines: generated colours or TypeCover artwork? [generated] (for: Saarthak) → **hybrid: generated colour + cover art strip** (27 Dec)
- [ ] Not done yet: echo arcs on the fore-edge (needs stored echo page pairs), fold not applied on the page, "Listen instead" needs a tap. (for: Claude)
**Deploy**
- [x] Install Fly CLI + `fly auth login`, create Vercel account; then I deploy. (for: Saarthak) → **later, after polish** (27 Dec)
- [x] Magic word in the browser: always-on listening is fragile (mic permission, battery, privacy, background tabs). Check feasibility early; hold-to-talk stays the fallback (for: everyone) → **build it, with on/off in settings** (27 Dec)
- [x] Team split for 26-30 Dec (Claude suggested by layer: 1 ingest + Brain + workers + data; 2 reader/listener PWA, voices, translation, offline; 3 talk features, memory, lenses) (for: Suhaan, Sid) → **Saarthak UI + Brain, Suhaan DB + ingest, Sid voice/talk/translation/demo (non-binding, vote.md #3)** (27 Dec)
- [x] Mongo + Neo4j: Saarthak chose both over Mongo-only. Confirm someone owns the sync (for: everyone) → **build before demo; Claude owns migration + sync (vote.md #4)** (27 Dec)
- [ ] Idea parked: public sharing. Safest form is sharing the Book Brain, notes and lenses, not the book text; friends read with their own copy (for: later)
- [x] Product name: decide later (for: everyone) → **later, vote.md #7** (27 Dec)
- [x] Day-by-day plan 26-30 Dec, once the team split is agreed (for: everyone) → **27 polish reader, 28 genres + DB, 29 deploy + demo, 30 submit (vote.md #6)** (27 Dec)
- [x] Memory palace: liked as a concept, but its normal form doesn't fit. Find the right form for fiction (for: everyone) → **Claude proposes a fiction form; also vote.md #2** (27 Dec)
- [x] Learn-better ideas for children's stories, poetry and plays: nothing picked yet (for: everyone) → **Claude designs, discusses with Saarthak** (27 Dec)
- [x] "All categories deep" in four days: agree which features each person owns, and which genre carries the demo (for: Suhaan, Sid) → **demo = fiction + one non-fiction (vote.md #5)** (27 Dec)
- [x] Tech stack, demo books, demo language: settled (see Architecture and Demo; Tamil leads the demo). Name moved to its own item (for: everyone)
- [x] Set up the public GitHub repo today so commit days count; the folder is not a git repo yet (for: everyone) → **done** (27 Dec)
- [ ] Final submission requirements: check Discord (for: everyone)
