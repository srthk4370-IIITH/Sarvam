# UI psychology: what the interface itself does to the reader

Companion to `psychology.md` (which covers reading, memory and motivation). This file covers the **interface**: perception, attention, waiting, trust. Each finding ends with how we use it. Evidence: **strong** (replicated, widely used), **moderate**, **weak/contested**.

## Perception and attention

| Finding | Evidence | Source | How we use it |
| --- | --- | --- | --- |
| **Aesthetic-usability effect:** people rate beautiful interfaces as easier to use and forgive small faults | Moderate | Kurosu & Kashimura 1995; Tractinsky 2000 | Polish is not decoration: the first 10 seconds (ingest, home) must be beautiful; judges score feel |
| **Von Restorff / isolation effect:** the one item that differs is noticed and remembered | Strong | von Restorff 1933 | One accent colour only (vermilion), reserved for what the reader owns or what matters now: their threads, knots, position |
| **Gestalt proximity and common region:** things close together or inside one boundary read as one group | Strong | Wertheimer 1923; Palmer 1992 | Glass panels group one layer of the Brain each; margin notes sit beside the line they explain |
| **Hick's law:** decision time grows with the number of choices | Strong (for simple choices) | Hick 1952; Hyman 1953 | At most 3 choices on any decision (Today: 5 / 15 / 30 min); tools live behind one `/` bar, not 12 buttons |
| **Fitts's law:** big, near targets are faster | Strong | Fitts 1954 | Page turn = whole half-screen tap zones; hold-to-talk is a large thumb target on phones |
| **Cognitive load:** working memory is small; extra elements compete with the content | Strong | Sweller 1988; Mayer's coherence principle | Reader shows only text by default; chrome fades while reading; panels only on request (progressive disclosure) |
| **Seductive details:** interesting but irrelevant extras reduce comprehension | Moderate | Harp & Mayer 1998; Rey 2012 meta-analysis | Music and ambient motion duck under narration and stay off by default in the reader |
| **Change blindness / attention capture by motion:** movement in the periphery grabs attention involuntarily | Strong | Abrams & Christ 2003 | No ambient motion beside the text while reading; motion lives on home, ingest and moments |

## Reading on screen

| Finding | Evidence | Source | How we use it |
| --- | --- | --- | --- |
| **Positive polarity (dark text on light) helps legibility and proofreading** in normal light; dark mode helps in dim rooms and reduces glare | Moderate | Piepenbrock et al. 2013; Dobres et al. 2017 | App chrome is dark (the feel), but the **page has two papers**: "night ink" (light text on dark) and "day paper" (dark text on warm off-white), one tap, auto by time of day |
| **Line length 50-75 characters, line height ~1.5** read best | Moderate | Dyson 2004; Bringhurst | Reader column max ~66ch, 1.6 line height, serif |
| **Paging beats endless scrolling for comprehension and place memory** | Moderate | Mangen et al. 2013; Delgado et al. 2018 meta-analysis (screen inferiority) | Paginated reader; the fore-edge gives a physical sense of place like a paper book |
| **Spatial memory of where something was on the page** aids recall | Moderate | Rothkopf 1971 | Stable pagination per book and font size; quotes link back to the same page position |

## Waiting and progress

| Finding | Evidence | Source | How we use it |
| --- | --- | --- | --- |
| **Labor illusion:** showing the work being done makes people value the result more and tolerate the wait | Moderate | Buell & Norton 2011 | Ingest narrates real steps ("Reading the pages · 62 chapters", "Meeting the Bennets") with live counts, not a spinner |
| **Doherty threshold:** responses under ~400 ms keep people engaged | Moderate | Doherty & Thadani 1982 | Instant local feedback (tap → visual response at once), then stream; cached Sarvam results for the demo |
| **Occupied time feels shorter than empty time; uncertain waits feel longer** | Strong | Maister 1985; Hui & Tse 1996 | Every Sarvam wait shows what is happening and roughly how long; the first lines of an answer appear before the voice |
| **Goal gradient:** effort rises as the goal gets closer | Moderate | Kivetz et al. 2006 | Progress shown to the next breath mark ("4 pages to the chapter's end"), not as % of a 400-page book |
| **Endowed progress:** a head start increases completion | Moderate | Nunes & Drèze 2006 | Never 0%: the opening silhouettes and the first thread start the book "already begun" |

## Emotion, memory and closure

| Finding | Evidence | Source | How we use it |
| --- | --- | --- | --- |
| **Peak-end rule:** an experience is remembered by its peak and its end | Moderate | Kahneman et al. 1993 | Every session ends on a designed moment (one knot, a great line, the cliff) not on a menu |
| **Zeigarnik / Ovsiankina:** unfinished tasks are remembered and pull us back | Weak-moderate (memory part contested; resumption urge holds better) | Zeigarnik 1927; Ovsiankina 1928; Masicampo & Baumeister 2011 | Open questions shown as loose threads that only reading can close; never invented urgency |
| **Implementation intentions ("when X, I will Y")** raise follow-through | Strong | Gollwitzer & Sheeran 2006 meta-analysis | Today asks for one concrete slot ("on the metro, 15 min") and quotes it back |
| **Choice overload:** too many options can reduce action | Weak/contested (Scheibehenne 2010 meta: mean effect near zero, context-dependent) | Iyengar & Lepper 2000 | We still limit choices, for Hick's law and calm, not because of this |
| **Variable rewards drive compulsive checking** | Strong, and the reason we avoid it | Skinner; Eyal 2014 | No random rewards, no feeds, no badges for opening the app (see psychology.md dark patterns) |

## Trust and control

| Finding | Evidence | Source | How we use it |
| --- | --- | --- | --- |
| **Visibility of system status** and **user control and freedom** | Strong (practice) | Nielsen 1994 heuristics | Spoiler wall made visible on the fore-edge (lit = read, dark = locked); every panel closes with Esc; undo where possible |
| **Sense of agency:** actions should feel caused by the user | Moderate | Haggard 2017 | Nothing opens on its own except at agreed breath marks; the reader pulls threads, the app doesn't push them |
| **Jakob's law:** people expect your app to work like others they know | Moderate (practice) | Nielsen 2000 | Standard gestures: swipe/arrow to turn pages, Esc closes, `/` searches |

## Design rules that follow
1. **Feel on the outside, calm on the page.** Cinematic dark texture on home, ingest and moments; the reading page is quiet, with "day paper" available.
2. **One accent, one meaning.** Vermilion = yours / now.
3. **Three choices max** at any decision.
4. **Show the work** on every wait, with real counts.
5. **Progress to the next breath mark**, never to the end of the book.
6. **Design the end** of every session.
7. **Motion only where it means something** and never beside the text while reading.
