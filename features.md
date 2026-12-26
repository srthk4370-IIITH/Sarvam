# Features

Every feature the team proposed, each tied to the psychology behind it (`psychology.md`), as walked through by Saarthak on 2026-12-26. This is the input for `PRD.md`.

**Source:** Sa = Saarthak, Si = Sid, Su = Suhaan, Ps = psychology research, Ag = creative agent, Cl = Claude.
**Status:** ✅ decided · 💬 still open · ❌ dropped (listed in section 9).
**Type:** R = Read better, L = Learn better (remember).
**Effort** (4-day hackathon): S = under half a day, M = 1-2 days, L = 3+ days.

---

## 0. The design spine

Every feature must reinforce at least one concept from `psychology.md`, and its presentation (UI, voice, timing) must reinforce the same concept. The app keeps coming back to five feelings:

| Feeling | Concepts | Where it shows |
| --- | --- | --- |
| **"I'm in charge"** | SDT autonomy, reactance, sense of agency | Help dial, every feature optional, the reader picks when to stop, "who's in the scene" only on request, spoilers by choice |
| **"I need to know"** | Information gap, curiosity → memory, resumption urge (Ovsiankina) | Opening silhouettes, hmm pins, echo hooks, open threads, lore codex, stop at a cliff, cliffhanger nudge |
| **"I called it"** | Pretesting, hypercorrection, competence | Sealed envelopes, reveal reactions, suspicion replay, decision points, guess-first fork, guess the next step |
| **"I'm there"** | Narrative transportation, parasocial bonds, music | Full cast, mood music, ambient soundscape, scene light, talk to a character, breath marks, farewell card |
| **"This is mine"** | IKEA effect, investment, identity, self-reference | Reader-signed cards, name your chapter, world rules notebook, my edition, line that hit you, library constellation |

### Five patterns everything is built from (Ag)
One mechanism serves every genre, which also matches Sid's building-blocks idea.

| Pattern | Status | What it is | Concepts |
| --- | --- | --- | --- |
| **P1 Recall ladder** | ✅ via help dial | All help climbs the same steps: *you try* → *point to the passage* → *hint* → *answer*. The help dial sets the starting step; the reader can always jump to the answer | Guide don't tell (Bastani 2025), retrieval |
| **P2 Sealed envelope** | ✅ | Every guess becomes a wax-sealed card with a one-tap confidence rating; it cracks open when the book resolves it | Pretesting, hypercorrection, variable reward |
| **P3 Hmm pin** | ✅ | A question the reader owns, which the book answers later; it chimes when the answer is passed | Information gap, Ovsiankina |
| **P4 Reader-signed Brain** | ✅ | The app suggests an entry (character, rule, clue); the reader confirms, names or pins it | IKEA effect, investment |
| **P5 Breath marks** | ✅ | Prompts appear only at scene breaks, never mid-scene | Transportation |

### Engine
- **Book Brain** (Sa ✅): people and relations, places/events/time, threads and clues, ideas and terms, each with a first-seen position.
- **Spoiler wall** (Sa ✅) with **five layers** (Su ✅): filter before search; cross-book links only to read parts; prompt rule "only from given passages" (models know famous books); Prism final check; future questions become hmm pins (P3) or, in talk mode, are refused in character.
- **Traits and building blocks** (Si, 💬 to settle with Sid): Prism detects traits per chapter; features declare what they need; the system picks, caps and explains why. Blocks: reminder, claim check, voice cast, fold/filter, recall (+ converse, lens, moment suggested by Cl).
- **Session loop + palette** (Sa ✅): Before → During → After → Between; every tool is also in a menu.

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
| 2.18 | **Fold / filter** | Si | 💬 not picked by Saarthak; settle with Sid | R | Skip long descriptions; "just the arguments"; "just the ideas". Optional only | Autonomy; risk: works against deep reading if pushed | S |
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

Shared fiction tools apply to every fiction sub-genre.

### 3.1 Fiction (shared)
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | **Full cast** | Sa | ✅ | R | Each character a distinct voice, emotion follows the scene | Transportation, parasocial | L |
| F2 | **Mood music** | Sa | ✅ | R | Prism mood score picks royalty-free tracks; subtle, can be switched off | Music shapes emotion and memory | M |
| F3 | **Ambient soundscape** | Cl | ✅ | R | Rain, crowd, temple bells, battle (royalty-free) cued by the scene; same switch as music | Transportation | M |
| F4 | **Scene light** | Ag | ✅ | R | Background tint drifts slowly with the scene's mood (dawn, dusk, storm) | Transportation | S |
| F5 | **Breath marks rule** | Ag | ✅ | R | Envelopes, echoes and decision points appear only at scene breaks, never mid-scene | Protects transportation | S |
| F6 | **Cliff bookmark** | Ag | ✅ | R | Stop audio mid-scene (metro stop) and next session starts one beat earlier: "You were right here," replaying the tense line | Resumption urge | S |
| F7 | **Who's in this scene (on request)** | Cl | ✅ button only | R | A button shows the 2-4 characters present now, with your nicknames. Never shown unless tapped (no spoon-feeding) | Reduces load of big casts, autonomy | S |
| F8 | **Name your chapter** | Cl | ✅ | L | At chapter end you give it your own title (voice or type); the contents page shows your titles, a memory index you built | Generation effect, IKEA | S |
| F9 | **Open threads board** | Sa | ✅ | L | Every open mystery/promise at your page, ticked off when resolved; hmm pins live here | Resumption urge | M |
| F10 | **Time-scrub relationship web** | Sa | ✅ | L | Who loves/hates whom, with a slider through time | Visual memory | M |
| F11 | **AI book club** | Sa | ✅ | L | After a part or the end: voice discussion with the fan, the critic and the theorist | Relatedness, elaboration | M |

#### Talk to a character (Sa ✅), made deeper
All answers are grounded only in pages read. Saarthak: "these are momentous"; keep adding dynamic moments like these.

| # | Feature | Src | Status | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | **Talk to a character** | Sa | ✅ | Ask why they did it; they answer in their voice, knowing only your page | Parasocial bond | M |
| T2 | **Spoilers refused in character** | Cl | ✅ | Ask about the future and they dodge in their own voice ("You'll see soon enough, my friend") instead of a system message | Spoiler wall becomes part of the story; transportation | S |
| T3 | **Characters remember you** | Cl | ✅ | Across sessions they recall your chats ("Last week you asked me about the letter. Still suspicious?") | Parasocial bond, relatedness | S-M |
| T4 | **Two-character hot seat** | Cl | ✅ | Ask two characters the same question; they answer in their voices and disagree from their own viewpoints | Elaboration | M |
| T5 | **Reveal reactions** | Cl | ✅ dynamic | Fires only in the moment, and only if you'd pegged them: at the reveal, the character comments on your earlier guess or suspicion ("You had me pegged in chapter 4!") | Hypercorrection, peak-end, links envelopes and suspicion replay | S |
| T6 | **Farewell card** | Cl | ✅ dynamic | When a character you talked to a lot dies or leaves the story, a quiet card after the scene: their last line in their voice + snippets of your chats | Parasocial closure (research on "breakups" with fictional characters) | S |

### 3.2 Fantasy / sci-fi
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FS1 | **World glossary + lore codex unlocks** | Sa / Cl | ✅ | R+L | Entries appear as locked silhouettes when a term is first mentioned unexplained, and fill in only when the book explains them; reader-signed | Information gap mirrors the author's world-building; discovery reward | S-M |
| FS2 | **Places and factions map + journey line** | Sa / Cl | ✅ | R | The heroes' route draws itself across the map as you read, with distance left to the destination as known so far | Goal gradient through the story | M |
| FS3 | **World rules notebook** | Ag | ✅ | L | You note rules as you discover them ("magic costs memory"); when the story seems to bend one, a mark at the next break asks "Did that break a rule you wrote?" | IKEA, elaboration, prediction error | M |
| — | More fantasy depth | Sa | 💬 | | Saarthak: "a lot of fiction could be done in fantasy"; all shared fiction tools apply, more ideas welcome | | |

### 3.3 Mystery / thriller
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| M1 | **Clue tracker** | Sa | ✅ | R | Clues you pin (P4) | IKEA | S |
| M2 | **Suspect board + suspicion replay** | Sa / Ag | ✅ | L | A suspicion slider per suspect; at the reveal, an animation replays how your suspicion moved ("You suspected the butler most in chapter 4") | Hypercorrection, pretesting, peak-end | M |
| M3 | **Predict the twist** | Sa | ✅ | L | Whodunit as a sealed envelope | Pretesting | S |
| M4 | **Fair-play check** | Ag | ✅ | L | After the reveal: "The author left 3 clues pointing here. You pinned 2," highlighted on a timeline | Competence, identity | S |

### 3.4 Romance / drama
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| RD1 | **Relationship map** | Sa | ✅ | R | As planned (uses F10) | Visual memory | S |
| RD2 | **Relationship weather** | Ag | ✅ | R+L | Each link shows weather at your page (sun, cloud, storm); forecast "will this storm clear by Part 2?" as an envelope | Parasocial, pretesting | S-M |

### 3.5 Classics
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | **Old words explained inline** | Sa | ✅ | R | Tap an old word for its meaning | Flow | S |
| C2 | **Historical background** | Sa | ✅ | R | Era context, labelled "outside the book" | Elaboration | S |
| C3 | **Then-and-now converter** | Ag | ✅ | R | Tap "four annas": spoken modern meaning in your language ("about ₹X today, a day's wage"), labelled "outside the book" | Self-reference, elaboration | S |
| C4 | **Author's world card** | Cl | ✅ | R | When relevant, a card on the author's own world when writing this (Premchand under the Raj, Austen's England), labelled "outside the book" | Elaboration | S |
| C5 | **Then vs your city** | Cl | ✅ | R | Places and customs mapped to your declared city or life ("this ball is like a big wedding sangeet") | Self-reference | S |
| C6 | **Word bank** | Sa | ✅ | L | Tapped words become a spaced-repetition deck in your language | Spacing, retrieval | S |

### 3.6 Children's stories
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| K1 | **Expressive narration, picture-word meanings, fun questions** | Sa | ✅ | R | As planned | Transportation | M |
| K2 | **Your turn, storyteller** | Ag | ✅ | L | At a story fork: "What will the crow do?" The child answers aloud; the narrator reacts warmly; next day one recall question, and each remembered character's voice joins the child's sound shelf | Pretesting, retrieval, a collection instead of points | M |
| K3 | **Read-along stars** | Cl | ✅ | R+L | The child reads a line aloud; Saaras follows and words light up as they're read correctly (no scores, no red marks). Any Indian language | Competence, literacy practice | M |
| K4 | **Sound-effect taps** | Cl | ✅ | R | Tap the cow, the drum, the rain in the text to hear it | Delight, transportation | S |

### 3.7 Biography / memoir / history
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | **Life timeline, people map, "what was happening then"** | Sa | ✅ | R | As planned, outside-the-book context labelled | Elaboration | M |
| B2 | **Era mind-mashup** | Sa | ✅ | L | "What the world felt like" card per period: events, prices, technology, mood of the times | Elaboration | S |
| B3 | **Mind in its time** | Sa | ✅ new | R+L | For key moments, the person's psychological state (as shown in the book) set against the social and psychological climate of that time: why someone in that era would feel or act this way. Book-grounded state + labelled outside-the-book context | Elaboration, empathy, self-reference | M |
| B4 | **Decision points + agreement ledger** | Sa / Ag | ✅ | L | "What would you do?" before big choices; the tally adds up ("You and Gandhi chose alike 6 of 11 times"); Today replays the biggest disagreement | Pretesting, self-reference, identity | S |
| B5 | **Interview them at that age** | Sa | ✅ | R | Talk to the person as they were at your page | Parasocial bond | M |
| B6 | **Letters across time** | Ag | ✅ | L | At a decision point, dictate a one-line letter to them ("Mohan, 24: don't get on that ship"); on the final page, the older person replies by voice | Parasocial, resumption urge, peak-end | M |
| B7 | **Where it happened** | Cl | ✅ | R | Real places on a real map with what they are today ("Pietermaritzburg station, now"); tap to hear the passage | Place memory, elaboration | M |

### 3.8 Self-help
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | **Key takeaways, checklist, worked examples with your numbers, reflection questions** | Sa | ✅ | R | As planned | Self-reference | M |
| S2 | **Research behind it** | Sa | ✅ new, 💬 how | R | At key claims, what research says (supports / mixed / contradicts). Risk: the model can invent citations; settle the source in the PRD (curated list, or "general evidence" without fake citations) | Critical reading, autonomy | M |
| S3 | **Try-it experiments + when-then chip** | Sa / Ag | ✅ | L | Each idea becomes a 1-day experiment; "Make it a plan": "When I sit at my desk, I'll…"; the nudge quotes your own words back | Implementation intentions, self-reference | S |
| S4 | **My rulebook → My edition** | Sa / Ag | ✅ | L | Your verdict on each tested principle (worked / sort of / didn't); at the end a one-page "My edition of *As a Man Thinketh*" in your words and language | IKEA, autonomy, identity | M |

### 3.9 Academic
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | **Formula sheet, step-by-step, code explained, compare concepts, flashcards, practice tasks, quizzes** | Sa | ✅ | R+L | As planned | Retrieval, spacing | M |
| A2 | **Guess the next step** | Ag | ✅ | L | The next line of a worked example is blurred; predict it, Prism scores how close, then it unblurs (tap to skip any time) | Pretesting, generation effect | S-M |
| A3 | **Teach the curious kid** | Ag | ✅ | L | A persona you pick (a curious 12-year-old, a dadi in Tamil) asks you to explain a concept; one follow-up on what you missed; never lectures | Self-explanation, roles reversed | M |
| A4 | **Confusion pin** | Cl | ✅ | L | Tap "??" on a paragraph you didn't get; not explained right away unless you ask; it comes back after the next section or in Today, often resolved by then | Desirable difficulty, autonomy | S |
| A5 | **Exam mode** | Cl | ✅ | L | Set a test date; Today shifts to more recall from that book, spacing planned backward from the date | Spacing | S |

### 3.10 Ideas / philosophy / essays
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| I1 | **Argument map, counterpoints, analogies, jargon explainer** | Sa | ✅ | R | As planned | Elaboration | M |
| I2 | **Debate the author + mind-shift meter** | Sa / Ag | ✅ | L | Rate agreement 0-10 before and after a debate; a line shows how your view moved across the book | Self-reference, competence | S |
| I3 | **Steelman me** | Cl | ✅ | L | You state your view; the AI makes the strongest version of the author's opposite case using only the book; you rebut | Elaboration | S |
| I4 | **Thinkers' table** | Ag | ✅ | L | Invite a thinker from another book you've read to answer this author; each argues only from pages you've read; you moderate by voice | Elaboration, relatedness | M |

### 3.11 Poetry and plays
| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | **Line-by-line meaning, expressive recital, voice per role, read one role yourself** | Sa | ✅ | R | As planned | Transportation | M |
| P2 | **Many readings of a line** | Sa | ✅ new | R | For a rich line, several interpretations side by side (literal, emotional, historical, the poet's life); you pick the one that rings true, or add your own | Autonomy, elaboration | S |
| P3 | **The line that hit you** | Ag | ✅ | L | Tap the line that landed and say why; your anthology keeps line + recital + your voice; Today plays one "morning line" pausing before the last word | Self-reference, IKEA, light retrieval | S |

---

## 4. During reading, in the moment

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | **Hold-to-talk + magic word** | Sa | ✅ | R | Commands and questions any time; magic word to be tested in the browser | Agency | M |
| D2 | **Inline moments** | Sa | ✅ | L | Predict the twist, decision points, old words: only at breath marks | Pretesting, transportation | S |
| D3 | **Guess-first fork** | Ag / Ps | ✅ | L | Asking a "why" question: chips "Let me guess first" / "Just tell me"; guessing makes a mini envelope | Pretesting, autonomy | S |
| D4 | **Dynamic moments** | Cl | ✅ | L | Reveal reactions (T5), farewell card (T6), echo payoffs (2.9), seals cracking (2.10), pins chiming (2.11): all fire only when something the reader did meets the story | Prediction-error reward, parasocial bonds | (in each feature) |

---

## 5. Sharing

Copyright rule: share the reader's own words and reactions, never the book's pages. Uploaded books stay private.

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SH1 | **Take card** | Sa / Ag | ✅ | R | A short capped quote in your language, a 10-second clip in the cast voice, your one-line take shown large. Feeds our daily social posts | Identity, relatedness | S |
| SH2 | **Guess duel** | Ag | ✅ | L | Send a sealed prediction to a friend reading the same book; both seals open only when each passes the resolving page | Relatedness, pretesting | M (free classics only) |
| SH3 | **Page-locked voice notes** | Ag | ✅ | R | Leave a voice note on a page for a friend; a blurred envelope in their margin until they reach it ("Amma left you something on page 88"), translated into their language | Curiosity gap, relatedness | M-L (free classics only) |
| SH4 | **Recommend with a sealed hook** | Cl | ✅ | R | Recommend a book with a sealed question ("Tell me who you suspect by chapter 5"); it opens when the friend gets there | Curiosity as the pitch | S |

---

## 6. Personalisation

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PE1 | **Voice onboarding** | Sa | ✅ | R | In your language: reading language, talk language, daily goal | Autonomy | M |
| PE2 | **Help dial** | Ps / Ag | ✅ | R | Explorer (hints first) / Companion (passage first, default) / Guide (straight answers); per book | Guide don't tell, flow, autonomy | S |
| PE3 | **Reader profile** | Su | ✅ | R | Languages, goal, interests, books finished, words looked up, quiz results | Self-reference | M |
| PE4 | **Age bands** | Su | ✅ | R | Under 13 / 13-17 / 18+: explanation depth, features, mature content; under-18 profiles from declared choices (DPDP) | Flow, safety | M |
| PE5 | **Your-world analogies** | Su / Ag | ✅ | R | Explanations use your declared city, job or interests ("like a run chase") | Self-reference | S |
| PE6 | **UI in 11 languages** | Sa | ✅ | R | Interface follows your language | Relevance | S |
| PE7 | **Accessibility mode** | Sa | ✅ | R | Large text, full voice navigation, screen-reader friendly | Ability, inclusion | M |

---

## 7. App-wide

| # | Feature | Src | Status | Type | What the reader experiences | Psychology | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | **Today: daily audio episode** | Sa / Ag | ✅ upgraded | L | 3-5 minutes. Opens cold on yesterday's cliffhanger line in the cast voice, plays *your* clip ("Yesterday you said: 'I don't trust Wickham'"), one recall question, one envelope reveal, ends on a tease | Spacing, self-reference, peak-end, resumption urge | M |
| G2 | **One Today queue** | Sa | ✅ | L | All memory items from all books, spaced repetition | Spacing | M |
| G3 | **Daily streak + freezes** | Sa / Ps | ✅ | R | Day count with 1-2 rest-day freezes a week earned by reading; a lost streak shows a fresh start, not a red zero | Loss aversion, softened (Lally: one miss doesn't break a habit) | S |
| G4 | **Cliffhanger nudge** | Sa | ✅ | R | One PWA push a day, spoiler-free tease of where you stopped | Resumption urge | S |
| G5 | **Library brain** | Sa / Su | ✅ must-have | L | Links to your other books and interests, as a small optional note | Elaboration, self-reference | M |
| G6 | **Library constellation** | Ag | ✅ | L | Every person and idea you've met across books is a star in your sky; stars from different books link up (the visual face of the library brain) | Identity, investment | M |
| G7 | **Reading stats** | Sa | ✅ | R | Minutes, pages, books, words learned | Competence | S |
| G8 | **Offline commute pack** | Sa | ✅ | R | Next session's text and audio downloaded | Ability | M |
| G9 | **Free classics shelf** | Sa | ✅ | R | Public-domain books ready to read | Low friction | S |
| G10 | **End of a book** | Sa | ✅ no special screen | L | No curtain call. Payoffs still happen on the last page: "why I started" plays back (2.1), open envelopes crack, letters across time are answered | Peak-end (light) | — |

---

## 8. Demo moments (to finalise in DEMO.md)
1. **"Previously in *Godaan*", you tell me first, in Tamil:** snap a half-read paper page → "tell me what you remember first" → the app fills only the gaps → full cast picks up mid-scene. (Vision, Saaras, Prism, 105B, Bulbul)
2. **Wait for the book:** "Does Hori get his cow?" → "The book answers this. Keep it as your question?" → a hmm pin drops → later it chimes on the answer page.
3. **Echo hook:** chapter-end bell, "Do you remember what happened at the well?" → voice answer → the echo mark plays it back at the payoff.
4. **Talk to a character:** ask about the future; the character dodges in voice ("You'll see soon enough"). Later, a reveal reaction: "You had me pegged in chapter 4!"
5. **Seal cracks:** a confident wrong prediction opens with a sound; next morning's Today opens on it in the reader's own voice.

---

## 9. Dropped ❌
- **Earlier rounds:** character diary, retell to a friend, chapter trailers, "has this happened to you?" in fiction, character leitmotifs, other-POV retell, step into the scene, "who said it?" quiz, age mirror, scenario recall quizzes, progressive-hiding poems, kids' story replay game, read with family / parent voice clone, merged companion.
- **2026-12-26 walkthrough:** scan and listen, book's home time, margin ghosts, Threshold v1 (replaced by silhouettes + "why this book?"), emotion tap, pick a side, say the name, book palace (memory palace still unsolved), whisper aside, energy check, why-this-appeared chip, evidence label, fold to the ideas (self-help), claim check, three-tongue recital, director's chair, meter and sound, dinner-table questions, cause jigsaw, welcome back in character, your words echoed, theory wobble, my edition / anthology share, reading pair, curtain-call card, share the Brain, curiosity fingerprint, character-voice nudge, week rings, fresh-start moments, curtain call, earned titles, comeback shelf.

## 10. Still open 💬
- Traits + building blocks and fold/filter: settle with Sid.
- Research behind self-help claims: source without invented citations.
- Memory palace: no form chosen yet.
- More fantasy depth.
- Scope: ~110 decided features. The PRD needs a build order: engine + five patterns first, then the demo path, then genres.

## 11. Risks
- Echo hooks hint that something matters (mild foreshadowing): strength setting, test on famous books.
- Bulbul emotion range for the full cast: check the docs.
- Guess duel and page-locked notes need shared positions: free classics only.
- Talk features (memory across sessions, hot seat) multiply 105B calls: watch the 60 req/min limit.
- Children: declared choices only (DPDP); read-along needs careful, kind speech matching.
- "Outside the book" content (era cards, author's world, research, mind in its time) must be clearly labelled and never presented as the book's text.
