# The living page: research (27 Dec 2026)

Supports PRD 6.4. Proposals are suggestions, not scope. Most findings below come from abstracts, search excerpts or standard knowledge of the work, not full-text reading. Links marked † were not re-opened today.

## Two conflicts to settle first
- PRD 6.4 has the soundscape **on by default**; `ui-psychology.md` says music and ambient motion stay off by default in the reader (seductive details), and the evidence below leans the same way during silent reading.
- PRD 6.4 has light drifting behind the page; `ui-psychology.md` rule 7 says no motion beside the text. Slow change (seconds, no edges) is a reasonable compromise but untested.

## Part 1: felt, not intrusive

| Finding | Source | Rule for our reader |
| --- | --- | --- |
| Calm technology moves between periphery and centre; it informs without demanding focus | Weiser & Brown 1996, [link](https://calmtech.com/papers/coming-age-calm-technology) | Every signal has two states: a peripheral mark, and content only after a tap |
| Ambient displays work when the mapping is learnable and glanceable (design heuristics, modest evidence) | Mankoff et al. 2003, [link](https://doi.org/10.1145/642611.642642)† | One meaning per channel: light = scene, rail = who, ember = noticed. Never reuse |
| Curiosity comes from a felt gap between what you know and want to know; it needs some prior knowledge | Loewenstein 1994, [link](https://doi.org/10.1037/0033-2909.116.1.75)† | A wisp names the gap concretely ("Wickham has not been seen for 9 chapters"), never "Discover something" |
| Transportation (attention, imagery, feeling) changes belief and liking | Green & Brock 2000, [link](https://doi.org/10.1037/0022-3514.79.5.701) | Never open a panel mid-paragraph; returning to the text is one gesture, same position |
| Mood-matched music raised reported immersion while reading (small study) | PLOS ONE 2023, [link](https://doaj.org/article/0994763276474b05a667bb5759b87b61) | Change sound only when the scene's mood changes; neutral bed when unsure |
| **Contested:** background sound has a small reliable cost to reading (g about -0.2), worse with lyrics | Vasilev et al. 2018, [link](https://www.pubmed.gov/29958067/) | No lyrics or speech in the bed; low level; lower for academic and ideas; visible mute |
| Self-referenced material is remembered better, though effects vary | Symons & Johnson 1997, [link](https://digitalcommons.lib.uconn.edu/chip_docs/9) | Presence cards lead with the reader's own words ("you asked why she refused") |
| Generating beats reading for memory (about 0.4 SD) | Bertsch et al. 2007, [link](https://pubmed.ncbi.nlm.nih.gov/17645161/) | Ask for one tap or word before revealing; "just tell me" always present |
| Readers bond with characters as with people; book-specific evidence is thin (**weak**) | Horton & Wohl 1956, [link](https://doi.org/10.1080/00332747.1956.11023049)† | Characters speak only when addressed; no "I missed you" guilt |
| Feedforward shows what an action will do before it is taken | Vermeulen et al. 2013, [link](https://documentserver.uhasselt.be/handle/1942/14759) | Hover or long-press a name, ember or initial previews "Talk to Elizabeth, as of this page" |
| Mixed initiative: weigh value against attention, make dismissal and direct invocation cheap, keep memory, learn | Horvitz 1999, [link](https://www.erichorvitz.com/chi99horvitz.pdf) | Two ignores of a wisp type silence it for the sitting; every wisp action is also reachable by hand |
| Holding notifications to task breakpoints lowers frustration | Iqbal & Bailey 2008, [link](https://experts.illinois.edu/en/publications/effects-of-intelligent-notification-management-on-users-and-their/) | Prompts at breath marks; embers may appear mid-page only if silent and still |
| Design works at visceral, behavioural and reflective levels | Norman 2004, *Emotional Design*, [link](https://jnd.org/books/emotional-design-why-we-love-or-hate-everyday-things/)† | Light and grain (visceral), instant taps (behavioural), end-of-sitting "what you called" (reflective) |
| **Contested:** colour affects mood, but evidence is narrow and context-bound; do not promise "blue calms" | Elliot 2015, [link](https://doi.org/10.3389/fpsyg.2015.00368) | Use colour as story convention (candle, dawn, rain); keep text contrast fixed |
| Games tell story through the environment itself | Jenkins 2004, [link](https://web.mit.edu/~21fms/People/henry3/games&narrative.html)† | Show the world through the room (light, sound, rail), not through badges or pop-ups |
| Anticipation micro-interactions (design practice, **weak** evidence) | Saffer 2013, *Microinteractions* (O'Reilly) | A pondering passage warms slightly a few lines before the question |

### Design rules, in priority order
1. **The text wins.** Nothing moves, covers or reflows it uninvited. Light changes take 4 s or more.
2. **Periphery first, centre on request.** One tap in, one tap or Esc out.
3. **One invitation at a time:** at most one ember per page and one question per breath mark; a pondering stop suppresses wisps on that page.
4. **Make "why now" visible:** each wisp can say "because you asked about him".
5. **Control in one place:** light, sound, wisps, names and rail each have a switch, plus one "quiet page" toggle for all.
6. **Ignoring is an answer:** fade, record, back off. Never re-ask.
7. **Sound follows the scene, not the reader's attention:** no stingers on wisps mid-text; duck under voice; stop when the tab is hidden.
8. **Use the reader's words** wherever the app speaks about their reading.
9. **Teach by preview, not tour:** first name, first ember and first initial each show one feedforward line, once.
10. **End the sitting on something they did** (a guess resolved, a view changed).

Test cheaply: read P&P chapters 1-3 with the layer on and off; ask what they noticed, what annoyed them, and two "why" questions.

## Part 2: missing pieces by genre

At most two each, and several genres need none. All obey the spoiler wall, 4.2a and the reader's switches. Effort: S under half a day, M about a day, L more (rough).

**Literary and romance.** Have: full cast, talk, relationship web and weather (RD1-2), reveal reactions, pondering stops.
- **First impressions.** At a character's first scenes you may tap one word for them; at a turn the card shows your old word beside now ("you said *proud*. Still?"). Reuses reader-signed cards, presence card, T5, P2 envelope. Basis: self-reference (Symons & Johnson); hypercorrection (Butterfield & Metcalfe 2001, [link](https://doi.org/10.1037/0278-7393.27.6.1491)†). It generalises M2 suspicion beyond mystery. 105B for turns. **S**

**Mystery.** Have: clue tracker, suspect board, replay, envelopes, fair-play check. **Nothing missing, leave it.**

**Fantasy and sci-fi.** Have: lore codex, map and journey line, world rules notebook, relationship web. Readers commonly forget earlier volumes, and recap sites spoil ([Book Riot](https://bookriot.com/book-recaps/), [Goodreads thread](https://www.goodreads.com/topic/show/1857567-how-do-you-get-back-into-a-series-after-a-break?tab=book)).
- **Series memory.** Book 2 inherits book 1's people, terms, your nicknames and rules, limited to what you read. Reuses Book Brain, spoiler wall, "Previously in", library brain. Basis: retrieval and spacing (Cepeda et al. 2006, [link](https://doi.org/10.1037/0033-2909.132.3.354)†). Embeddings and 105B for entity matching. Needs a series on the demo shelf to be visible. **M**

**Classics.** Have: inline old words, era context, converter, author's world, word bank.
- **Did you catch that?** An ember on a line where the meaning is not the words (a snub, irony, a proposal in code): guess what happened socially, then the narrator replays it with the sting. Reuses wisps, recall ladder, narrator, reader model (fewer as you catch them). Basis: generation effect; that irony is a leading cause of dropping classics is our hypothesis, not a finding. 105B, bulbul:v4-flash. **S**

**Children's.** Have: expressive narration, picture meanings, fun questions, "your turn, storyteller", read-along glow, sound taps.
- **Your voice in the cast.** The child records one character's line; full cast plays it at that spot, then and on re-reads. Reuses read-one-role (P1), full cast, read-along. Basis: production effect (MacLeod et al. 2010, [link](https://doi.org/10.1037/a0018785)†); dialogic reading has the child take the telling role ([meta-analysis, Leiden](https://scholarlypublications.universiteitleiden.nl/access/item:2899524/view)). saaras:v4 to check the line; recording stays on device (DPDP). **M**

**Biography, memoir, history.** Have: timelines, people map, era and mind cards, decision ledger, interview, letters, real map. **Nothing missing, leave it.**

**Self-help.** Have: checklist, research check, try-it, when-then, rulebook and "my edition". The known gap is acting on advice, which S3 already targets. **Nothing missing, leave it** (make S3 check-ins visible in Today).

**Academic and textbook.** Have: formula sheet, flashcards, quizzes, guess the next step, teach the kid, confusion pin, exam mode.
- **Shaky map.** In the Brain tab a concept glows steadily only once you have explained or used it after a delay; "read but not tested" flickers, and confident misses are marked. Reuses Brain tab, envelope confidence, Today queue, A3, A4. Basis: readers misjudge their own understanding and delayed self-testing improves it (Dunlosky & Rawson 2012, [link](https://doi.org/10.1016/j.learninstruc.2011.08.003)†). Shows growth, not a score. 105B grading, Prism closeness. **S-M**

**Ideas, philosophy, essays.** Have: argument map, debate, mind-shift meter, steelman, thinkers' table. Readers must separate the author's view from views the author reports in order to reject ([OpenStax](https://openstax.org/books/introduction-philosophy/pages/2-5-reading-philosophy)).
- **The other voice.** Passages voicing an opponent get a second voice and a side-lit margin; on the first few, "Who is speaking: the author or the one they will answer?" Reuses passage labels, voice cast, argument map, pondering stop. Basis: pretesting; signalling structure aids comprehension (Lorch 1989, [link](https://doi.org/10.1007/BF01320135)†). 105B labels, bulbul:v4-flash. Needs a label-accuracy check. **S-M**

**Poetry.** Have: line meanings, recital, many readings, your anthology. Novices often report feeling intimidated ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC9714636)).
- **Hear your reading.** Pick an interpretation (P2) or mark where you would pause, and the recital is redone your way, beside the first. Reuses P1, P2, P3. Basis: self-reference and generation. bulbul:v4-flash offers pace, pitch, loudness, temperature and speaker but **no emotion parameter** ([docs](https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert.md)), so differences may be subtle; try it before promising. **S**

**Plays.** Have: voice per role, read a role yourself, presence rail, who's in the scene.
- **Who knows.** Tap a secret or aside and the rail lights only those who know it; you stay lit, so dramatic irony is visible. Reuses presence rail, Book Brain, spoiler wall (also useful in epics and mysteries). Basis: tracking characters' mental states is central to fiction (Zunshine 2006, *Why We Read Fiction*). 105B adds "knows from position" to threads. **M**

**Indian epics and mythology.** Have (from general fiction): cast, talk, relationship web, who's in the scene. PRD has no epic-specific row.
- **Who is telling this.** A thin nested thread shows the frame (narrator inside narrator), with the narrator's voice shifting per layer. Reuses passage labels, fore-edge, voice cast. Basis: the frames are a documented structural feature ([ANU Press chapter](https://press-files.anu.edu.au/downloads/press/n11214/pdf/ch01.pdf)); reader difficulty is anecdotal. 105B. **S**
- **The way I heard it.** Before a famous episode, optionally say how you know it; afterwards, see where *this* telling differs, comparing only your words with this text. Reuses pondering stop, envelopes, voice input. Basis: self-reference; prediction error. saaras:v4, 105B, sarvam-translate. Never invent other tellings or rank them as correct; faith content needs a respectful tone. **M**

### If only three get built
First impressions (P&P demo), Shaky map (the non-fiction demo, if academic), The way I heard it (Indian-language story for judges). PRD 7 and the R5 row leave the pick to Saarthak.
