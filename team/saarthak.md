# Saarthak

## Working on now
- Shaping the product idea before `PRD.md` is written (no code yet). Everything discussed so far is below under "Ideas".

## Done
- 2026-12-26: Read the hackathon page, checked the Sarvam docs, compiled the team's raw ideas, and decided the first product questions with Claude (see "Decisions so far").

## Ideas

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
- [ ] Magic word in the browser: always-on listening is fragile (mic permission, battery, privacy, background tabs). Check feasibility early; hold-to-talk stays the fallback (for: everyone)
- [ ] Still to cover: session wrap-up length, Today review style, offline, sharing, accessibility, nudge channel, architecture, accounts, copyright, UI languages, demo, team split (for: Saarthak, next round)
- [ ] Memory palace: liked as a concept, but its normal form doesn't fit. Find the right form for fiction (for: everyone)
- [ ] Learn-better ideas for children's stories, poetry and plays: nothing picked yet (for: everyone)
- [ ] "All categories deep" in four days: agree which features each person owns, and which genre carries the demo (for: Suhaan, Sid)
- [ ] Tech stack, product name, demo books and demo languages: not decided (for: everyone)
- [ ] Set up the public GitHub repo today so commit days count; the folder is not a git repo yet (for: everyone)
- [ ] Final submission requirements: check Discord (for: everyone)
