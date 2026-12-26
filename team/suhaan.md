# Reading companion pipeline

## What we are building

Bring any book (photo, scan, PDF or e-book) and get a spoiler-free reading companion that fits its genre and its reader. Every feature helps you either read better or learn better.

It is for lapsed readers in India who buy books and don’t finish them. What sets it apart is reading and discussing a book in your own language.

| Part | What it holds |
| --- | --- |
| Book Brain (one per book) | Characters, places, events, terms, quotes and arguments, each tagged with where it first appears |
| Spoiler wall | Hides everything past the reader’s page |
| Reader profile | Languages, interests, age band, books read, current page |
| Library brain | Links across all the reader’s books |

## Pipeline for each book

The system works in four steps: **understand** the book, **detect** what each chapter contains, **decide** which features run, and **protect** against spoilers. The first chapter is ready in about a minute, and the Book Brain keeps building ahead of the reader.

![Diagram: Books are prepared once; answers are built per reader (book pipeline and question pipeline)](images/chart-878da6f24dd888de.png)

+ Once per book
+ Upload a file or scan pages
+ Split into passages, keep positions
+ Build the Book Brain (105B)
+ Detect traits, pick features (Prism) (highlighted)
+ Every time the reader asks
+ Question + current page + profile
+ Fetch only passages already read (highlighted)
+ Write an answer for this reader
+ Check for spoilers and age fit
+ Show or read aloud
+ Upload a file or scan pages → Split into passages, keep positions
+ Split into passages, keep positions → Build the Book Brain (105B)
+ Build the Book Brain (105B) → Detect traits, pick features (Prism)
+ Question + current page + profile → Fetch only passages already read
+ Fetch only passages already read → Write an answer for this reader
+ Write an answer for this reader → Check for spoilers and age fit
+ Check for spoilers and age fit → Show or read aloud
+ Detect traits, pick features (Prism) → Fetch only passages already read

| Job | Sarvam product |
| --- | --- |
| Read scans and photos (digital PDF, EPUB, TXT are parsed directly) | Sarvam Vision (Document AI) |
| Build the Book Brain, label dialogue speakers, answer, recap, quiz | Sarvam 105B |
| Live voice chat, talk to a character | 105B conversations |
| Detect genre and traits, check spoilers, grade spoken answers | Prism |
| Search passages, link books | Token Factory (`embeddinggemma-2`) |
| Read aloud, character voices | Bulbul |
| Voice questions | Saaras |
| Book journal, check-ins | Dictate |
| Translate | Mayura or Sarvam-Translate |

### Traits and building blocks

Genre is a blend: Prism scores every category, and checks each chapter for traits such as dialogue, defined concepts or arguments. The traits decide which features run, and the reader can switch any of them on or off. Features come from five shared blocks, so a new genre needs new settings rather than new code.

| Block | Fiction | Philosophy | Self-help |
| --- | --- | --- | --- |
| Reminder | “Who is Ravi again?” | What a term meant | The rule being applied |
| Claim check | Spoiler guard | Does the author say this? | Study, story or opinion? |
| Voice cast | Full cast | One author voice | One narrator |
| Fold / filter | Skip long descriptions | Show only arguments | “Just the ideas” |
| Recall | Character facts | Concept cards | Your rulebook |

## Reader profile

The book stays the same; the profile changes how we explain it, what we offer and what we hold back.

Onboarding is by voice, in the reader’s language.

| We store | Source | Used for |
| --- | --- | --- |
| Reading language and talk/listen language | Onboarding (they can differ) | Translation, read aloud, discussion |
| Daily goal: 10, 20 or 30 minutes | Onboarding | Session length, streak |
| Age band | Onboarding | Reading level, content limits |
| Interests | Picked by the reader | Examples and comparisons |
| Books finished, current page | Reading history | Links to past books, spoiler limit |
| Words looked up, quiz results (adults) | In-app actions | How much to explain |

|  | Under 13 | 13 to 17 | 18 and over |
| --- | --- | --- | --- |
| Explanations | Short, everyday words | Clear, with context | Full depth |
| Features | Picture meanings, fun questions | Quizzes, flashcards, talk to a character | Debate, deeper analysis |
| Mature content | Blocked | Handled carefully | Explained plainly |
| Profile built from | Parent and child choices | Parent-approved choices | Choices and reading behaviour |

One book, three readers, asking why a character lied:

- **Age 9, likes football:** “He was scared of letting his team down, so he hid the truth.”
- **Age 16, likes games:** explains the motive, and compares it to a choice in a game they picked.
- **Adult, read similar novels:** discusses the motive and links it to a theme from a finished book.

⚠️ India’s data protection law treats under-18s as children. It requires [verifiable parental consent and bars tracking or behavioural monitoring](https://www.orfonline.org/expert-speak/dpdp-rules-and-the-future-of-child-data-safety), with some exemptions. These duties [start in mid-May 2027](https://bestmediainfo.com/mediainfo/mediainfo-digital/dpdp-rules-targeted-ads-children-under-18-may-2027-brands-12916938). So we design under-18 profiles around declared choices. Whether reading history counts as monitoring still needs checking.

## Library brain

The library brain connects the passage being read to what this reader already knows or likes.

It uses three things:

- **Book Brains:** the tagged map of each book the reader has.
- **Embeddings:** to find passages with similar ideas across books.
- **Reader links:** interests picked and books finished.

How it makes a link:

1. Take the tags of the current passage.
2. Match them with the reader’s interests and the parts of other books they have read.
3. Keep only the strongest match, and only if it is age-appropriate.
4. Show it as a small optional note, not an interruption.

| Reader is at | Brain knows | Note shown |
| --- | --- | --- |
| A mentor giving advice | Finished a book with a mentor figure | “Remind you of the mentor in that book?” |
| A passage on probability | Likes cricket | Explains it using a toss or a run chase |
| A historical event | Read a memoir from that period | “That memoir was set around this time.” |

## No spoilers

The model is never given text from beyond the reader’s current position.

1. **Filter before search:** only passages and tags at or before the current page can be fetched.
2. **Other books:** link only to parts the reader has read. Unread books are never discussed beyond the title.
3. **Prompt rule:** answer from the given passages only. This matters for famous books the model may already know.
4. **Final check:** Prism judges whether the answer reveals something later. If it does, rewrite or decline.
5. **Future questions:** “Does she survive?” gets “Keep reading” plus a recap of what is known so far.

Steps 3 and 4 reduce leaks but cannot guarantee none, so we test them on well-known books.

## Features by genre

All categories are to be built deep. Every book gets read aloud synced with the text, translation, typed or spoken questions, “who is this?”, a “previously on” recap, daily voice recall, review cards, a book journal and library links.

| Category | Read better | Learn better |
| --- | --- | --- |
| Fiction | Full cast, mood music, talk to a character, glossary and map, clue board, predict the twist | Open threads, relationship web, AI book club |
| Classics | Old words explained, historical background | Word bank |
| Children’s stories | Expressive narration, picture-word meanings, fun questions | Shared tools only for now |
| Life and history | Timeline, people and places, “what was happening then”, cause and effect | Era cards, decision points, interview the person at that age |
| Self-help | Checklist, takeaways, reflection questions, further reading | Try-it experiments, my rulebook |
| Academic | Formula sheet, step-by-step, code explained, compare concepts | Quizzes, cards, practice tasks |
| Ideas (non-fiction) | Argument map, analogies, jargon, counterpoints | Debate the author, rulebook |
| Poetry and plays | Line meanings, recital, voice per role, read a role yourself | Shared tools only for now |

### Reading session

Every book follows one rhythm, and genre changes what fills it. **Before:** recap and warm-up. **During:** read or listen, ask, genre panels. **After:** short wrap-up. **Between:** nudges and reviews. All memory items land in one “Today” review queue.

## Build plan

We have four days, so we build the shared system first and the features on top of it.

1. Test one real chapter: 105B speaker labels and the cost of labelling paragraphs.
2. Book Brain, spoiler wall and session loop.
3. Trait detection and the five building blocks, one code module each.
4. Reader profiles, translation, voice and library brain.
5. Fill in each category. Set up the public GitHub repo on day one so commit days count.

**Demo (about 2 minutes, public-domain books):** a novel switches on drama mode and character reminders. A self-help book switches to “just the ideas” and shows why. Then ask one question as two different readers and try to get a spoiler.

### Still to decide

- [ ] Agree on traits and building blocks instead of separate genre features
- [ ] Agree on age profiles, which are new to the team plan
- [ ] Who owns what (Sid has asked for the voice cast)
- [ ] Demo books and languages, tech stack, product name
