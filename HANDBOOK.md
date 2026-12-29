# Handbook

Append-only log. Newest entries at the bottom. Never edit old entries; correct them with a new one.

## 2026-12-26 03:51 IST | Saarthak | Product brainstorm, no PRD yet
- **Did:** Read the hackathon page (`Docs/Sarvam Year-End Hackathon.html`) and the Sarvam docs. Compiled the team's raw genre/feature list, matched features to Sarvam models, and decided the first questions with the user. Everything is in `team/saarthak.md` (ingest, then each genre, each feature split into "Read better" and "Learn better", products, points, dropped ideas).
- **Why:** Track "Read More Books". `PRD.md` must not be written until the idea settles.
- **Result:** Decided: Sarvam models only; digital PDF text layer read directly, image pages and photos go to Sarvam Vision; all categories deep; Book Brain + spoiler wall engine; listen and read equal; Web + PWA; read-more hooks (bite sessions, cliffhanger nudge, stats); memory ideas per genre. No code written.
- **Next:** Memory palace form, learn-better ideas for kids/poetry/plays, tech stack, name, demo books, team split, then draft `PRD.md`. Folder is not a git repo yet: create the public repo so commit days count.

## 2026-12-26 04:44 IST | Saarthak | App shape decided (rounds 1-3)
- **Did:** Turned the feature list into one product: session loop + palette as the spine, separate talk features, one Today memory queue, lenses in the reader panel and on a Book Brain page, instant reading while the Brain builds ahead, companion and digitise modes for paper books, genre blend, voice onboarding, rolling + parallel translation, voices by genre, hold-to-talk + magic word. Core user: lapsed readers, with "in your language" as the edge. All in `team/saarthak.md` under "App shape".
- **Why:** Saarthak's rule: features must be cohesive, useful and sellable, not thrown together.
- **Result:** Decisions logged, no code.
- **Next:** Round 4 (memory, habit, gaps), then architecture, demo, team split, then PRD draft.

## 2026-12-26 04:52 IST | Saarthak | Memory, extras, architecture, demo decided (rounds 4-6)
- **Did:** Decided: 60-90 s skippable wrap-up; Today as a daily audio episode; offline commute pack, free classics shelf, share a moment, accessibility mode; PWA push nudges; UI in 11 languages; try first, sign in to save; private uploads. Architecture: Next.js PWA (Vercel) + FastAPI (Railway/Render), Firebase Auth + Storage, MongoDB + Neo4j, worker + jobs collection. Demo: "paper book to Tamil talk" with four public-domain books. All in `team/saarthak.md`.
- **Why:** Building the product one part at a time before the PRD.
- **Result:** Decisions logged, no code. Team split left to a team call.
- **Next:** Book Brain schema, which model does what, slow/failed-call UX, name, business model, day plan, then PRD draft.

## 2026-12-26 04:53 IST | Saarthak | Brain schema, model routing, latency UX
- **Did:** Agreed the Book Brain contents (people and relations; places, events, time; threads and clues; ideas and terms, each with positions), stream + prefetch for slow calls, no business model (hackathon pitch), name later. Claude proposed a model-per-job table. All in `team/saarthak.md`.
- **Why:** Last product parts before the PRD.
- **Result:** Logged, no code.
- **Next:** Team split and day plan with Suhaan and Sid, public repo, then draft `PRD.md`.

## 2026-12-26 14:49 IST | Sid | System proposal: traits + building blocks
- **Did:** Added `team/sid.md`: a rough proposal to build features from one system (Understand → Detect traits per chapter → Decide which features run → Protect with the spoiler wall) and about five shared building blocks (reminder, claim check, voice cast, fold/filter, recall) reused across genres. Also: where each Sarvam model fits, fit with Saarthak's plan, and keeping the README easy for judges to verify.
- **Why:** Makes "all categories deep" buildable in four days; pre-PRD idea round.
- **Result:** Ideas only, no code. Marked as rough and still being explored.
- **Next:** Discuss with Saarthak and Suhaan (see "To discuss" in `team/sid.md`); test 105B speaker labelling on one real chapter.

## 2026-12-26 21:04 IST | Saarthak | Psychology research for the PRD
- **Did:** Pulled Sid's and Suhaan's ideas (local analysis notes only, to discuss with Saarthak). Researched ~40 topics (social-media hooks, self-determination theory, reactance, curiosity, spoilers, binge vs spaced, transportation, testing/pretesting/hypercorrection, IKEA effect, streaks, fresh start, peak-end, overjustification, AI over-reliance, dark patterns) and wrote `psychology.md`: findings with evidence strength, 12 design principles for the PRD, and new feature ideas (help dial, guess first, confidence tap, stop at a cliff, fog-of-war world, reading plan by voice).
- **Why:** Saarthak wants the PRD built on how people actually get hooked and remember, with the reader in control and never spoon-fed.
- **Result:** Done; sources linked. Several popular claims didn't hold up (Zeigarnik memory effect, choice overload, spoilers-improve-enjoyment, Duolingo numbers), marked as weak.
- **Next:** Discuss with Saarthak, merge the three teammates' ideas, then draft `PRD.md`.

## 2026-12-26 21:17 IST | Saarthak | features.md: every feature mapped to psychology
- **Did:** Launched a creative agent with the goal, `psychology.md` principles and all three team files; it returned 56 new ideas built on five patterns (recall ladder, sealed envelope, hmm pin, reader-signed Brain, breath marks), including answers to open gaps (book palace for the memory palace, ideas for children's books, poetry and plays) and Saarthak's end-of-chapter echo hook turned into a system. Compiled `features.md`: design spine (five feelings), patterns, engine, then ingest → general → each genre → in-the-moment → sharing → personalisation → app-wide, each feature with source, status, type, experience, psychology and effort, plus demo moments, dropped list and risks.
- **Why:** Saarthak wants every feature and its presentation to reinforce a psychological concept, so the app feels designed, not assembled.
- **Result:** About 100 features compiled; new ones marked "to discuss". Nothing built.
- **Next:** Walk through features.md section by section with Saarthak (starting with ingest), pick what stays, then draft `PRD.md`.

## 2026-12-26 22:34 IST | Saarthak | Feature walkthrough done, features.md compiled
- **Did:** Walked through every section of `features.md` with Saarthak (ingest → general → each genre → in the moment → sharing → personalisation → app-wide). Added Claude's new ideas where asked (deeper talk-to-a-character: spoilers refused in character, characters remember you, two-character hot seat, dynamic reveal reactions, farewell card; name your chapter; ambient soundscape; lore codex; journey line; read-along stars; confusion pin; exam mode; steelman me; and more). Saarthak added: export as PDF/EPUB in any language, "previously in <title>" with retrieval-first choice, "mind in its time" for biographies, research behind self-help claims, many readings of a poetry line. Final file has decisions, dropped list, open items and risks.
- **Why:** Every feature must reinforce a psychological concept and fit one designed experience, with the reader in control.
- **Result:** About 110 features decided; ~35 dropped; open: Sid's traits/blocks and fold/filter, research source for self-help, memory palace, more fantasy depth, build order.
- **Next:** Share with Suhaan and Sid, settle the open items, then draft `PRD.md` with a build order (engine + five patterns → demo path → genres).

## 2026-12-26 23:01 IST | Saarthak | First working slice: ingest, reader, listen in your language, Book Brain
- **Did:** Wrote `PRD.md` (full draft: definitions, psychology spine, Sid's traits and blocks with always-expandable fold/filter, all features with tiers, architecture, Claude-built roadmap, open questions). Set up the monorepo: `backend/` (FastAPI, uv, Python 3.11; `app/sarvam/` holds every Sarvam call and model IDs; disk cache; 429/503 retry, 402 surfaced) and `frontend/` (Next.js 16, TypeScript, Tailwind, pnpm). Built ingest (PDF text layer / EPUB / TXT → chapters, passages, sentence positions, pages), library and reader pages, listen-in-your-language (Sarvam Translate + Bulbul, 9 Indian languages + English, side-by-side translation), and the Book Brain (sarvam-105b JSON extraction of people, places, events, open questions per chapter) behind spoiler-wall layer 1.
- **Why:** Checkpoint 2 (due 26 Dec 23:59) needs a Sarvam product working; roadmap steps 0-3.
- **Result:** Works locally, checked with Pride and Prejudice: 62 chapters ingested; Tamil read-aloud plays; Brain at end of chapter 1 shows only chapter-1 people and questions. Fixed along the way: 105B JSON cut off (raised max_tokens, retry on malformed JSON), model sometimes returning strings (normalised), preface leaking later characters (front matter skipped), uvicorn reload watching .venv.
- **Next:** Sarvam Vision for scanned pages, ask anything with the spoiler wall, Mongo/Neo4j, deploy. Shadcn not added yet.

## 2026-12-26 23:14 IST | Saarthak | Agentic companion, hooks, Vision, companion mode; parallel agents launched
- **Did:** Backend: agentic ask (sarvam-105b tool calling with spoiler-safe tools, help dial, Prism spoiler check, future questions → pins), talk to a character (in-character refusals, memory, Bulbul reply), sealed envelopes, hmm pins, echo hooks, previously-in recap + tell-me-first check, Prism scene mood, Saaras STT, Sarvam Vision ingest for scans/photos, companion mode (photo → position). Fixed within-chapter spoilers (people at first mention, events at chapter end). Launched parallel agents: full UI rebuild (dark, Far-sight.space-inspired, summon-on-demand, generative mood music), full cast voices, genre/traits/blocks (Prism), translated EPUB/PDF export.
- **Why:** PRD P0 path; Saarthak asked for agentic 105B, a better UI and parallel work for Checkpoint 2.
- **Result:** All backend endpoints tested with curl on Pride and Prejudice: companion photo matched chapter II at 94%; ask pointed to the right passage; "does Elizabeth marry Darcy?" became a pin; Mrs. Bennet refused a spoiler in character. Agents still running.
- **Next:** Merge agent work, Today episode, deploy, record Checkpoint 2.

## 2026-12-26 23:33 IST | Saarthak | New dark UI, full cast, traits, export, Today merged
- **Did:** Merged parallel agent work: full UI rebuild (frontend/: dark night-reading theme, summon-on-demand Ask/Brain/Talk/Envelopes/Pins/Previously, chapter-end interlude, Web Audio mood music, Today card, snap page, export menu); full cast voices (backend/app/cast.py); genre blend + chapter traits + block decisions with Prism (traits.py); translated EPUB/PDF export jobs (export.py); Today episode + spaced recall (today.py). Fixed GET /books crashing on sidecar .cast/.state JSON files. PRD 6.3 look-and-feel updated (change log). DEMO.md written. Two Sarvam issues logged.
- **Why:** Saarthak asked for a better UI and parallel features for Checkpoint 2.
- **Result:** Works: tsc passes; agent verified reader end to end in browser (ask, brain, talk refusal with audio, envelope, pin, music, recap, cast audio); cast correct on 23/23 quotes; Tamil EPUB export opens. Not verified: browser mic STT, Today card in UI, real phone photo, envelope reveal/pin chime. Known: Tamil PDF text not copyable (MuPDF), far-sight.space unreachable so design is our own.
- **Next:** Record Checkpoint 2 clip, submit form, merge to main after review.

## 2026-12-26 23:44 IST | Saarthak | Checkpoint 2 answers and merge to main
- **Did:** Wrote checkpoint2.md (form answers + Drive link to the demo video); merged saarthak/ideas into main.
- **Why:** Checkpoint 2 due 26 Dec 23:59 IST; Saarthak asked to record answers and push to main.
- **Result:** Pushed. Video: full-cast Tamil listen in the reader.
- **Next:** Submit the form; continue PRD roadmap.

## 2026-12-27 04:15 IST | Saarthak | All PRD features built (backend + components), engine upgrades
- **Did:** Five agents built every remaining PRD feature in 7.1-7.12 (backend routes + React components in frontend/src/components/blocks/*): reading tools, fiction, biography/self-help, academic/ideas/poetry, you/sharing/PWA. Engine (me): semantic search with embeddinggemma-2 (hybrid, persistent per-book index), Brain builds in the background 2 chapters ahead with /brain/status, atomic store writes + per-key updates, paragraph translation moved into the Sarvam module, ingest handles plays/poems/ordinal headings + Gutenberg header/licence + author + cp1252, 25 new traits feature ids, spoiler eval script (0 leaks / 16 probes after making pin replies fixed wording), Prism score scaling fix. Fly.io deploy config. Six Sarvam feedback entries.
- **Why:** Saarthak: build all features properly; improve the engine.
- **Result:** Backend endpoints tested by each agent against real Sarvam; spoiler eval 0/16 leaks; semantic search finds the Darcy insult for "who insulted Elizabeth at the dance". Components typecheck but are NOT yet mounted or seen in a browser; the UI redesign agent is wiring them. Dev servers were killed by low memory; agents now start/stop servers only while testing.
- **Next:** UI agent mounts blocks; browser pass; deploy once Saarthak logs in to Fly and Vercel; answer open questions in team/saarthak.md.

## 2026-12-27 04:35 IST | Saarthak | New UI merged and checked; engine fixes
- **Did:** Merged the frontend redesign (Farsight texture; Sutra threads on fore-edge, library spines, Today sitting line, knots; Today = "your next sitting"; cinematic ingest; glass Brain panels; / command bar; day paper / night ink; BlockHost mounts 44 feature blocks; onboarding, i18n, PWA). Brain entity resolution (no duplicate people), Windows-safe atomic writes, recall questions about meaning (not trivia), thread positions so pulled threads open at the right page.
- **Why:** Saarthak's UI direction (6.3) and the 4.2a guardrails.
- **Result:** Checked in Chrome: Today asks 5/15/30 min and composes the sitting (recall → read → end on a high) with a meaning question; Library shows spines with loose threads; reader shows the fore-edge. tsc passes (only stale .next errors). Pride and Prejudice Brain: 18 distinct people, correct.
- **Next:** Saarthak's answers to "To discuss"; deploy; record demo.

## 2026-12-27 20:30 IST | Saarthak | Open questions settled + polish feedback
- **Did:** Asked Saarthak all ~39 open questions (AskUserQuestion). Recorded answers in `team/saarthak.md` (ticked, outcome inline), applied product changes to `PRD.md` (night ink always; wrap-up after 10+ min; farewell card optional/parked; S2 uses curated sources; magic word with settings toggle; read-along glow, no stars, timing choice in settings; hybrid spines) with a change-log row. Created `vote.md` for team-level questions (extras pre-build, memory palace, team split, DB owner, demo genre, day plan, name); Saarthak's picks are working defaults, not binding.
- **Why:** Questions were blocking polish; Saarthak asked for them one by one before new instructions.
- **Result:** Docs only, no code changed. Saarthak's feedback on the app so far: good up to now, but the reading UI is weak; the Brain info is useful but not appealing; the app solves reading/remembering without making the reader *want* the solution (needs floating suggestions, automatic pop-ups, pondering stops, emotional engagement in every kind of book; psychology must be felt, not just present); talk to a character is missing in Pride and Prejudice; every kind of book needs something good.
- **Next:** Wait for Saarthak's further instructions, then rework the reader around that feedback; Mongo + Neo4j migration (Claude owns); design learn-better features for children's stories, poetry and plays with Saarthak; propose a fiction memory palace; warm 4 classics ch. 1-3.

## 2026-12-27 23:30 IST | Saarthak | Living page (R1-R4), dynamic engine, databases
- **Did:** PRD 6.4 "living page" + strict roadmap R1-R8. Reader rebuilt: warm reading room lit like tryfarsight.space (neutral warm black, candle horizon rim behind the controls, lamp pool with slow flicker, solid leaf with a lit edge, chrome chapter titles, sparse motes, live Brain readouts in the corners); living names with presence cards (so far / talk / ask / pin); presence rail (who is in the scene, tap to talk); wisps; pondering stops; quiet-page switch; sound of the room on by default (scene mood music + texture layers, starts at first tap, ducks under voices). Talk: character portrait that breathes while speaking, typed replies, openers. Brain tab `/read/[id]/brain`: 3D relationship web (react-force-graph-3d + bloom), ink map of places and journeys, timeline, threads. Library brain threads between spines. Home lit by your last scene, people you left mid-moment, your last thought, instant from cache. Backend (Sonnet agents): `page_engine.py` annotations, `reader_model.py` + next-moment, features adapt to the profile, `define.py` spoiler fix (6 new eval probes, 0 leaks x2), expressive Bulbul narrators, minors untracked; `store_mongo.py` + `graph.py` (Mongo/Neo4j behind env vars, JSON fallback, 15 tests with mongomock/fake driver), migration script. Research: `research/living-page.md`.
- **Why:** Saarthak: features worked but weren't felt; reader mundane; Brain unseen; talk hidden; then "ambient light weird", then "not cozy".
- **Result:** Works in the browser on P&P (room, names, card, talk from card, rail, Brain tab graph, library threads). First light attempt (coloured blobs) rejected and replaced. Not yet seen live: a pondering stop opening and a wisp (engine returns them; UI untested in browser). Mongo/Neo4j never run against real servers (no accounts yet). Genre pieces backend (RD3, A6, I5, EP1-2) still being built by an agent.
- **Next:** Genre piece UI blocks; Atlas + Aura accounts from Saarthak, then migrate; click through ponder/wisp; deploy (R7).

## 2026-12-27 18:30 IST | Saarthak | Frontend rewritten from scratch on Vite + React
- **Did:** Deleted the Next.js frontend and rebuilt it as a Vite + React SPA (`frontend/src`): Farsight-style room (`ui/Room.tsx`: black, white horizon rim, maroon accent, JetBrains Mono readouts, chrome display type), motion fx (`ui/fx.tsx`: scramble text, counters, tick progress, reticle, sparkline). Reader (`reader/`): edge-grab 3D page turn, living names, margin pins, wax envelope seal/reveal, selection bar, `/` command line replacing the icon dock, desk drawer, dossier tiles for who's in the scene, ask panel, full-screen talk stage, pondering card. **Moments** (`reader/Moments.tsx`): features announce themselves once, with a caption, a crosshair on the text, a horizon pulse and a short musical gesture (`lib/sound.ts` `moment()`): first visit, new person, scene change, offered guess (envelope flies around the page and lands in the margin), pin answered, chapter complete. Book Brain (`brain/BrainPage.tsx`): story-ordered relationship web with a time scrubber and replay, dossiers with talk, ink map with journeys, open threads, timeline. Today, Library (cloth spines, upload, classics), You (readouts, 14-day bars).
- **Why:** User feedback: UI still "mundane", features not felt, Next.js didn't suit the motion they want; asked for a full rewrite (PRD 6.3 rewritten, stack row changed to Vite + React SPA).
- **Result:** works in Chrome on Pride and Prejudice: reader, moments, envelope flight, ask (cited answer), Brain all four tabs, home pages. `tsc -b` clean, `pnpm build` passes. Bug found and fixed: Chrome's `scrollIntoView` now returns a Promise, so arrow effects returning it crashed React on unmount. Untested: talk stage with voice, listen/cast audio, light mode, mobile.
- **Next:** not yet ported from the old UI: language picker + translation, camera page-snap (Vision), genre blocks (non-fiction, study, Shaky map, Other voice, Tellers, Heard-it). DEMO.md still describes `main` (old UI) and stays until this branch merges. Mongo password still needs resetting by the user.

## 2026-12-27 21:00 IST | Saarthak | Brain scroll story + 3D web, turntable library, talk stage, reader-driven UI
- **Did:** Brain rebuilt as one scrolling page (`brain/BrainPage.tsx`, `brain/Web3D.tsx`, `brain/Panels.tsx`): scroll-spy nav, parallax hero opening with the reader's favourite people and open question, orbiting relationship web with depth of field (drag to turn, replay in story order), scroll-revealed map/threads, timeline that slides sideways on vertical scroll. Library (`pages/Library.tsx`, `ui/Cover.tsx`): 3D turntable of generated covers, drop-to-upload. Talk stage redone (speaking portrait, bonds, hop between people, openers from the reader's own curiosities). Reader model (`/reader/profile`, new `readerApi`) now drives the UI: favourites marked, envelope offers thinned by prompt appetite, Today lists answered pins / sealed guesses / favourite person. Envelope flight calmed.
- **Why:** User feedback: envelope moved too much; talk box, Brain and library looked ordinary; wants scroll motion, a 3D graph and more dependence on the reader.
- **Result:** works in Chrome (P&P): Brain hero, 3D web, library turntable, Today, talk stage with personalised openers. `tsc -b` and `pnpm build` pass. Not checked: mobile, light mode.
- **Next:** voice agent (backend already has `/books/{id}/command` + `/command/voice` intents in `reading_voice.py`), then deploy beta.

## 2026-12-28 13:00 IST | Saarthak | Plan to the deploy (Saarthak's order) + main updated
- **Did:** Fast-forwarded `main` to `saarthak/ideas` (new Vite frontend, Brain, PRD 7.13/7.14). Recorded Saarthak's build order, which replaces the earlier R-order:
  1. **Port what's left into the new UI** (features the backend has that the new screens don't show)
  2. **R1** living page gaps (wisps, scene light decision)
  3. **R2** page engine gaps
  4. **R3** dynamic features (incl. RM1-RM5)
  5. **R6** MongoDB + Neo4j live
  6. **R6a** immersion pass (voice agent first, then fixes, score, For-you feed, living covers, characters remember, mirror moments, RA1/VC1/TR1)
  7. **Deploy beta today before 21:00 IST** (everything above must be in it)
  8. **R4** Brain + library brain, **R5** genre gaps (extended further), **R7b** social, **R8** submit
- **Rule for every pass:** before starting a pass, Claude lists its questions, advice and any extra feature ideas and asks Saarthak (AskUserQuestion); the pass starts only after the answers.
- **Why:** Saarthak's call (28 Dec).
- **Result:** main pushed (e743d18). PRD roadmap updated to this order.
- **Next:** questions for pass 1 (porting).

## 2026-12-27 14:50 IST | Saarthak | Pass 1 porting, R1 living page, Brain acts, R2 page engine
- **Note:** the three entries above dated 2026-12-28 (18:30, 21:00, 13:00) were written on 2026-12-27; the system clock was checked.
- **Did:**
  - Pass 1: 84 backend features ported into `frontend/src/features/{study,nonfiction,fiction,reading,you}` by five Sonnet agents, reviewed and wired: one registry (`features/registry.ts`) feeding the desk (genre + sub-genre + traits), the select-a-line "More" bar, command-line search and Brain sections; chapter-end moments inside the page; onboarding, settings, streak, reading tracker, add-book sheet, guess-first fork.
  - R1: scene light within maroon + white (`ui/Room.tsx`), wisp embers + ?? marks (`reader/Margin.tsx`), other-voice margin, folds, your pins/guesses on name cards.
  - Brain: full-screen acts with curtain transitions (`brain/BrainPage.tsx`), red-string thread board with grounded sources (`brain/Panels.tsx`, `/brain` `_thread_sources` in `backend/app/main.py`), family clusters + hover bond stories (`brain/Web3D.tsx`), map spread out.
  - R2: wisp kinds clue/echo/word, response memo + `POST /page/prefetch` (`backend/app/page_engine.py`, `routes_page.py`, `store.revision`); mood delivery for narrator clips (`backend/app/cast.py`); frontend prefetches the next page; jump-to-position now lands on the right page.
- **Fixed:** restored service worker served the old app's cache (cache renamed); `cast._traits` crashed when the model returned non-dict JSON.
- **Result:** works. tsc + build pass; checked in Chrome (desk tools, moments, wisp ember incl. echo, Brain acts, hover cards, thread board, map). Spoiler eval 0 leaks / 28 asks (P&P). Most ported tools not yet opened against the live backend.
- **Dead end:** uvicorn `--reload` on Windows stopped reloading; run without it and restart. A fresh backend process with `.env` MONGODB_URI fails "bad auth": start with `MONGODB_URI=` until the Atlas password is reset.
- **Next:** R3 dynamic features (RM1-RM5), then R6, R6a, beta deploy by 21:00.

## 2026-12-27 17:30 IST | Sid | Living Book UI pass on Saarthak's reader (branch sid/ui)
- **Did:** restyled the app around what readers ask for (Reddit, App Store reviews, reading-app roundups): Night/Paper/Sepia modes with a brass accent, Literata for the book, sentence-case labels, a quiet lamp-only room while reading. Added read-along: `backend/app/cast.py` clips now carry page-local `passages`; `reader/Leaf.tsx` lights the voiced passage in the speaker's colour with their name in the margin (`ui/who.ts` gives each person one colour). New chapter opening shows `traits.active[].why`, tappable, plus a "Hear this chapter with the full cast" button. One bottom dock replaces three floating readouts. Fixed: illustration/copyright plates shown as text, "CHAPTER I.]" titles, duplicate people on the opening card, onboarding returning after skip, high contrast on light modes. Full table: `docs/living-book-ui.md`.
- **Why:** PRD 6.3 (look and feel) and 5.3 (make the traits decision visible); Sid found the UI hard to love.
- **Result:** works. tsc and `pnpm build` pass; backend tests 15 passed. Checked in the browser on P&P: all three modes, read-along with the narrator and Mrs. Bennet highlighted in turn, chapter opening, dock, phone width (375 px). Not checked: every one of the 60+ desk tools in each mode.
- **Next:** Saarthak to review and decide on merging; if merged, update PRD 6.3. Open: voice gender guess, Meditations start chapter.

## 2026-12-27 18:10 IST | Sid | Correction: UI change notes moved to frontend/LIVING_BOOK_UI.md
- **Did:** the entry above points to `docs/living-book-ui.md`, but `.gitignore` ignores `Docs/` (which also matches `docs/` on macOS), so that file was never pushed. Moved it to `frontend/LIVING_BOOK_UI.md` and added checkout/run steps for `sid/ui`.
- **Why:** so teammates and their Claude sessions can actually read the change notes.
- **Result:** works; file is tracked and pushed on `sid/ui`.
- **Next:** nothing.
## 2026-12-27 15:50 IST | Saarthak | R3, R6, R6a part 1 (voice agent, immersion fixes, score)
- **Did:**
  - R3: RM1-RM5 + animated "adapted" chips (`ui/Adapted.tsx`) + "How it reads you" (`pages/ReadsYou.tsx`).
  - R6: data migrated to MongoDB (32 docs, 0 failed); server on Mongo + Neo4j; memory cache in `store_mongo.py`.
  - V1 voice agent: `backend/app/agent.py`, `routes_agent.py`; `ui/VoiceAgent.tsx` (hold Space / orb / magic word), steps handled by reader, Brain, shell; "Ask Saathi" in the command line.
  - IM1-IM5 in `reader/Moments.tsx`, `Conversations.tsx`, `ReaderPage.tsx`, `Leaf.tsx`, `lib/sound.ts` (onEnd).
  - SC1 `backend/app/score.py` + `lib/score.ts`; SC2 genre narrators (`sarvam/models.py`, `cast.py`).
  - Ask no longer waits for Brain builds; tolerant JSON (`client.extract_json`); fixed false "answers later" (spoiler check saw cut sources).
- **Result:** works, checked in Chrome: agent opens tools, chains pin + page turn, answers "who is Darcy" in voice; listening highlight; margin moments/talk/answers; score endpoint 200 (audio not heard by me, no console errors). tsc + build pass.
- **Dead end:** Mongo "bad auth" was a stale password in `.env`; fixed after reset. Chrome tool key presses don't reach the page; JS-dispatched keys do.
- **Not tested:** real mic audio into `/agent/voice`, magic word in a real room, Hindi speech, auto page turn at the end of a page's audio.
- **Next:** beta deploy (Fly + Vercel), then FY1, LC1, CR1, MM1, V2, AN1.

## 2026-12-27 17:30 IST | Saarthak | Feed, covers, memory, call, Sarvam extras, library brain, accessibility
- **Did:**
  - FY1 `pages/Feed.tsx` on Today (server `feed.py`, `GET /feed`): character posts (like/reply/call), answered pins, sealed/opened guesses, quotes, recall, episode.
  - LC1 `ui/Cover.tsx` living covers (reader saves `cover:<id>`). G5 `pages/LibraryBrain.tsx`.
  - CR1 `talk_memory.py`, `routes_talk.py`; `reader/Call.tsx` `Remembers` (memories + "let them quiz you"). V2 `POST /books/{id}/call`, `CallScreen` (hold Space/button, barge-in).
  - RA1/TR1/VC1 (agent): `read_myself.py`, `register.py`, `your_voice.py`, `routes_voiceroom.py`; desk tools in `features/reading/`. Narration calls send `X-User` so a chosen cloned voice narrates.
  - PE7: `A11yRoot` in `main.tsx` (reader is outside Shell); less motion via MotionConfig; voice navigation turns on the magic word; listen-first; screen-reader page announcements; captions only when listening language differs from the book.
- **Result:** checked in Chrome: feed, covers, library brain, talk with quiz-back (question spoken; judge correctly used ch 6's "four dances"), call screen opens. Not tested: real mic (call, read aloud yourself, voice clone), register dial UI, cloned narration in the reader (agent saw 130 s for one page).
- **Dead end:** a11y settings never applied in the reader because it isn't under Shell; fixed with a root wrapper.
- **Next:** mic tests by a human, docs/DEMO, then deploy.

## 2026-12-27 17:00 IST | Saarthak | Sid's pitfalls (sid/ui LIVING_BOOK_UI.md) fixed on saarthak/ideas
- **Did:**
  - A1 fast start: `POST /books/{id}/cast-audio/stream` (ndjson), `lib/api.ts streamCast`, `VoiceQueue.begin/append/close`. First sound 1.5 s on an unvoiced page (was ~20 s).
  - A3 sentence clips (dialogue per sentence, narration up to 2) + sentence glow in `Leaf.tsx` (`readingSentences`).
  - A2 gender checked against titles/pronouns (Jane was male, now female); `GET/POST /books/{id}/voices`, `/voices/sample`; `reader/VoiceSwap.tsx` on the person card and in Settings.
  - A4 pause/resume in place (`VoiceQueue.pause/resume`), A6 "Full cast unavailable" note.
  - B1 illustration plates hidden; B2 chapter titles cleaned at ingest + `scripts/fix_chapter_titles.py` (90 titles fixed in Mongo); B3 onboarding device flag; B4 ingest skips contents pages (stored Meditations unchanged, re-upload to get it); B5 opening card dedupe; B6 lazy routes + lazy tools (main JS 1.06 MB -> 660 KB); L2 light-mode contrast (index.css).
- **Result:** checked in Chrome: stream 1.5 s, sentence glow, pause/resume, voice swap list + samples, lazy tool opens, light reader readable.
- **Known:** Brain has "Elizabeth" and "Elizabeth Bennet" as two people (two voices). A3 short translated bits ("he replied,") may read oddly in Hindi. Person card can run off the bottom on low names (page scroll fixes it). Command line Enter sent "tone dial" to Ask instead of opening the tool.
- **Next:** Sid's look on sid/ui (updated with main) for comparison.

## 2026-12-27 18:17 IST | Saarthak | Privacy fix: reader data is per user
- **Did:** notes, pins, guesses, talk memory, journal, reader model and other reader-made keys were stored per book, so every user saw them. New `app/user_state.py` splits each sidecar into a shared part and a per-user part (`<kind>~<user id>`); `app/store.py` applies it. The frontend now sends X-User on every API call (`lib/api.ts`). New `scripts/wipe_reader_data.py` (not run).
- **Why:** privacy (several guests / Firebase users on one server).
- **Result:** works: two guest ids on a test server could not see each other's pins, envelopes, talk memory, ask history, journal, why, notes or feed pins. `pytest tests/test_databases.py` passes, tsc passes. Old per-book reader data is now hidden (kept on disk/Mongo until the wipe script backs it up).
- **Next:** restart :8000 to apply; run the wipe script. Signed-in (Firebase) users: journal/why audio links only carry the guest id.

## 2026-12-27 19:00 IST | Saarthak | Social build, privacy fix, fresh shelf, first-time guidance
- **Did:**
  - Social (4 agents, contract `backend/SOCIAL_API.md`): `backend/app/social/*` (handles, friends, DMs/clubs over /ws, voice notes + translation, lines, favourites, moderation), `backend/app/forum/*` (communities, posts, votes, comments, chapter threads, paragraph comments, AI chapter check), feed additions + reels; frontend `src/social/*`, `src/foryou/*`, You page reworked, analytics in Settings → Your data.
  - Spoiler rule: items carry work + furthest chapter; `app/social/spoilers.py`; opt-out per book / global / per item.
  - Moderation now refuses only named harms (book theories were refused). Account erase removes forum content.
  - Privacy: reader-owned state per user (`app/user_state.py`); every API call sends X-User.
  - Wipe run (`scripts/wipe_reader_data.py`), backup `backend/data/backup-20261227-181837` (private, gitignored).
  - Shelf: Alice added (children); genre classifier cross-checks Gutenberg catalogue subjects (`traits.catalogue_subjects`). All 7 categories covered.
  - First-time guidance `src/tour/Tour.tsx`: home tour, 6-step reader spotlight, genre intro on first book of each kind (lists that genre's tools, "Show me the desk"), What's new card, Settings → "Show me around again". Page moments wait while the tour runs.
- **Result:** checked in Chrome as a fresh reader: onboarding → home tour → reader tour on Alice → children's intro → desk spotlight. Social APIs tested by agents on test ports; not yet clicked through end to end in the browser.
- **Known:** "Scan Page" test upload still on the shelf (classified as fiction). Voice swaps are per book, shared by all readers. AI chapter check sometimes over-seals.
- **Next:** click-test social with two guests; Firebase when ready; deploy.

## 2026-12-27 22:30 IST | Saarthak | Live test fixes, tools offer themselves, Their world, catalogue, reels
- **Did:**
  - Watched Saarthak's live session (backend log + console). Fixed: reader events rejected wholesale (422, wrong event names), Franklin's tools crashed as "Chapter not found" (traits `why` index), guess offer had nowhere to write (now "Write my guess"), Macbeth all narrator (play speech prefixes "DUNCAN." now set the speaker; Macbeth's cached attribution cleared).
  - Category shown on shelf and reader header (`ui/Category.tsx`, `genre` in book summary).
  - PRD 7.15 (Saarthak picked per category which tools offer themselves). Agents built: TO1 offers (`app/offers.py`, `reader/ToolOffer.tsx`; adaptive spacing from opens/ignores, mute per book), TW1 Their world (`app/their_world.py`, `features/nonfiction/TheirWorld.tsx`), FY3 catalogue (2192 Gutenberg books, metadata only, `app/catalogue.py`, `scripts/download_catalogue.py`, Books for you + search + readers like you on For you), FY2b reels (`app/feed_reels.py`, `foryou/ReelCards.tsx`; community discussions, polls, sealed teasers mixed in).
  - Demo forum posts seeded (`scripts/seed_forum_demo.py`, `@demo_*`, labelled "Demo:"; remove with `--remove`).
  - Reels: narration lines credited "From <book>" (was showing the title as if a character said it); play lines now count as speech.
- **Result:** checked in Chrome: hot-seat offer appeared on P&P page 3 and opened with both Bennets seated; Their world on Franklin ch1 (1771, background marked, exact quote); Books for you with reasons; reels (line, theory poll, character post). pytest 53 pass, tsc + build pass.
- **Known:** "unusual word" trigger picks ordinary words; Their world background is model knowledge (labelled, unverified; Franklin "living in Twyford" is loose); muting an offer has no undo; most shelf books have no author stored (adding one changes the work id and orphans community posts; needs a migration); Arithmetic gets few offers.
- **Next:** merge to main after Saarthak's review, then script reels/offers/catalogue in DEMO.md.

## 2026-12-28 00:30 IST | Saarthak | Today, For you, reels, Library covers, book page
- **Did:** Today rebuilt as a motion hero (letters fall in, the book floats in 3D with a progress ring, magnetic "Step back in", time chips with pages beside it); evening section removed. For you: story rings (characters and books open reels on them) and post cards in one column. Reels: fresh shuffled order each open with unseen first, tap to pause, double-tap heart (keeps it), story progress bar, moving light. Your next book moved to Library with a featured pick and rows by reason; shelves show designed 3D covers with cursor light (`ui/LitCover.tsx`); photos only on the new book page. FY4 book page + reviews (agent): `/book/:gid`, `/book/shelf/:id`, `app/reviews.py`; sarvam-105b refuses spoiler reviews (fails closed).
- **Result:** checked in Chrome: hero, pages chips, story rings → reels opened on Mr. Bingley, double-tap liked, Library covers and rows, book page for Sense and Sensibility. Spoiler check live-tested by the agent (P&P ending / Lady Macbeth / Wickham refused; opinions posted). 67 backend tests, tsc, build pass.
- **Known:** book page first load ~6 s; spoiler check 3–7 s per review; non-Latin titles share `untitled__` work ids in forums/chats (reviews avoid it); story rings for books show a cropped cover.
- **Next:** deploy.

## 2026-12-27 22:15 IST | Saarthak | Firebase sign-in, guest keys, beta deployed
- **Did:** Google sign-in in the header (`social/AccountButton.tsx`); guest reading moves into the account on sign-in (`POST /you/adopt-guest`, agent); Firebase verification fixed to work without Google credentials; security: guests now need a private per-browser key (X-Guest-Key / ?key=) since guest ids are public in cards. Merged to main (28761a7). Deployed: site on Cloudflare Pages https://the-reading-room-336.pages.dev, backend on Azure App Service https://the-reading-room-api.azurewebsites.net (Malaysia West). Steps in README "Deploy (beta)".
- **Result:** live API checked (books from Atlas, CORS, catalogue, Firebase on); live site opens a book with the tour. 80 backend tests pass. Google sign-in on the live site not yet tried with a real account.
- **Known / dead ends:** Azure needed MFA login; Central India/UAE/Singapore refused (region policy or no quota); a 251 MB zip (with the Sarvam cache) stalled at "Fetching changes", the 12 MB code zip deployed in ~2 min. Wrangler 4 auto-setup rewrote vite.config.ts when run inside frontend/ (reverted) and defaulted to Workers; used Pages with --force. The live server starts with an empty Sarvam cache, so first audio per page costs credits and is slower.
- **Next:** Saarthak to sign in on the live site; post the daily update.

## 2026-12-27 22:30 IST | Saarthak | Live check, Ask fix, new Sarvam key
- **Did:** Walked the live site in Chrome (onboarding, Today, For you, reader, listening, Community, Book page, reels, sign-in window): all fine except Ask, where a why-question was held invisibly behind "guess first / just tell me". Now the question shows with a hint and Enter again just answers (`reader/Conversations.tsx`). Saarthak rotated the Sarvam key in `backend/.env`; copied to Azure app settings without printing; site redeployed.
- **Result:** live Ask on Pride and Prejudice: question shown, Enter, pin card answer stays in the panel; served by Azure with the new key. Local key checked with an uncached call.
- **Next:** Saarthak to finish Google sign-in on the live site; revoke the old key in the Sarvam dashboard.
## 2026-12-28 00:00 IST | Sid | UX plan: five-reader review + fixes + new features
- **Did:** added `UX_PLAN.md` on `sid/ui`: the 5-pillar framework, root causes of the rough experience, a phone walk of the live site (`550ccc8`) as five readers (first-timer, Hindi speaker, returning, non-fiction, social), 44 fixes in P0/P1/P2 order (cross-referenced to Saarthak's `improvements.md`), 6 new features (#45–50), the 4-tab / 1-bar / 2-gesture interface and the daily loop. Research sources listed in the file. Updated `team/sid.md`.
- **Why:** judges score "does it work" and "polish"; on a phone the reader can't listen or turn the page, and the five-layer intro and empty Community hurt first impressions.
- **Result:** document only; no code changed. Findings checked in the browser at 375 px on the live site.
- **Next:** team agrees on the framework and P0; then build items 1–17 on `sid/ui`.

## 2026-12-28 00:45 IST | Saarthak | Stranger test, second test pass, first-run redesign decided
- **Did:** Filled the Checkpoint 3 "Stranger Test" form from a friend's test (tutorial too long; questions without context). Finished testing what was untested (34 new findings, `improvements.md` 76-109; section 0 = the friend's feedback). Merged `sid/ui` (Living Book look, streamed cast, `UX_PLAN.md`); conflicts in Feed/Today/You were resolved by keeping our newer pages and re-applying Sid's sentence-case labels and theme variables, and ReaderPage by keeping `cleanTitle` plus the category chip. Interviewed Saarthak through ~20 rounds of questions on every finding and every one of Sid's items; answers are recorded word for word in `FIRST_RUN_PLAN.md`. PRD 6.0 added, 6.1 changed to 4 tabs, accounts changed to sign-in first, roadmap and change log updated.
- **Why:** Stranger test: we failed "make it obvious" and "make it easy". The adopt-guest security hole. Features hidden or empty.
- **Result:** Plan agreed; the merge builds (`tsc -b`, `pnpm build`) and the backend imports. Nothing from the plan is built yet.
- **Next:** Six parallel agents build the plan; then merge, deploy to main everywhere, and rerun the stranger test. Sid asked to pause P0 on `sid/ui`. Saarthak enables Firebase email/password.

## 2026-12-27 21:13 IST | Saarthak | First-run redesign built and merged; paused before last gap round and review
- **Did:** Dynamic workflow built the FIRST_RUN_PLAN.md packages, verified, merged into `saarthak/ideas`, and closed two rounds of gaps. Paused during the round 3 gap check.
- **Why:** PRD 6.0.
- **Result:** Partly works. `tsc -b`, `pnpm build` and 113 backend tests pass on the merge. Not tried in a browser; no security review; not on `main`; live site unchanged.
- **Next:** Gap round 3, security review, live sign-in test, back up and wipe guest data, run the author migration, merge to `main`, deploy with `DEMO_EMAILS`, rerun the stranger test.

## 2026-12-28 08:08 IST | Saarthak | Review pass on the first-run build
- **Did:** Sonnet agents reviewed and fixed frontend (phone bar and envelope overflow, library search keys; b1f29d4) and backend security (verified email needed for public /you posts; reader-data wipe script is dry-run unless --apply; e6cc3e6). Haiku agents scanned for plan gaps.
- **Why:** Pre-merge review.
- **Result:** `tsc -b` and 114 backend tests pass. Code review only: nothing tried signed in.
- **Next:** Saarthak tries http://localhost:3000. Open, low: any signed-in user can write shared i18n strings; push endpoint accepts any URL (SSRF); books by id readable and editable by any signed-in user; digitise job and export have no owner check; goal ask on Today never seen; chapter-end envelope can drop the reading-time ask; arrow keys turn pages behind the Brain popup.

## 2026-12-28 08:27 IST | Saarthak | Cover crash, security hardening, no chores, custom finder
- **Did:** Fixed Cover crash (signed hash shift), added error boundaries (9668791). Removed daily-goal and reading-time questions and the Today goal headline; popups block page turns. Security: push host allowlist, private uploads with owners, job owners, UI-string cache takes only shipped strings (311f2dc). "Then and your city" now finds any custom. After changing UI copy run `uv run python -m app.i18n_shipped`.
- **Why:** Saarthak's testing; review findings.
- **Result:** `tsc -b`, `pnpm build`, 137 backend tests pass. Not tried in a signed-in browser or against real Sarvam for the city finder.
- **Next:** Books uploaded before today have no owner, so stay readable by all. Editing meta/genre of catalogue and old books now returns 403. Saarthak tests, then wipe guests, migrate authors, merge and deploy.

## 2026-12-28 11:00 IST | Saarthak | Sid's UI changes ported (Round 23)
- **Did:** maroon palette and EB Garamond restored (`index.css`, manifest, icons); 3D book on Today (`ui/Book3D`); cover engine (`ui/coverEngine.tsx`, two drawn covers kept); phone bottom tabs with ribbon; page count, progress line and speaker colour on the reader bar; calm start; "Hear it" from the first real sentence; drop cap on name-first pages; title and initial dots removed before Bulbul and no sentence split at them (`sarvam/client.py`, tests).
- **Why:** Saarthak's choices on `sid/ui` (FIRST_RUN_PLAN Round 23).
- **Result:** `tsc -b`, `pnpm build`, 141 backend tests pass; covers checked in a headless screenshot. The rest not tried signed in, and the speech change not heard with real Sarvam.
- **Next:** Saarthak looks at :3000 on desktop and phone width.

## 2026-12-28 09:35 IST | Saarthak | Deployed first-run redesign to live; two testers run
- **Did:** Fast-forwarded main to 9eac41e. Azure: set DEMO_EMAILS, zip-deployed backend (app/, data/i18n, data/books, root files). Cloudflare Pages deployed.
- **Why:** Saarthak asked to deploy now.
- **Result:** Works: health 200, unsigned /books 401, CORS ok, site shows the handle screen. Live was down about 20 minutes: the settings change restarted the server mid-build, so packages never installed (`No module named uvicorn`). Next time set app settings first, wait for health 200, then deploy. A 504 from `az webapp deploy` does not mean the build failed; check `az webapp log deployment list`.
- **Next:** Guest-data wipe and author migration not run. Breaker (46 claims) and fussy-reader (71 claims) reports not yet verified or fixed.

## 2026-12-28 09:54 IST | Saarthak | Tester claims fixed (breaker and fussy reader)
- **Did:** Commits 29051d1, 8712d86, 8e7a77e, e5c0ad0 and this one: grounded Brain names and quotes, friendly errors, Tamil/Hindi screen strings, reader bar and popups, Today, Community, chats, Settings, You, invite link checked before Accept (`GET /social/invite/{code}`), gift-a-line book and friend pickers, "freezes" now "skip days".
- **Why:** Breaker and fussy-reader reports. Behaviour changes: the header "pages to chapter's end" is gone; the extra "Next chapter" button is gone; on phones the mic is in the bottom bar and Hands busy is under Tools; the You page gear is removed.
- **Result:** `tsc -b`, `pnpm build`, 144 backend tests pass. This last batch is not tried in a browser.
- **Next:** Check in the browser at desktop and phone width. Fussy 63 (You shows 0 open questions while the book shows 4) not fixed: cause not found in code. Not on `main`, not deployed.

## 2026-12-28 IST | Saarthak | Round 24: plainer names, quieter people panel, icon tabs
- **Did:** Renamed on screen: Cream page, Hands-free, Today's reading, Make a prediction, Story map (code and routes unchanged; voice planner and command line still know the old words). Removed P-01 / CH n+ / sparkline from the people tiles (and P-01 in the talk picker). Lucide icons on phone tabs, ribbon kept. PRD 6.0, DEMO, FIRST_RUN_PLAN Round 24.
- **Why:** Saarthak's decisions on the fussy-reader report.
- **Result:** See the commit; type check, build and backend tests run. Not tried in a browser.
- **Next:** Check in the browser at desktop and phone width. Not on `main`, not deployed.

## 2026-12-28 10:05 IST | Saarthak | Redeployed with tester fixes, no downtime
- **Did:** main fast-forwarded to 38ff6a7; Azure zip deploy (--async, no settings change); Cloudflare Pages deploy.
- **Why:** Tester claims fixed plus Round 24 decisions.
- **Result:** Works: build status 4, health 200, new /social/invite/{code} route present, live site loads with no console errors (signed-in screens not clicked through on live).
- **Next:** You page "0 open questions" vs book (fussy 63) not reproduced. Guest-data wipe and author migration not run.

## 2026-12-28 17:30 IST | Sid | sid/ui rebuilt on main: 3D Today for everyone, cross-device resume, survey fixes
- **Did:** Tagged main as `backup/main-before-sid-ui-2026-12-29` and old sid/ui as `backup/sid-ui-before-rebase-on-main`. `sid/ui` is now main (Saarthak's look: palette, EB Garamond, dark default, kept per his Round 23) plus: Today shows the 3D book to a new reader (Pride and Prejudice to turn over and open) instead of the flat shelf; `/you/stats` rows carry `position`, so Today and the reader resume from the account on a device with no saved spot; sign-out forgets the reader's local trail (spots, lastRoom, who, agent history, languages) but keeps device prefs; the account's reading/talk language is restored on a new device; a saved spot for a book that can't be opened is dropped instead of a forever skeleton; first-run "Pick your first book" heading no longer shows twice; export failures show a plain message (raw error logged).
- **Why:** Sid wants our landing on top of Saarthak's build; a read-only survey of the app for holes before judging.
- **Result:** tsc, build and 144 backend tests pass. Not yet tried signed in in a browser (local sign-in now needs `frontend/.env.local` with the public Firebase web config and `FIREBASE_PROJECT_ID` in `backend/.env`, both gitignored). Not on main, not deployed: Saarthak asked to keep it on the branch.
- **Next:** Saarthak to review. Still open from the survey, in his backend: blocking Sarvam calls inside `async def` routes freeze the single worker (`main.py`, `routes_reading.py`, `routes_you.py`, `routes_fiction.py`); no per-user Sarvam spend quota on read-aloud, export, brain wake, uploads, STT; ownerless old uploads readable by any signed-in user (`access.py:24`).

## 2026-12-28 19:30 IST | Sid | Hackathon cut: one clear tool set per book, HACKATHON.md
- **Did:** Read the brief (sarvam.ai/year-end-hackathon: judges 90%, leaderboard 10%; points for README, live link, demo video, Indian languages, Sarvam products) and Discord (checkpoints 1–4; about 11 other Read More Books teams such as Reading Circle, Kitaab Society, PeepPage, Bhashya, Borrowed Margins, each with one sharp hook, several with no sign-up). Walked our app signed in at 1280 px: Today 3D book → reader, tap a name, Ask (answer with sources, ~25 s), Listen (narration with the passage highlighted), Tools, Library, You. Cut 25 tools off every screen with one `HIDDEN` set in `features/registry.ts` (code kept; `bb:all-tools` shows them); margin offers for a hidden tool are dropped (`moments/MomentsLayer.tsx`); the Tools sheet opens on the 3 for this chapter with the rest behind "More for this book" (`reader/Tools.tsx`). Wrote `HACKATHON.md`: the idea, how it ties together, every kept feature by pillar with its Sarvam product, what was cut and why, a 2-minute judge path.
- **Why:** Sid: too many features going helter-skelter; make it a coherent, judge-ready submission.
- **Result:** tsc, build, 144 backend tests pass; Tools sheet checked in the browser (3 + "More for this book · 6" for Pride and Prejudice). Listen and Ask work locally. Not checked: phone width after the cut, other genres' Tools sheets, Saathi, Community.
- **Next:** Saarthak reviews the cut (`HACKATHON.md` "What we left out"). Bigger calls for him: sign-in before a judge can try anything (competitors let you in with no sign-up); Ask takes ~25 s.

## 2026-12-28 18:17 IST | Sid | Judge-readiness: security holes closed, no-account demo, spoiler wall tested, credit caps, e2e
- **Did:** (all on `sid/ui`, not main)
  - Security. Ownerless uploads and scans are private by default, and only known classics stay open (`access.py`; `scripts/check_book_access.py` lists them). Voice circles need membership (`you_social._need_member`).
  - Event loop. Blocking Sarvam and ingest calls in async routes now run in the threadpool (`main.py`, `routes_reading.py`, `routes_fiction.py`, `routes_you.py`).
  - Credit protection. Spend is capped per reader, per demo session and per server per day (`sarvam/budget.py`; 429 when over). Identical calls already in flight are de-duplicated.
  - No-account demo. `POST /auth/demo` returns a 6-hour read-only token for Pride and Prejudice. It is rate-limited per address and in total, an allowlist decides what it can reach, it gets no social, uploads or websocket, and For you shows classics only. In the UI: a "Try it without an account" button and a "No account / Sign in" pill.
  - Ask. The boundary and the 3 pages being read show first (`GET /books/{id}/ask/sources`). Answers are cached per question, position and context, and fallback answers are never cached. A question in an Indian script is answered and spoken in that language.
  - The prompt now pins events the pages never show.
  - Four `_agent`-returns-None crashes fixed (`reading_follow`, `nonfiction_bio`, `study_ideas`).
- **Tests:**
  - `tests/test_spoiler_wall.py`: 89 routes at 2 positions; no secret from chapter 3 reaches any prompt or reply. A mutation check confirmed it catches leaks.
  - `scripts/spoiler_redteam_live.py`: 48 real probes, 0 detected leaks, 45 pins. One soft leak found by reading, then fixed.
  - `tests/test_demo.py`.
  - `frontend/e2e/judge.spec.ts` (Playwright, system Chrome, desktop and phone).
  - `scripts/warm_demo.py` warms the narration and answers for Chapter I pages 1–3.
- **Docs:** README "For judges" section and a full model-by-feature map (checked against the code); HACKATHON.md (no-account path, Hindi step, how we know it holds); `.env.example` gained the demo and budget variables.
- **Why:** ChatGPT's final checklist (Sid): judges must be able to try it without signing up; no spoilers; no stalls or credit blow-ups on the day.
- **Result:**
  - 170 backend tests and 6/6 e2e pass. A warm journey takes 5 to 8 s; the Hindi question gets a Hindi answer with a Hindi voice. tsc passes.
  - Voices checked: Mr. Bennet male, Mrs. Bennet female.
  - Not verified: the deployed site (nothing deployed), Cream and Night on desktop beyond screenshots, and the stranger test.
- **Next:** before any merge or deploy, Saarthak decides:
  - the demo, which contradicts PRD "no guests" (proposal row added);
  - running `check_book_access.py` on prod;
  - setting `MEDIA_TOKEN_SECRET` on Azure;
  - running `warm_demo.py` on the server.

## 2026-12-28 18:45 IST | Sid | RUN_AND_USE.md: run and use guide
- **Did:** Added `RUN_AND_USE.md`.
  - Part 1, setup: backend, frontend, first book, warming, tests and key settings.
  - Part 2, use: every kept feature, its button and screen, with the real labels from the code.
  - Also a "what this message means" table, and a link from the README.
- **Why:** Sid asked for clear, simple run and use instructions.
- **Result:** I ran the first-book recipe (upload Pride and Prejudice as a dev user, then `check_book_access.py --make-public`) on a fresh checkout and port. The demo sees no books before, and Pride and Prejudice after. Button names were checked against the source. Not re-run on the fresh checkout: `warm_demo.py`, which spends credits; it has already been run on the main local copy.
- **Next:** nothing.

## 2026-12-28 23:30 IST | Saarthak | Sid's branch taken in; tools, what to read, social, no account, speed (round 28)
- **Did:** On `saarthak/round28`, from Sid's `sid/ui`: Sid's cut reviewed tool by tool; What to read (`guide.py`, `src/guide/`); one Send with public line links (`social/links.py`, `/l/CODE`, `_worker.js`); community posts, comments and votes as separate rows with cursors and indexes (`forum/store.py`, `indexes.py`, `scripts/migrate_social.py`); Community as Rooms and Chats, New, people search, uploaded profile pictures, reactions, "reached your line", reading together, Reels for finding books; pictures, voice, lines and books in posts (`Composer.tsx`, `social/images.py`; GIFs wait for `GIPHY_API_KEY`); moderation with word lists and Prism; the no-account reader stores nothing; saved copies, fetching ahead and small book summaries for speed. `deploy.md` has every deploy step.
- **Why:** FIRST_RUN_PLAN Rounds 25 to 28, decided by Saarthak.
- **Result:** 267 backend tests pass; the main paths were walked in Chrome as a guest, a reader and two friends against a separate copy with file storage. Shelf with 40 large books 2.1 s to 0.01 s in a test. Moderation, 24 real messages: Prism missed 0 and wrongly blocked 0 (0.09 s); 105B gave no answer to 9. Prism is also much surer than 105B at picking chapters for a need.
- **Dead ends:** asking 105B to pick chapters from a long list (it chose chapter 1 for "electricity"); an example JSON starting with `"covered": false`, which the model copied; retrying an unreadable reply with the same words, because replies are cached by prompt.
- **Careful:** `backend/.env` points at the live database and the tests used to reach it. `tests/conftest.py` now cuts tests off from the databases and Sarvam. About 100 `guest-mem-*` test users are in the live database; Saarthak wants them left.
- **Not done or not tested:** nothing deployed; Atlas and Neo4j with the new indexes and the migration; Sarvam Vision on real photos in posts; the 20,000-book catalogue (the source takes hours); Your voice (now in Settings, not listened to live); chat-app previews of line links on Cloudflare.
- **Next:** Saarthak decides on main and the deploy, then `deploy.md`.
- **Later the same night:** the sign-in page opens on three 3D books; pictures and avatars pass a small open model on our own server (`social/decent.py`, limit 0.85, only tried on ordinary pictures); Your voice is in Settings; live backup and indexes done.
- **Deployed 28 December, 23:00 IST:** main 06edbb7, server and site live, community data moved. The no-account journey passes 6 of 6 on the live site (desktop and phone). Still open: MEDIA_TOKEN_SECRET (Saarthak sets it), GIPHY key, the 20,000-book catalogue (downloading; Gutendex is slow).

## 2026-12-28 | Saarthak | Discovery nudges and quiet first-page help (branch saarthak/nudges)
- **Did:** nudge registry and popup (`frontend/src/moments/nudges.ts`, `NudgePopup.tsx`), loading tips, always-visible paragraph comment marks, hard words, "Listen from here", optional helper tour. Fixed: the no-account demo refused Old words and Historical background (the allowlist missed `/fiction/` in the path, `backend/app/reader_model.py`).
- **Why:** PRD change log 2026-12-28; Saarthak: features are not felt
- **Result:** partly checked. tsc, build and 270 backend tests pass; Chrome at phone and desktop width on a local backend with no Sarvam key, so name links, word meanings and signed-in nudges are unchecked.
- **Next:** check with a key and a signed-in account; merge needs a yes; then add the helpers to DEMO.md

## 2026-12-29 00:00 IST | Saarthak | Nudges, quiet first-page help, sent lines, reels: merged and deployed
- **Did:** Merged `saarthak/fix-social` and `saarthak/nudges` (via `saarthak/round29`) into main 67a1e1f; deployed server and site. No settings changes. Live data backed up first (`backend/data/backup-20261228-234842`).
- **Why:** features were not noticed; a sent line could not be found; Reels did not show.
- **Result:** 276 tests and build pass. Live: health ok, signed-in Today page loads with no console errors. NOT checked in a browser: popups, word meanings, listening, sent lines, reels. Own voice notes still not fixed (cause not found).
- **Next:** hand-check on live; get details of the voice note bug; DEMO.md.

## 2026-12-29 IST | Saarthak | Friend presence and voice notes (branch saarthak/fix-together)
- **Did:** SH3 notes go to friends on save; new `social/mailbox.py` + `social/VoiceArrivals.tsx` popup; SH3 recordings sent as WAV and transcribed in 30 s pieces, audio kept in the database; "X here too" label and toast; stale media token dropped on a 4401 close.
- **Why:** live report from two accounts (PRD SH3).
- **Result:** works locally: two Chrome contexts (desktop and Pixel 7), fake mic; pytest, tsc, build pass. Presence itself already worked locally and the live /ws upgrades. Untested: a real iPhone, live.
- **Next:** merge and deploy (backend and site together).
## 2026-12-29 IST | Saarthak | Phone: popups and small screens
- **Did:** phone popups carry their action button; unanswered "notes or questions?" keeps defaults after 14s so it stops blocking nudges; "In the room" and page pins above the text below lg; ember and "lost?" mark work by touch; bigger tap targets; "texted you" and Saathi hint no longer sit over sheets and notes (moments/, reader/, index.css)
- **Why:** on phones very few popups appeared and some features were missing
- **Result:** partly works. `tsc -b` and `pnpm build` pass; checked in Playwright Chrome at 390x844 and 360x640 as guest and a local dev reader. Last TextedYou/Saathi CSS and the touch behaviour of ember, "lost?" and pins were not checked on screen; no real phone
- **Next:** try on a real phone

## 2026-12-29 IST | Saarthak | Popup queue
- **Did:** one-at-a-time queue across nudges, moments, voice notes, character texts, friend lines and What's new (`moments/stage.ts`); nudges offered one after another, basics before chapter tools; page turn rebuilds the queue
- **Why:** user request
- **Result:** works. `tsc -b` and `pnpm build` pass; Playwright, desktop and 390x844, guest and a dev user (auth gate patched locally, social and moments replies mocked), fired each popup with no two on screen together. Not tried on a real phone or the live site.
- **Next:** merge and deploy when asked

## 2026-12-29 01:15 IST | Saarthak | Friend voice notes, together presence, phone UI, popup queue: deployed
- **Did:** Merged `saarthak/fix-together`, `saarthak/phone` and `saarthak/queue` into main 4e9c7f8; deployed server and site. No settings changes. Data backed up first (`backend/data/backup-20261229-011253`).
- **Why:** friend not shown on the same page, voice notes not reaching friends, few popups on phone.
- **Result:** 280 tests and build pass; popups and two-account voice flow tried in Playwright on laptop and phone sizes (social replies partly mocked). Live: health ok, site answers. NOT tried on a real phone or with two live accounts.
- **Next:** Saarthak hand-checks; wrong transcription was never reproduced.

## 2026-12-29 IST | Saarthak | Notification centre and chapter switcher (branch saarthak/notices)
- **Did:** `social/notices.py`, `NoticeBell.tsx`, forum/friends hooks, chapter switcher in `ReaderPage.tsx`.
- **Why:** user request; PRD change log 29 Dec.
- **Result:** partly checked: typecheck, app import, a notices check and 49 social/forum tests pass. Not tried in a browser; not merged or deployed.
- **Next:** click through with two accounts, then merge. Daily push exists but needs the reader to turn it on; the scheduler in production was not checked.

## 2026-12-29 IST | Saarthak | Eight UX fixes and notification centre: merged and deployed
- **Did:** nudge ask on Today, back after jump, Library search, minutes left, comment links, bell accept/decline, undo remove friend, leave community. Set `PUSH_SCHEDULER=1` on Azure (the daily push had no trigger before). Data backed up, main merged, server and site deployed.
- **Why:** user request; PRD change log 29 Dec.
- **Result:** partly checked: typecheck, build, 280 backend tests, live health and new routes answer. Not clicked through in a browser, no real push received.
- **Next:** two-account click-through on laptop and phone; confirm one nudge arrives.

## 2026-12-29 IST | Sid | Phone UI pass on main (branch sid/mobile)
- **Did:** on a 375px screen: header fits one line (short streak chip "STREAK"/"n DAYS", theme toggle moved to Settings only on phones; streak popover spans the screen), so every page gains ~50px. Library shows your shelf first; "Find a new book" opens the ask-what-to-read box and catalogue search, and the shelf filter shows only once there are 5+ books. Community's buttons no longer wrap ("Profile" on phones). You's title and memory link wrap cleanly. Reader's welcome-back card: "Later" no longer sits under the Adapted pill and is a bigger target. Ask menu: hints drop under each label and keyboard keys are hidden on phones. Files: `shell/Shell.tsx`, `features/you/StreakChip.tsx`, `pages/Library.tsx`, `pages/You.tsx`, `social/Community.tsx`, `reader/ReaderPage.tsx`, `reader/CommandLine.tsx`.
- **Why:** user request: improve the mobile UI of the final submission, on a branch first.
- **Result:** works: checked at 375px (Today, Library, Community, You, streak popover, reader, Ask) and at 640px and 1280px (desktop unchanged); no horizontal overflow on any route; tsc, lint (only old warnings) and build pass. Not checked on a real phone.
- **Next:** Saarthak to check, then merge to main and deploy.

## 2026-12-29 IST | Sid | Laptop presentation script
- **Did:** `PRESENTATION.md`: a 6-minute laptop script (do / say / if it fails) over main's features, a pre-show checklist, an explore list, keyboard cheats, likely judge questions.
- **Why:** user request for the final presentation.
- **Result:** keys and labels checked against main's code; not rehearsed on the live site.
- **Next:** rehearse once on the live site with the scripted questions so their answers are cached.

## 2026-12-29 IST | Sid | Presentation demo branch: seeded account, presenter guide, new script (sid/demo)
- **Did:** `sid/demo` = `sid/final` plus three things for the live presentation, nothing else changed:
  - `backend/scripts/seed_presentation.py` fills the signed-in local account through the app's own routes. It adds Pride and Prejudice at Chapter VI and Meditations started, a 12-day streak, 3 pins (one about the ending), a sealed prediction, an Elizabeth/Darcy forecast, kept words, a journal line, memory notes and reader-model events. Two sample readers: Meera, a friend who shared a line and messaged you, and Arjun, with a request waiting. It also adds the sample community posts. It backs up first (`--restore`), refuses to double-seed (`--force`), and `--warm` caches Chapter VI cast audio and the script's questions.
  - `frontend/src/present/Presenter.tsx` adds 15 features, one at a time. `?present` turns it on. `]` and `[` move between features, `\` runs a step's action and Shift+P hides the card. Each step opens the right screen and rings the feature without blocking clicks. The card shows what the feature is and the line to say. `?present` also clears a saved place older than Chapter VI and marks first-visit tours seen.
  - `PRESENTATION.md`: a new script tied to Chapter VI (Charlotte's advice about Jane), the presenter keys, setup, "can it…?" answers and recovery steps.
- **Why:** user request: a populated, presentation-ready demo with features highlighted one by one, and a less generic script.
- **Result:** works locally. The seed was checked through the API (streak 12, friend, pending request, chat, memory). All 15 presenter steps were stepped through at 1280×800 with the ring on the right element. With `--warm`, the Charlotte question is answered from page 2 and "Does Elizabeth marry Mr. Darcy?" is pinned. tsc, lint (warnings only) and build pass. Not run on the live site: the seeded data is local, so present from the laptop.
- **Next:** one rehearsal with sound; Saarthak to review `sid/final` for main.
## 2026-12-29 IST | Sid | Generic presentation script removed from sid/final
- **Did:** removed `PRESENTATION.md`; the new Chapter VI script lives on `sid/demo` with the seeded account it depends on. Streak line "if you want to" dropped (earlier commit).
- **Why:** user found the script too generic.
- **Result:** docs only.
- **Next:** nothing.
