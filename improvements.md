# Improvements: a first-time reader's walk through the live site

Walked https://the-reading-room-336.pages.dev on 27 December 2026 as a new guest (storage cleared), touching every page and control. Each item says what a visitor sees, why it matters, and a suggested change. Size: **S** under an hour, **M** a few hours, **L** a day or more. Tags: **bug**, **confusing**, **polish**, **missing**.

Sign-in check before starting: Google sign-in works on the live site (menu shows the name and "Signed in with Google"; sign out works).

## 1. First visit and onboarding

1. **No hello before the questions** (confusing, S). The very first screen asks "Which language should I ask you in?" with no word about what this place is. A visitor doesn't yet know why they should answer. Suggest one line above it: "A reading room that remembers your books. Four quick questions, or skip." and say how long it takes.
2. **Language asked three times in two screens** (confusing, S). Screen 1: "which language should I ask you in". Screen 2: "which language do you read in, and which do you talk in". Merge: preselect both dropdowns on screen 2 from screen 1's choice and say "Change these only if they differ".
3. **Next button jumps** (bug, S). When the spoken question arrives, the heading is replaced ("Hi! Which language...") and a "Hear it again" line appears, pushing the Next button down. A click aimed at Next lands on empty space and nothing happens; it feels broken. Reserve the space for the heading and the "Hear it again" line from the start.
4. **Confirmation in the wrong language** (bug, S). Chose English everywhere, typed "about 20 minutes before bed"; the reply read "आपने बताया कि आप सोने से लगभग 20 मिनट पहले पढ़ना चाहते हैं।" (Hindi). The parse call should use the chosen talk language.
5. **"I heard" for typed answers** (polish, S). Typed text shows under "I heard". Say "You wrote" when typed, "I heard" when spoken.
6. **"Before bed" is thrown away** (missing, S). The parse kept 20 minutes but dropped "before bed", a reading time we could use for the reminder. Keep a preferred time of day when given.
7. **"Last one" isn't the last** (polish, S). The city/work/interests question says "Last one, and you can skip it", then an age question follows.
8. **"Or choose below" with nothing to choose** (polish, S). The city/work step has no chips, but the helper text still says "Tap, speak, tap again. Or choose below."
9. **Confirmation only echoes** (polish, S). After "Pune, I'm a software engineer, I love cricket and old films", the confirmation line repeats the sentence word for word. The chips already show what was understood; drop the echo or make it a warm one-liner ("A Pune engineer who loves cricket: noted for examples").
10. **Name never asked** (missing, S). Settings has a "Your name" field, but onboarding never asks, so Today can't greet by name. Ask it in the "about you" step.

## 2. Today (first visit)

11. **Nothing I said shows up** (missing, S). After sharing city, goal and interests, Today says "A quiet night. Pick a book from the shelf." A line like "20 minutes tonight? Here's a short start" would prove the questions were worth answering.
12. **Tour covers the headline** (polish, S). Tour step 1 sits on top of "A quiet night."; place it beside the button it describes.
13. **Tour's "Start reading" doesn't start reading** (bug, S). The last tour button only closes the tour. Make it open the shelf, or the suggested first book, or rename it "Got it".
14. **Tour misses the big things** (missing, S). Three steps cover Today, For you and Community; nothing about the Saathi mic (bottom right), Library, Chats, You, Settings or Sign in. The mic is the most unusual feature and has no explanation anywhere on first visit. Add one step for the mic and one for Sign in ("keep your shelf on every device").
15. **Story rings for books I've never opened** (confusing, S). "Meanwhile, in your books" shows Pride and Prejudice and Alice as story rings for a brand-new reader. "In your books" isn't true yet; for new readers title it "Popular in the room" or hide it until a book is started.
16. **For you is thin for a newcomer** (polish, M). Two cards, both "You might step into ... A free classic. 2 reading", each stamped "3m" as if posted 3 minutes ago. Use the book's real description, drop the timestamp on suggestions, and show one sample character post or reel so the newcomer sees what the feed becomes.
17. **Bottom curve hides content** (polish, M). The black horizon curve stays fixed at the bottom of the screen and cards scroll behind it; the lower ~15% of the screen is unusable on a laptop. Fade it out after the hero, or make it part of the hero only.

## 3. Header

18. **Streak popover won't close** (bug, S). After opening "Keep a streak", clicking elsewhere, pressing Escape, and scrolling all leave the popover open; it floats over the feed. Close on outside click, Escape and scroll.
19. **Streak goal disagrees with my goal** (bug, S). I chose 20 minutes a day (Settings shows "Daily goal 20 min"), but the streak says "5 more minutes counts today". Either explain ("5 minutes keeps the streak; your goal is 20") or use one number.
20. **"0-DAY STREAK" in the header** (polish, S). Right after turning it on, the header shouts "0-DAY STREAK". Show "Streak starts today" until the first day counts.
21. **"9 on the shelf" looks clickable but isn't** (polish, S). It has a green live dot and sits among buttons; clicking does nothing. Link it to the Library.
22. **Light mode isn't light, and hides text** (bug, M). The sun button turns the page dark maroon, not light. The headline "A quiet night." becomes dark grey on maroon and nearly vanishes; "Meanwhile" fades into the background; cover titles are dark on dark; the black horizon stays black. Either make a real light (paper) theme or rename it, and fix the headline colours in this mode.

## 4. Settings ("Make it yours")

23. **Mic button covers Settings** (bug, S). The floating Saathi mic sits over the panel's right edge and covers "Show me around again" and the end of each field. Hide or move it while a panel is open.
24. **About-you fields have no labels** (polish, S). Once filled, they show only "Pune", "software engineer", "cricket, old films" with no "City / Work / Interests" labels.
25. **"Narrator voice" placeholder on every page** (confusing, S). Outside a book it says "Voices for this book will be auditioned here." with no control. Hide the section outside a book, or let the reader pick a default narrator voice.
26. **Toggles without a why** (polish, S). "Listen first", "Easier letters", "Captions", "High contrast", "Explorer / Companion / Guide" have no one-line explanation (only some do). A visitor can't tell what "Listen first" or "Explorer" does.
27. **Missing settings** (missing, S–M), in order of how often a reader would want them:
    - Narration speed (0.8x to 1.5x).
    - Reading font (serif / sans / dyslexia-friendly is there as "Easier letters", but no serif/sans choice) and a sepia/paper theme.
    - Reminder: time of day and on/off (we have push; there's no place to set when).
    - Account: Sign in / signed in as, from inside Settings.
    - Spoiler shield level (it lives only in Community; readers look in Settings).
    - Auto-turn page when narration finishes, on/off.
    - Desk tools that pop up on their own: "often / sometimes / never".

## 5. Library

28. **"Your library" is everyone's shelf** (confusing, M). A brand-new guest sees nine books labelled "Yours · 01/09" that they never added, including the test upload "Scan Page". "Add to shelf" on a catalogue book fetches and processes it and puts it on this one shared shelf for every visitor. Either call it "The room's shelf" and keep a personal "Yours" list (started / added by me), or make adds personal. Also remove "Scan Page" from the live shelf.
29. **"9 books · 0 classics"** (confusing, S). Pride and Prejudice, Alice and Macbeth are on the shelf, yet the counter says 0 classics. Fix the count or drop it.
30. **Weakest book first** (polish, S). The shelf opens on Meditations, then Elements of Arithmetic. Lead with Pride and Prejudice (the richest experience: cast voices, people, hot seat), or with the book the reader last opened.
31. **"Open it" is below the fold** (polish, S). On a 1536×686 laptop view the main button under the shelf needs a scroll. Raise it or put "Open" on the centre cover.
32. **Side covers don't respond** (polish, S). Clicking a book on either side of the carousel does nothing; only the arrows move it. Clicking a side book should bring it to the centre.
33. **"Its people are waiting to meet you" on every book** (polish, S). Shown for Elements of Arithmetic and Gitanjali, which have no characters. Vary by category: "Its ideas...", "Its poems...".
34. **Search dead end** (polish, S). Searching my own interest "cricket" gives "Nothing in the catalogue matches that." Offer "Upload your own book" or "Ask Saathi for something like it".
35. **Same plain covers everywhere** (polish, M). Catalogue covers are dark rectangles with a dot; several look identical at a glance, and the featured Frankenstein cover is plain while its book page shows the real Gutenberg cover. Use more varied designed covers (colour per category / motif) so rows don't look like placeholders.
36. **Grey browser scrollbar under the "Popular" row** (polish, S). Hide it and add arrow buttons or drag scrolling.
37. **Interests not used** (missing, S). Onboarding captured "cricket, old films", but "Your next book" opens on Frankenstein with "Popular on Project Gutenberg". Use interests until the reader has opened a book.

## 6. Book page

38. **Header doesn't hide content** (bug, S). Scrolling the book page, the description text runs underneath the transparent header and overlaps the streak chip and nav. Give the header a blurred background once the page scrolls (same on Today and Library).
39. **Horizon curve cuts the description** (bug, S). The white horizon line strikes through the summary text ("Gothic novel published in 1818") on first load. See item 17.
40. **No way back** (polish, S). No "back to Library" link on the book page.
41. **Handle asked only after writing** (polish, S). I wrote a 4-star review and pressed Post; only then a "Pick your handle" dialog appeared. The draft is kept (good). Say "You'll pick a handle to post" beside the button, or ask at the top of the form. (Spoiler check not tested live: posting needs a handle, which creates a public profile.)
42. **Anyone can review any book** (missing, S). Reviews are open to people who haven't opened the book. Mark reviews from readers who finished it ("Read it all") so readers can weigh them.

## 7. Reader: first minutes in Pride and Prejudice

43. **Three layers of instructions before the first line** (confusing, M). Opening the book: a 6-step tour, then a "The room changes for a story" modal, then a "Hover here for this book's tools" card, and the "Before you begin" card. A reader just wants to read. Keep the 6-step tour (or less), drop the modal and the repeat card, and let the desk suggest itself later.
44. **Mystery tools offered for a romance** (bug, S). The genre intro for Pride and Prejudice (Fiction · Romance & Drama) lists Clue tracker and Fair-play check. Use the subgenre: romance should lead with Hot seat, Relationship weather, People you've met.
45. **Tour step 6 cut off** (bug, S). The "Press L to hear it" card opens above the visible area; its title is off screen until you scroll up.
46. **Avatar silhouettes behind text** (bug, S). In "Before you begin", the Mr. and Mrs. Bennet cards show a grey person silhouette drawn underneath their description text. The third card is labelled "QUESTION" but reads "A reluctant host and a promised visit", which isn't a question.
47. **"Keep it" and "Begin" are two steps** (confusing, S). Typing "a line for future you" makes a "Keep it" button appear and pushes "Begin" down (my click missed). Begin should save the line too; drop the separate button.
48. **Wonder card arrives before reading** (polish, S). "A moment to wonder: Would you have expected such a bold assumption about a wealthy man's desires?" shows on page 1 before I've read a sentence, and while it shows the rest of the page is dimmed to grey. Wait until the reader has read the passage (or turned the page), and don't dim the text.
49. **Prompts pile up** (confusing, S). Within the first minute: wonder card, then "Two voices: put them both in the hot seat?". The PRD's "don't bombard" rule isn't holding on a first visit. One prompt per few pages, and none in the first page.
50. **The wonder card sits on top of every right-side panel** (bug, S). Chat with a character and the desk drawer open underneath it; Mrs. Long's answer printed on top of the wonder question and neither could be read. The desk's "Desk · Tools" tab is half hidden behind it. Hide the wonder card while any right panel is open.
51. **"Hover the right edge" doesn't work** (bug, S). Tour and the desk card say to hover; hovering does nothing, only clicking the tab opens it. Closing an offer card also closes the whole desk.
52. **Desk is a flat list of ~19 tools** (polish, M). Author's world, Then and your city, Word bank, Book club, Hot seat, Your contents, Relationship weather, Read it aloud yourself, Tone dial, Book journal, People you've met, Library brain, Heartbeat, Your sitting, Guess duel, Margin voices, ... Descriptions are cut off with "…". Group them (Understand / Play / Remember / Share), show the 3 suggested for this book on top, and let descriptions wrap.
53. **Characters called by surname alone** (polish, S). "Say something to Long…", "Let Long quiz you", "How are you feeling, Long?". Use the name as the book does: "Mrs. Long".
54. **Characters know the whole page** (nuance, S). On the first lines of page 1, Mrs. Long names Mr. Bingley, who appears further down the same page. Fine for most readers, but the promise is "knows only what you've read". Limit to the reader's position, or say "knows up to the end of this page".
55. **Doubled quote marks** (polish, S). The name card's "First seen" shows ""But it is," ... about it."" with two sets of quotes.
56. **Then and your city ignores my city, then finds nothing** (bug, S). The city box is empty though onboarding saved "Pune". After typing it: "No customs in this chapter to compare." Chapter 1 is about a custom (the father must call on a new neighbour before the daughters can be introduced). Prefill the city, improve the custom finder, and don't offer the tool on chapters where it finds nothing. The panel title is also repeated ("Then and your city" over "THEN AND YOUR CITY").
57. **No Listen button** (bug, M). Listening exists only behind the L key (and Saathi). The bottom-left "LISTENING · NARRATOR / PAUSED · L TO GO ON" is text, not a button. A mouse or phone reader can't start or pause narration. Add a play/pause button (and speed) to that bar.
58. **No visible way to turn the page** (bug, S). The page ends ("Is he married or single?") with no "Next page" button or hint; only arrow keys (which I guessed) turn it. Add next/previous buttons at the end of each page and swipe on touch.
59. **New page opens at its bottom** (bug, S). After turning with the arrow key, page 2 shows its last lines; the reader has to scroll up to find the start. Scroll to the top on page change.
60. **"narrator" label covers words** (polish, S). While listening, the floating speaker tag ("narrator") sits on top of the sentence text.
61. **Place name changes** (polish, S). Same scene is "the Bennet sitting room" on page 1 and "a sitting room" on page 2 (Today then says "You left Pride and Prejudice in a sitting room"). Keep the first, more specific name.
62. **No Settings inside a book** (missing, S). The reader header has only the light switch; text size, voice and highlighting can't be changed without leaving the book.

## 8. Book Brain

63. **Brain disagrees with the reader** (bug, M). Reader footer: 5 people, 1 place. Brain prologue: "0 people · 0 bonds", web "0 people met", "CH 0 · nothing ahead" while I'm in chapter 1. "The book hasn't left anything open yet" although chapter 1 asks "Is he married or single?". Check whether the Brain was built on the live server (it starts with an empty cache) and use the same counts as the reader.
64. **"You keep coming back to Mrs. Long" after one tap** (polish, S). One click on her name is not "keep coming back". Need 3+ visits before saying it.
65. **Empty acts with no words** (polish, S). "What happened" is a completely blank page early on. Every act needs an empty state ("Your first chapter will appear here when you finish it").

## 9. Chats, Community, You

66. **Character chats aren't in Chats** (missing, S). I talked with Mrs. Long; Chats says "No conversations yet". List book-character conversations there too ("Mrs. Long · Pride and Prejudice").
67. **Seeded accounts look fake** (polish, S). Friend search shows "Demo: Meera", "Demo: Arjun", "Demo: Tara", "Demo: Kabir" (handles @demo_*). For judges this reads as staged. Give them plain reader names and a small "sample reader" marker, or remove before judging.
68. **Reader counts disagree** (bug, S). Community room: "0 READERS · YOU ARE AT CH 1" while I'm reading; For you says "2 reading" for the same book. Count the current reader and use one source.
69. **Front matter shows as "CH 0" thread** (polish, S). Pride and Prejudice's room lists "CH 0 · Pride And Pre..." before Chapter I. Hide front matter from chapter threads.
70. **You page doesn't show what I did** (missing, S). "A line for future you" I wrote isn't listed under "Your notes and voice"; minutes read, streak and books finished live only in Settings → Your data. Put a small stats strip at the top of You and list kept lines there.
71. **"1 BOOKS"** (polish, S). Constellation reads "1 BOOKS · 5 PEOPLE". Singular.
72. **"Commute pack" and "Pass it on" don't name a book** (confusing, S). Neither says which book they apply to. Add a book picker defaulting to the current one.
73. **Last field hidden by the horizon** (bug, S). At the bottom of You, "Got a code from a friend?" sits under the curve and can't be scrolled clear. Add bottom padding equal to the curve's height on every page (see 17).

## 10. Feed content

74. **Empty character post** (bug, S). Today showed a "Mr. Bingley" post whose text is just "…". Cause: `backend/app/feed.py` `_write_post` accepts any non-empty model output; Bingley has only been mentioned, not met, so the model returned "…". Reject posts under ~12 characters or without letters, and skip characters with no lines of their own yet.
75. **Timestamps on everything** (polish, S). Suggestions and book quotes carry "1m / 3m / 4m" as if just posted. Show times only on real posts.

## Not tested

- Phone size: Chrome wouldn't resize the window. Worth a pass on a real phone, especially items 57–58 (listen and page turn have no touch controls).
- Saathi voice (needs a microphone), Add a book upload, catalogue "Add to shelf" (changes the shared live shelf), posting a review (needs a public handle), reels after this session's changes (checked earlier today, worked).

## Suggested order

1. Quick wins that remove "is it broken?" moments: 57, 58, 59, 50, 18, 3, 47, 74, 4, 13, 51, 22 (headline colour only), 23, 38, 73.
2. First-visit clarity: 43, 44, 49, 48, 14, 15, 1, 2, 11.
3. Trust and consistency: 63, 68, 19, 28 (+ remove "Scan Page"), 67, 56.
4. Polish and missing settings: the rest, starting with 27 (narration speed, reminder time) and 52 (group desk tools).
