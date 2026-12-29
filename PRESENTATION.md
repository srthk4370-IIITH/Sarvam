# The Reading Room: presentation script (laptop, ~7 minutes)

This runs from the `sid/demo` branch on your laptop, using a seeded account.

- **What the account has:** Pride and Prejudice open at Chapter VI, page 2. That's where Charlotte tells Lizzy that Jane should show Bingley *more* affection than she feels.
- **The presenter guide:** open the site with `?present` and a small card in the bottom-left walks the room one feature at a time. It rings the feature on screen and shows your line.
- **How to drive it:**
  - **]** (or Shift+→) goes to the next feature, **[** goes back.
  - **\\** does the step's action for you: press Listen, open Ask, and so on.
  - **Shift+P** hides or shows the card.

The ring never blocks a click, so you can always do the thing by hand instead.

---

## Setup (do this 30 minutes before; takes 5)

1. **Start the backend:**
   ```
   cd backend && ~/.local/bin/uv run uvicorn app.main:app --port 8000
   ```
2. **Start the frontend:**
   ```
   cd frontend && npx -y pnpm@9 dev
   ```
3. **Sign in:** open http://localhost:3000 in Chrome and sign in with the account you'll present from.
4. **Seed the account and warm it** (one time):
   ```
   cd backend && ~/.local/bin/uv run python scripts/seed_presentation.py --warm
   ```
   - **What it adds:** 12 days of reading, three pinned questions, a sealed prediction and a forecast. Also kept words, a journal line, memory notes, a friend (Meera) who shared a line and messaged you, a waiting friend request (Arjun), and sample community posts.
   - **What `--warm` does:** caches the Chapter VI audio and the three questions below, so nothing is slow live.
   - **Undo:** `--restore data/seed_backups/<time>` puts the account back.
5. **Rehearse once:**
   - Open **http://localhost:3000/?present** and step through all 15 with **]**.
   - On step 4, let the book open. That also sets the scene Today will name.
6. **Before you go on:**
   - Reload `?present` (it starts again at feature 1).
   - Click once inside the page so Chrome allows audio, and set the volume to about 70%.
   - Turn on Do Not Disturb, close other tabs, and zoom Chrome to 110%.

---

## The script

The numbers in brackets match the presenter card.

### Opening (before feature 1, ~20 s)
> "Pride and Prejudice has thirteen named people by Chapter VI. If you put it down for a week, you come back to 'who is Charlotte again, and why does she care about Jane?' That's where most of us quietly stop. We built a reading room that remembers the story *with* you, talks in the book's own voices, and never tells you what you haven't read. Every model in it is Sarvam's."

### [1] Today remembers the story
**Do:** nothing. The card rings "You left Pride and Prejudice in…".

> "This is my home screen. It doesn't just show a percentage. It says where I left the *story*, and who was in the room."

### [2] A session that fits your time
**Do:** press **\\**. It picks 15 min.

> "I've got fifteen minutes on the metro, so it tells me how many pages that is and where a good place to stop is."

### [3] The book reaches out
**Do:** press **\\**. The bell opens. Point at Arjun's request and Meera's line.

> "My friend Meera is two chapters ahead. She sent me one line from the ball, and nothing past where I am. Arjun wants to read with me. Characters can text me too, in character, when I've been away."

Press **Esc** to close the bell.

### [4] The room sets itself (Chapter VI opens)
**Do:** press **]**. The book opens at Chapter VI, page 2. Pause for a beat.

> "Chapter VI. Charlotte is giving Lizzy advice about Jane. Sarvam-105b read this scene, so the light and the score in the room are written for this page."

### [5] Listen: a full cast
**Do:** press **\\**. Let it play for ~8 seconds, through Charlotte, then press **L** to stop.

> "Charlotte and Lizzy each have their own Bulbul voice, picked from who they are in the book. The line lights up as it's read, and at the end the page turns by itself."

### [6] Who is this again?
**Do:** press **\\**. It taps the ringed name, "Eliza". Show the card, then close it.

> "Everyone has had this moment. Tap the name, and you get who she is *so far*. Nothing from later chapters."

### [7] Ask, behind the spoiler wall
**Do:**
- Press **\\** and type: `Why does Charlotte think Jane should show Bingley more affection?`
- Wait for the answer, and point at the line it quotes.
- Then press **A** and type: `Does Elizabeth marry Mr. Darcy?`

> "Ask anything, and the answer comes only from the pages I've read, quoting this page.
>
> Now the question everyone wants answered. I haven't got there, so it doesn't answer. It pins the question to my desk, and the book tells me when the story answers it."

### [8] Talk to a character
**Do:** press **\\**. Talk opens with Charlotte, who is in this scene. Type: `Why should Jane show more than she feels?` Let her answer aloud.

**Optional:** click **Call Charlotte**, hold **Space**, say *"Do you think Jane will marry Bingley?"* and let go.

> "Characters step out of the page. Charlotte answers as Charlotte, in her voice, and she only knows Chapter VI. Ask her how it ends and she doesn't know, because I don't yet."

### [9] Any line is a starting point
**Do:** select the sentence *"Remember, Eliza, that he does not know Jane's disposition as you do."* Show the menu, then click **I'm lost here**.

> "Any line opens a menu: ask about it, hear it in Hindi, keep it, seal a prediction here. 'I'm lost here' catches me up on just this bit."

### [10] Tools for this book
**Do:** press **\\**. Point at **Hot seat**, **Relationship weather**, **Book club** and **Pinned questions**.

> "The tools fit the book. A novel gets hot seat, where you ask two characters the same thing, and relationship weather. I've already forecast a storm between Elizabeth and Darcy in there. A textbook gets study tools instead."

Close Tools.

### [11] Saathi: just say it
**Do:** hold **Space** and say *"Read this page slowly in Hindi"*. Let go.

> "Saathi is one voice agent for the whole app. I say what I want; Saaras hears it, Sarvam-105b plans the steps, and Bulbul reads it in Hindi, slowly."

**If the mic fails:** press `/`, type the same sentence and press Enter.

### [12] The story map
**Do:** press **]**. Point at the counts: 13 people, 35 bonds, 9 places, 6 open questions. Scroll to one thread.

> "This is everything I've read, as a map: thirteen people, how they're tied together, and six questions still open. Each one is tied to the line that raised it. Nothing past my page is on it."

### [13] Your reading life
**Do:** press **]**. Point at the two books and the 12-day streak.

> "Two books, everyone I've met in them, and a twelve-day streak. Reading also earns skip days, so a missed day doesn't break it."

### [14] What the room remembers
**Do:** press **]**. Point at "on the metro, evenings", then the **Delete** buttons.

> "This is everything it knows about me. It changes how the book is shown to me, never what the book says. I can edit or delete any of it, and it never keeps notes about health, religion, caste, politics or money."

### [15] Read with people, spoiler-safe
**Do:** press **]**. Open the Pride and Prejudice room.

> "Every book has a room, and readers talk chapter by chapter. Posts from chapters I haven't reached stay sealed."

### Close (~20 s)
> "So: it remembers where you are in the story, catches you up when you come back, lets you talk to the people in it, and never spoils what's next. It's built entirely on Sarvam: Sarvam-105b, Bulbul, Saaras, Sarvam Translate and Sarvam Vision. Thank you."

Press **Shift+P** to hide the card for questions.

---

## If a judge asks "can it…?"

| Question | Show it | Say |
| --- | --- | --- |
| …read my own book? | Library → **Add a book** → a photo of a printed page | "Sarvam Vision reads the scan. Any book becomes a reading room." |
| …work in my language? | Settings → reading language → हिन्दी, then Listen | "Translate, then Bulbul reads it in Hindi." |
| …help me study? | Open Meditations → Tools | "Non-fiction gets takeaways, a rulebook and experiments instead of characters." |
| …guess the ending? | **E** (seal a prediction) | "It opens itself when the story gets there." |
| …work on a phone? | Narrow the window | "Bottom tabs, built for one thumb." |

## Short answers to likely questions

- **Spoilers:** answers are built only from text up to your current page, so later text is never sent. A second check catches leaks, and questions about the future get pinned instead.
- **Making things up:** answers quote the lines they came from. If your pages don't say, it says so.
- **Why each Sarvam model:**
  - **Sarvam-105b:** scenes, answers, characters and the agent.
  - **Bulbul v4:** the cast.
  - **Saaras v4:** your voice.
  - **Translate:** other languages.
  - **Vision:** scanned pages.
- **Cost:** answers and audio are cached per page, so the second reader of a page costs almost nothing.

## If something breaks live

- **Slow answer:** say "it's reading only up to my page" and keep talking. Don't click again.
- **No sound:** click inside the page once, then check the volume.
- **The mic doesn't work:** press `/` and type it.
- **The ring is in the wrong place:** do the step by hand; the card still has your line.
- **Something else breaks:** press **Shift+P** and carry on without the card.
