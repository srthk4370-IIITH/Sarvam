# Features

Every feature the team has proposed, each tied to the psychology behind it (`psychology.md`). This is the input for `PRD.md`; nothing here is final until we discuss it.

**Source:** Sa = Saarthak, Si = Sid, Su = Suhaan, Ps = psychology research, Ag = creative agent (2026-12-26), Cl = Claude.
**Status:** ✅ decided in discussion · 💬 to discuss · ❌ dropped.
**Type:** R = Read better, L = Learn better (remember).
**Effort** (4-day hackathon): S = under half a day, M = 1-2 days, L = 3+ days.

---

## 0. The design spine

Every feature must reinforce at least one concept from `psychology.md`. How it is presented (UI, voice, timing) must reinforce the same concept. The app keeps coming back to five feelings:

| Feeling | Concepts | Where it shows |
| --- | --- | --- |
| **"I'm in charge"** | SDT autonomy, reactance, sense of agency | Help dial, every feature optional, "why this appeared" chips, the reader picks when to stop |
| **"I need to know"** | Information gap, curiosity → memory, resumption urge (Ovsiankina) | Hmm pins, echo hooks, open threads, stop at a cliff, character-voice nudge |
| **"I called it"** | Pretesting, hypercorrection, competence | Sealed envelopes, decision points, guess-first fork, suspicion replay |
| **"I'm there"** | Narrative transportation, parasocial bonds, music | Full cast, whisper aside, scene light, talk to a character, breath marks |
| **"This is mine"** | IKEA effect, investment, identity, self-reference | Reader-signed cards, book palace, my edition, line that hit you, earned titles |

### Five patterns everything is built from (Ag, 💬)
These let one mechanism serve every genre, which also matches Sid's building-blocks idea.

| Pattern | What it is | Concepts |
| --- | --- | --- |
| **P1 Recall ladder** ✅ via help dial | All help climbs the same steps: *you try* → *point to the passage* → *hint* → *answer*. The reader decides how far to climb; the help dial sets the starting step | Guide don't tell (Bastani 2025), retrieval |
| **P2 Sealed envelope** | Every guess becomes a wax-sealed card with a one-tap confidence rating; it cracks open when the book resolves it | Pretesting, hypercorrection, variable reward |
| **P3 Hmm pin** | A question the reader owns, which the book answers later; it chimes when the answer is passed | Information gap, Ovsiankina |
| **P4 Reader-signed Brain** | The app suggests an entry (character, place, rule); the reader confirms, names or places it | IKEA effect, investment |
| **P5 Breath marks** | Prompts appear only at scene breaks, never mid-scene | Transportation |

### Engine (✅ all agreed)
- **Book Brain** (Sa): people and relations, places/events/time, threads and clues, ideas and terms, each with a first-seen position.
- **Spoiler wall** (Sa) with **five layers** (Su): filter before search; cross-book links only to read parts; prompt rule "only from given passages" (models know famous books); Prism final check; future questions become hmm pins (P3, Ag) instead of "keep reading".
- **Traits and building blocks** (Si, 💬): Prism detects traits per chapter (dialogue, concepts, arguments); features declare what they need; the system picks, caps and explains why. Blocks: reminder, claim check, voice cast, fold/filter, recall (+ converse, lens, moment suggested by Cl).
- **Session loop + palette** (Sa ✅): Before → During → After → Between, and every tool is also in a menu.

---

## 1. Ingest (getting the book in)

Discussed 2026-12-26. First-open features (narrator audition, Threshold, home time, head-start progress) moved to section 2.

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.1 | **Any input** | Sa | ✅ | R | Upload a PDF (text layer read directly), EPUB/TXT, or snap pages; image pages go to Sarvam Vision | Low friction = ability (Fogg) | M |
| 1.2 | **Read instantly, Brain builds ahead** | Sa | ✅ | R | Chapter 1 opens in about a minute; the Brain always stays ahead of the reader's page | No wait = no drop-off | M |
| 1.3 | **Smart capture** | Cl | ✅ | R | Camera auto-detects page edges, crops, flattens curl, splits two-page spreads; a blurry page gets an instant "retake?" before upload | Fewer failures = less frustration (ability) | M |
| 1.4 | **Companion mode / snap-to-position** | Sa | ✅ | R | Reading a paper book: snap the page you're on; it's matched to the text and becomes your position | Autonomy (keep your paper book) | M |
| 1.5 | **Digitise mode** | Sa | ✅ | R | Batch-snap pages into a full e-book | Ownership | M |
| 1.6 | **Mixed-language pages** | Cl | ✅ | R | Language detected per page/paragraph (a Hindi book with English quotes) and each part parsed correctly | Ability; India angle | S |
| 1.7 | **Auto title, author, cover** | Cl | ✅ | R | Vision + 105B read the title page; you confirm with one tap; the cover becomes the shelf card | Confirming makes it yours (IKEA-lite) | S |
| 1.8 | **Waking Brain progress** | Ag | ✅ | R | Brain-building shown as a constellation gaining unnamed silhouettes ("You'll meet 3 people tonight"); chapter 1 already lit and readable | Anticipation, endowed progress, honest progress | S |
| 1.9 | **Already on the shelf?** | Cl | ✅ | R | If it's a public-domain classic we've processed, the ready version opens instantly (cast audio, translations) | Low friction | S |
| 1.10 | **Page check report** | Cl | ✅ | R | Lists pages it couldn't read ("p.47 blurry, retake?") with a one-tap fix | Visible, honest failure handling | S |
| 1.11 | **Genre blend** | Sa | ✅ | R | Prism scores categories; the top one sets the session loop, the second adds lenses; user can edit | Personal relevance (SDT) | S |
| 1.12 | **Bite sessions** | Sa | ✅ | R | Book split into ~10-20 minute sessions at natural breaks | Spacing, daily beats binge (Horvath 2017) | S |
| 1.13 | **Export as PDF / EPUB, in any language** | Sa | ✅ | R | Download the digitised book as PDF or EPUB, in the original or translated into any supported language (a scanned Hindi book → Tamil EPUB). For uploads, private use only; public-domain books can be shared | Ownership; strong India angle (digitise a book in several languages) | M |
| 1.14 | **Pick up where you stopped + "Previously in <title>"** | Ag / Sa | ✅ | R+L | "Started this before?" Snap or scrub to your old page; the book opens there (e.g. 38%) with a "Previously in *Godaan*" card. You choose: "Tell me what you remember first" (it fills only the gaps) or "Just play the recap", and how deep (last scene / chapter / everything) | Endowed progress, fresh start, retrieval first but by choice | M |
| — | ~~Scan and Listen~~ | Ag | ❌ | | Not picked | | |

## 2. General (every book)

Discussed 2026-12-26.

### First open
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.1 | **Opening card: three silhouettes + "why this book?"** (Threshold v2) | Ag / Sa | ✅ | R+L | The opening card shows 3 shadowed things from chapter 1 (an object, a name, a place), unexplained; each lights up when you meet it. An optional voice line: "Why did you pick this book?"; on the last page it plays back: "You started this because…" | Curiosity gap (nothing asked of you), self-reference, identity, peak-end bookend | S |
| 2.2 | **Narrator audition** | Ag | ✅ single-POV books only | R | For memoirs, autobiographies and other one-voice books: three Bulbul voices read the opening line, you pick the narrator. Fiction and multi-POV books use the full cast instead | Autonomy, parasocial bond | S |
| 2.3 | **Head-start progress** | Ps | ✅ | R | A book never shows 0%; progress per chapter so the next goal looks close | Endowed progress, goal gradient | S |
| — | ~~Book's home time~~ | Ag | ❌ | | Not picked | | |

### Reading and listening
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.4 | **Read aloud, synced** | Sa | ✅ | R | Listen and read with a shared position; current sentence highlighted; paginated, not scrolled | Transportation; paging beats scrolling (Delgado 2018) | M |
| 2.5 | **Pace controls** | Ps | ✅ | R | Speed, 10-second rewind, tap a sentence to jump | Pace control improves understanding (fMRI 2024) | S |
| 2.6 | **Voices by genre** | Sa | ✅ | R | Full cast for fiction/plays/children; author voice + quoted voices for memoir; single narrator otherwise | Transportation, parasocial bonds | L |
| 2.7 | **Translation: rolling + parallel** | Sa | ✅ | R | Translated just ahead of your page; translated-only or side by side; tap a sentence to flip | Autonomy, relevance | M |
| 2.8 | **Code-switch dial** | Ag | ✅ | R+L | For a weaker language: 20% = only dialogue in it, 60% = paragraphs, 100% = whole book. Tapped words go to the word bank. "You read 40% Tamil this week" | Flow, competence, identity; India angle | M |

### The three hooks (shared by every genre)
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.9 | **Echo hooks** | Sa + Ag | ✅ | L | At a chapter break: a soft bell, "Something from chapter 2 is about to matter. Do you remember what happened at the well?" You answer by voice. When the payoff comes, an echo mark glows and plays your earlier answer back. Strength setting (off / light / full) | Retrieval, spacing, curiosity gap, prediction-error reward | M |
| 2.10 | **Sealed envelopes** | Ag + Sa | ✅ | L | Any guess (whodunit, outcome, next step of a proof) becomes a wax-seal card with a confidence tap, kept in a drawer; the seal cracks with a sound when you pass the resolving page. Confident wrong guesses come back in Today | Pretesting, hypercorrection, variable reward | M |
| 2.11 | **Hmm pins + "wait for the book"** | Ag | ✅ | R+L | Tap "hmm" to mark curiosity. Ask something the book answers later: "The book answers this. Keep it as your question?" The pin chimes on the answer page | Information gap kept, resumption urge | S-M |

### Asking
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.12 | **Ask anything (help dial decides)** | Sa / Ag / Ps | ✅ | R | Typed or spoken, spoiler-free, in any language. How it answers depends on the help dial: *Companion* (default) points to the passage first with "just tell me" right there; *Explorer* starts with hints ("what do you think?"); *Guide* answers straight. Always shows the source passage | Guide don't tell (Bastani 2025), autonomy, flow | M |
| 2.13 | **Read in one language, discuss in another** | Sa | ✅ | R | Read English, ask in Telugu or Hinglish | Relevance | S |
| 2.14 | **Rewind to the moment** | Ag | ✅ | R | "Go back to when she found the letter": jumps there (pages read only) with a "back to where I was" chip | Agency | S-M |
| 2.15 | **Spoilers by choice** | Ps | ✅ | R | Wall on by default; you can unlock one answer yourself, with a warning | Autonomy | S |
| — | ~~Margin ghosts~~ | Ag | ❌ | | Not picked ("who is this?" stays a normal question) | | |

### Building it yourself
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.16 | **Reader-signed cards** | Ag | ✅ | L | New characters arrive as unsigned cards; you confirm and can nickname them ("the grumpy uncle"); the nickname works everywhere, including voice | IKEA effect, self-reference | M |
| 2.17 | **Lenses: side panel + Book Brain page** | Sa | ✅ | R | 2-3 genre lenses beside the text; full Brain page for exploring | Competence | M |
| 2.18 | **Fold / filter** | Si | 💬 | R | Skip long descriptions; "just the arguments"; "just the ideas". Optional only | Autonomy; risk: works against deep reading if pushed | S |
| 2.19 | **Book journal** | Sa | ✅ | L | Voice notes while reading (Dictate), turned into your summary at the end | IKEA, self-reference | S |

### Session moments
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.20 | **Returning: "Previously in <title>"** | Sa / Ag | ✅ | L | Same choice as 1.14 on every return: "tell me what you remember first" or "just play the recap" | Retrieval by choice | M |
| 2.21 | **Session wrap-up** | Sa | ✅ | L | 60-90 seconds, skippable, one genre-specific moment | Retrieval, peak-end | S |
| 2.22 | **Stop at a cliff / "one more scene?"** | Ps | ✅ | R | At natural stops: stop here, or one more scene by choice; suggests stopping just after tension | Resumption urge, respectful alternative to autoplay | S |
| 2.23 | **Session heartbeat** | Ag | ✅ optional in PRD | R | Wrap-up shows a tiny tension line of today's pages with the peak marked; tap to replay that line in the cast voice | Peak-end | S |
| 2.24 | **Library brain** | Sa / Su | ✅ | L | Links to your other books and interests, as a small optional note | Elaboration, self-reference | M |

## 3. By genre

Each genre lists Read better first, then Learn better. Shared fiction tools (full cast, mood music, talk to a character, open threads, relationship web, AI book club) apply to every fiction sub-genre.

### 3.1 Fiction (shared)
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | **Full cast** | Sa | ✅ | R | Each character a distinct voice, emotion follows the scene | Transportation, parasocial | L |
| F2 | **Mood music** | Sa | ✅ | R | Prism mood score picks royalty-free tracks; subtle, switch-off | Music shapes emotion and memory | M |
| F3 | **Scene light** | Ag | 💬 | R | Background tint drifts slowly with the mood (dawn, dusk, storm) | Transportation | S |
| F4 | **Talk to a character** | Sa | ✅ | R | Ask why they did it; they answer in their voice, knowing only your page | Parasocial bond | M |
| F5 | **Open threads board** | Sa | ✅ | L | Every open mystery/promise at your page, ticked off when resolved; hmm pins (2.13) live here | Resumption urge (Ovsiankina), not the unreplicated Zeigarnik memory effect | M |
| F6 | **Time-scrub relationship web** | Sa | ✅ | L | Who loves/hates whom, with a slider through time | Visual memory | M |
| F7 | **AI book club** | Sa | ✅ | L | After a part or the end: a voice discussion with the fan, the critic and the theorist | Relatedness, elaboration | M |

### 3.2 Fantasy / sci-fi
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FS1 | **World glossary** | Sa | ✅ | R | Spoiler-safe terms, reader-signed (P4) | Competence | S |
| FS2 | **Book palace** (answers the open memory-palace question) | Ag | 💬 | L | Fog-of-war map: places appear as fog patches when first mentioned; you drag each to where you picture it; each place collects the scenes that happened there; Today asks "Walk to the Glass Tower. What happened here?" | Method of loci, IKEA, discovery as variable reward | M (node map) / L |
| FS3 | **World rules notebook** | Ag | 💬 | L | You note rules as you discover them ("magic costs memory"); when the story seems to bend one, a margin mark asks "Did that break a rule you wrote?" | IKEA, elaboration, prediction error | M |

### 3.3 Mystery / thriller
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| M1 | **Clue tracker** | Sa | ✅ | R | Clues you pin (P4) | IKEA | S |
| M2 | **Suspect board + suspicion replay** | Sa / Ag | ✅ / 💬 | L | A suspicion slider per suspect; at the reveal, an animation replays how your suspicion moved: "You suspected the butler most in chapter 4" | Hypercorrection, pretesting, peak-end | M |
| M3 | **Fair-play check** | Ag | 💬 | L | After the reveal: "The author left 3 clues pointing here. You pinned 2," highlighted on a timeline | Competence, identity ("clue-catcher") | S |

### 3.4 Romance / drama
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| RD1 | **Relationship weather** | Ag | 💬 | R+L | Each link in the web shows weather at your page (sun, cloud, storm); forecast "will this storm clear?" as an envelope | Parasocial, pretesting | S-M |

### 3.5 Classics
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | **Old words explained inline** | Sa | ✅ | R | Tap an old word for its meaning | Flow (removes friction) | S |
| C2 | **Then-and-now converter** | Ag | 💬 | R | "Four annas" → "about ₹X today, a day's wage", spoken, labelled "outside the book" | Self-reference, elaboration | S |
| C3 | **Historical background** | Sa | ✅ | R | Era context, labelled "outside the book" | Elaboration | S |
| C4 | **Word bank** | Sa | ✅ | L | Tapped words become a spaced-repetition deck in your language | Spacing, retrieval | S |

### 3.6 Children's stories
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| K1 | **Expressive narration, picture-word meanings, fun questions** | Sa | ✅ | R | As planned | Transportation | M |
| K2 | **Your turn, storyteller** | Ag | 💬 | L | At a fork: "What will the crow do?" The child answers aloud; the narrator reacts warmly; next day one recall question, and each recalled character's voice joins the child's **sound shelf** | Pretesting, retrieval, a collection instead of points | M |
| K3 | **Dinner-table questions** | Ag | 💬 | L | The parent gets a 30-second recap in Hindi/Bhojpuri plus 2 questions to ask at dinner | Relatedness, spaced retrieval; DPDP-safe (declared choices) | S |

### 3.7 Biography / memoir / history
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | **Life timeline, people map, "what was happening then"** | Sa | ✅ | R | As planned, outside-the-book context labelled | Elaboration | M |
| B2 | **Era mind-mashup** | Sa | ✅ | L | "What the world felt like" card per period: events, prices, technology, mood of the times | Elaboration, self-reference | S |
| B3 | **Decision points + agreement ledger** | Sa / Ag | ✅ / 💬 | L | "What would you do?" before big choices; the tally adds up: "You and Gandhi chose alike 6 of 11 times"; Today replays the biggest disagreement | Pretesting, self-reference, identity | S |
| B4 | **Interview them at that age** | Sa | ✅ | R | Talk to the person as they were at your page | Parasocial bond | M |
| B5 | **Letters across time** | Ag | 💬 | L | At a decision point, dictate a one-line letter to them ("Mohan, 24: don't get on that ship"); on the final page, the older person answers it by voice | Parasocial, resumption urge (a letter waiting for a reply), peak-end | M |
| B6 | **Cause jigsaw (history)** | Sa / Ag | 💬 | L | Before an event, drag cause cards (from pages read) onto it and predict the outcome; the reading confirms or corrects | IKEA, pretesting | M |

### 3.8 Self-help
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | **Key takeaways, checklist, worked examples with your numbers, reflection questions** | Sa | ✅ | R | As planned | Self-reference | M |
| S2 | **Evidence label** | Si | 💬 | R | Each claim tagged study / story / opinion (Prism) | Autonomy (the reader judges) | S |
| S3 | **Try-it experiments + when-then chip** | Sa / Ag | ✅ / 💬 | L | Each idea becomes a 1-day experiment; "Make it a plan" chip: "When I sit at my desk, I'll…"; the nudge quotes your own words back | Implementation intentions, self-reference | S |
| S4 | **My rulebook → My edition** | Sa / Ag | ✅ / 💬 | L | Your verdict on each tested principle (worked / sort of / didn't); at the end a one-page "My edition of *As a Man Thinketh*" in your words and language | IKEA, autonomy, identity | M |

### 3.9 Academic
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | **Formula sheet, step-by-step, code explained, compare concepts, flashcards, practice tasks** | Sa | ✅ | R+L | As planned | Retrieval, spacing | M |
| A2 | **Guess the next step** | Ag | 💬 | L | The next line of a worked example is blurred; predict it, Prism scores how close you are, then it unblurs (tap to skip any time) | Pretesting, generation effect | S-M |
| A3 | **Teach the curious kid** | Ag | 💬 | L | A persona you pick (a curious 12-year-old, a dadi in Tamil) asks you to explain a concept; it asks one follow-up on what you missed, never lectures | Self-explanation / protégé effect, roles reversed (no spoon-feeding) | M |

### 3.10 Ideas / philosophy
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| I1 | **Argument map, counterpoints, analogies, jargon explainer** | Sa | ✅ | R | As planned | Elaboration | M |
| I2 | **Claim check** | Si | 💬 | R | "Does the author really say this?" (Prism) | Autonomy | S |
| I3 | **Debate the author + mind-shift meter** | Sa / Ag | ✅ / 💬 | L | Rate agreement 0-10 before and after a debate; a line shows how your view moved over the book | Self-reference, competence | S |
| I4 | **Thinkers' table** | Ag | 💬 | L | Invite a thinker from another book you've read to answer this author; each argues only from pages you've read; you moderate | Elaboration, relatedness | M |

### 3.11 Poetry and plays
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | **Line-by-line meaning, expressive recital, voice per role, read one role yourself** | Sa | ✅ | R | As planned | Transportation | M |
| P2 | **The line that hit you** | Ag | 💬 | L | Tap the line that landed and say why; your anthology keeps line + recital + your voice; Today plays one "morning line" pausing before the last word | Self-reference, IKEA, light retrieval | S |
| P3 | **Three-tongue recital** | Ag | 💬 | R | The poem in the original, then your language; pick which version of each line sings better, building your own blended translation | Autonomy, IKEA | S-M |
| P4 | **Director's chair (plays)** | Ag | 💬 | R+L | Before a key line, choose how it's delivered (tender / mocking / furious); Bulbul performs it; later lines show if your reading held up. Risk: check Bulbul's emotion control | Autonomy, pretesting, transportation | M |

---

## 4. During reading, in the moment

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | **Hold-to-talk + magic word** | Sa | ✅ | R | Commands and questions any time; magic word to be tested in the browser | Agency | M |
| D2 | **Whisper aside** | Ag | 💬 | R | Answers come in a low aside voice while the cast narration ducks under it instead of stopping; let go and the scene fades back | Protects transportation | S |
| D3 | **Guess-first fork** | Ag / Ps | 💬 | L | "Why did she do that?" → chips: "Let me guess first" / "Just tell me" | Pretesting, autonomy | S |
| D4 | **Energy check** | Ag | 💬 | R | On open, one tap: tired / normal / sharp. Tired = listen mode with fewer prompts; sharp = more envelopes and echoes | Flow, autonomy | S |
| D5 | **Cliff bookmark** | Ag | 💬 | R | Stop audio mid-scene and the next session starts one beat earlier: "You were right here," replaying the tense line | Resumption urge, transportation | S |
| D6 | **Why-this-appeared chip** | Si / Ag | 💬 | R | Every prompt carries a tiny "why" ("You've passed 3 clues since your last guess"), with "less of this" one tap away | Agency, reactance prevention | S |
| D7 | **Inline moments** | Sa | ✅ | L | Predict the twist, decision points, old words: shown only at breath marks (P5) | Pretesting, transportation | S |

---

## 5. Sharing

Copyright rule: share the reader's own words and reactions, never the book's pages. Uploaded books stay private (✅). Public sharing of whole books is parked (💬, Sa).

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SH1 | **Share a moment / take card** | Sa / Ag | ✅ / 💬 | R | A short quote (capped) in your language, a 10-second clip in the cast voice, and your one-line take shown large | Identity, relatedness; feeds our daily posts | S |
| SH2 | **Guess duel** | Ag | 💬 | L | Send a sealed prediction to a friend reading the same book; both seals open only when each passes the resolving page | Relatedness, pretesting, spoiler-safe suspense | M (free classics only) |
| SH3 | **Page-locked voice notes** | Ag | 💬 | R | Leave a voice note on a page for a friend; it stays a blurred envelope in their margin until they reach it ("Amma left you something on page 88"), translated into their language | Curiosity gap, resumption urge, relatedness | M-L (free classics only) |
| SH4 | **Spoiler-aware reading pair** | Ag | 💬 | R | Two people read the same book in their own languages; shared chat greys out anything past the slower reader | Relatedness | L |
| SH5 | **My edition / anthology share** | Ag | 💬 | L | Share your self-help edition or poetry anthology: your words and voice, no book text | Identity, IKEA showcase | S |
| SH6 | **Share the Brain, not the text** | Cl | 💬 parked | R | Friends get your notes and lenses and read with their own copy | Relatedness | M |

---

## 6. Personalisation

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PE1 | **Voice onboarding** | Sa | ✅ | R | In your language: reading language, talk language, daily goal | Autonomy | M |
| PE2 | **Reader profile** | Su | 💬 | R | Languages, goal, interests, books finished, words looked up, quiz results | Self-reference | M |
| PE3 | **Age bands** | Su | 💬 | R | Under 13 / 13-17 / 18+: explanation depth, features, mature content; under-18 profiles built from declared choices (DPDP) | Flow, safety | M |
| PE4 | **Help dial** | Ps / Ag | ✅ | R | Explorer (starts at "you try") / Companion / Guide (starts at the answer); per book, change any time | Guide don't tell, flow, autonomy | S |
| PE5 | **Your-world analogies** | Su / Ag | 💬 | R | Explanations use your declared city, job or interests ("like a run chase") | Self-reference | S |
| PE6 | **Curiosity fingerprint** | Ag | 💬 | R | "You tap people most, so the cast lens is first. [Undo]" (adults only) | Autonomy with transparency | S |
| PE7 | **UI in 11 languages** | Sa | ✅ | R | Interface follows your language | Personal relevance | S |
| PE8 | **Accessibility mode** | Sa | ✅ | R | Large text, full voice navigation, screen-reader friendly | Ability (Fogg), inclusion | M |

---

## 7. App-wide

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | **Today: daily audio episode** | Sa / Ag | ✅ / 💬 upgrade | L | 3-5 minutes. Opens cold on yesterday's cliffhanger line in the cast voice, plays *your* clip ("Yesterday you said: 'I don't trust Wickham'"), one recall question, one envelope reveal, ends on a tease | Spacing, self-reference, peak-end, resumption urge | M |
| G2 | **One Today queue** | Sa | ✅ | L | All memory items from all books, spaced repetition | Spacing (d≈0.5-0.85) | M |
| G3 | **Character-voice nudge** | Sa / Ag | ✅ / 💬 | R | The one daily push: 5 seconds in the voice of the last character you saw, using a line you've already read, at your home time | Resumption urge, parasocial, no guilt | S |
| G4 | **Week rings (forgiving streak)** | Sa / Ps / Ag | ✅ / 💬 | R | "4 of 5 reading days this week"; rest days are soft dots, not gaps | Forgiveness (Lally), slack in goals | S |
| G5 | **Fresh-start moments** | Ps | 💬 | R | Mondays, the 1st, New Year ("new year, new book"); a lapse becomes a fresh start | Fresh start effect | S |
| G6 | **Comeback shelf** | Ag | 💬 | R | Photograph your shelf of unfinished books; each becomes a comeback card ("New week. Pick up *Godaan* at chapter 6?"). Risk: reading spines with Vision; typed titles as fallback | Fresh start, identity, endowed progress | M |
| G7 | **Reader identity + earned titles** | Ps / Ag | 💬 | R | "3 books this year, 41 characters met, 6 twists called"; titles with the evidence behind them ("Clue-catcher: spotted 4 before the detective") | Identity-based motivation, competence; no points | S |
| G8 | **Library constellation** | Ag | 💬 | L | Every person and idea you've met across books is a star in your sky; stars from different books link | Identity, investment | M |
| G9 | **Curtain call (end of book)** | Ag | 💬 | L | The cast takes a bow, each with one real line in their voice; the Threshold envelope opens; prediction accuracy, suspicion replay or agreement ledger, replies to letters across time; three "next book" doors | Peak-end, parasocial closure, identity | M |
| G10 | **Reading stats** | Sa | ✅ | R | Minutes, pages, books, words learned | Competence | S |
| G11 | **Offline commute pack** | Sa | ✅ | R | Next session's text and audio downloaded | Ability | M |
| G12 | **Free classics shelf** | Sa | ✅ | R | Public-domain books ready to read | Low friction | S |

---

## 8. Signature moments for the demo (Ag, 💬)

1. **"You tell me first" in Tamil:** snap a half-read paper Premchand page → "Before I remind you, where were we?" → the judge answers → the app adds only what they missed → full cast picks up mid-scene. (Vision, Saaras, Prism, 105B, Bulbul)
2. **Wait for the book:** "Does Hori get his cow?" → "The book answers this. Keep it as your question?" → a hmm pin drops → jump ahead → the pin chimes "answered on page 112".
3. **Echo hook:** a chapter-end bell, "Do you remember what happened at the well?" → voice answer → two pages later the echo mark plays the judge's own answer.
4. **Seal cracks:** a confident wrong prediction opens with a sound; next morning's Today opens on it in the reader's own voice.
5. **Curtain call:** the cast bows on the last page; the minute-one Threshold envelope opens.

---

## 9. Dropped (don't re-propose without a new angle) ❌
Character diary, retell to a friend, chapter trailers, "has this happened to you?" prompts in fiction, character leitmotifs, the other side (other-POV retell), step into the scene, "who said it?" quiz, age mirror, scenario recall quizzes, memorise a poem by progressive hiding, kids' story replay game, read with family / parent voice clone, separate merged companion (talk features stay separate).

## 10. Open risks
- **Scope:** about 100 features. The PRD must choose a build order; the five patterns (P1-P5) are what make "all deep" possible.
- **Echo hooks** hint that something matters (mild foreshadowing); needs a strength setting and tests on famous books.
- **Bulbul emotion control** may be limited (director's chair, full cast emotion): check the docs.
- **Shared positions** for guess duel and page-locked notes: free classics only for the hackathon.
- **Comeback shelf:** Vision on book spines is untested.
- **Children:** declared choices only; no curiosity fingerprint for minors (DPDP).
