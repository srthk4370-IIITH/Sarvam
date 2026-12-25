# CLAUDE.md

Instructions for every Claude Code session in this repo. Several teammates run their own sessions in parallel, so the files below are the team's shared memory. If something isn't written down in them, the next session doesn't know it.

## Project

- **Event:** Sarvam Year-End Hackathon, 25–30 December 2026 (online)
- **Track:** Read More Books: make reading books and remembering them easier
- **Team:** Saarthak, Suhaan and Sid (`team/saarthak.md`, `team/suhaan.md`, `team/sid.md`)
- **Hard requirement:** built on Sarvam models through the Sarvam API
- **What we are building:** see `PRD.md`

## Shared files

| File | Purpose | Who writes |
| --- | --- | --- |
| `PRD.md` | Sole source of truth: what we build, for whom, scope, architecture | Any session, following "Changing the PRD" |
| `HANDBOOK.md` | Append-only log of everything done | Every session that changes something |
| `team/<name>.md` | One per person: their work, ideas, things to discuss | Only that person's sessions |
| `DEMO.md` | Script for the final demo, kept in step with what works | Any session that changes a demoable feature |
| `SARVAM_FEEDBACK.md` | Problems and suggestions from using Sarvam's API | Any session that hits one |

If a shared file is missing, create it from the templates at the bottom. The exception is `PRD.md`: never invent its contents. If it is missing or empty, interview the user with AskUserQuestion, then draft it. Don't build features before it exists.

## Start of a session

1. Identify who you are working with from `git config user.name`. If it doesn't clearly match a file in `team/`, ask.
2. Pull the latest changes. If there are uncommitted changes or conflicts, stop and ask first.
3. Read `PRD.md` in full, the last 10 entries of `HANDBOOK.md`, and every file in `team/`.
4. In a few lines, tell the user what changed since their last entry, any "To discuss" items waiting for them, and whether someone else is already working on what they asked for.

## Ask, don't assume

Use the **AskUserQuestion** tool for every clarification, not a question buried in prose.

- **Ask when** the PRD is silent, ambiguous or contradicts the request; when a choice affects scope, user experience, architecture, cost or a teammate's work; or before anything hard to undo.
- **Don't ask** what the PRD, the handbook or the code already answers, or about small details that are easy to change later. Choose, and mention the choice.
- Offer 2–4 concrete options, recommended one first, with the trade-off of each. Group related questions into one call.
- If the answer changes what we're building, record it in `PRD.md`. If it needs a teammate, add it to "To discuss" in the current user's file.

## Changing the PRD

Code and PRD must never disagree. If a request conflicts with the PRD, say so before writing code.

You are expected to improve the PRD when you find a gap, a contradiction or a better approach:

- **Clarifications** (wording, missing detail, a fact that turned out wrong): edit directly.
- **Real changes** (features, scope, users, architecture, models): propose with AskUserQuestion, and edit only after a yes.

Either way, edit the relevant section so it reads as current truth, then add a row to the PRD's change log: date, who, what changed, **reason** (the problem) and **solution** (what we do instead). Commit the PRD change with the code it affects.

## End of a task

A task isn't done until these are true:

1. It has been run and works. Say plainly if something is untested or broken.
2. An entry is appended to the end of `HANDBOOK.md`. Never edit or delete old entries; correct them with a new one.
3. The current user's `team/<name>.md` is up to date.
4. `PRD.md` still matches the code.
5. If a demoable feature changed, `DEMO.md` matches it. Only script what works on `main`.
6. The work is committed and the branch pushed.

Log failures and dead ends too. They stop a teammate from repeating them.

## Working in parallel

- Use short-lived branches named `<name>/<feature>`. Suggest a merge to `main` at least daily, and keep `main` demoable.
- Commit and push to feature branches without asking. Always ask before merging or pushing to `main`.
- Make small commits with clear messages. Never force-push, or rewrite `main`'s history.
- Before editing files a teammate lists under "Working on now", ask the user.
- Never edit another person's `team/` file. Raise it in the current user's "To discuss", with the teammate's name.
- Set `merge=union` for `HANDBOOK.md` and `SARVAM_FEEDBACK.md` in `.gitattributes`, so parallel entries merge without conflicts.

## Sarvam API

Your training knowledge of this API is probably outdated. Check the docs before writing or changing a call:

- Docs index: https://docs.sarvam.ai/llms.txt (append `.md` to any docs URL for Markdown)
- Docs MCP server: `https://docs.sarvam.ai/_mcp/server`

Models, checked 26 December 2026:

| Need | Model |
| --- | --- |
| Reasoning, summaries, quizzes | `sarvam-105b` |
| Real-time conversation | `sarvam-105b-conversations` |
| Speech to text | `saaras:v4` |
| Text to speech | `bulbul:v4-flash` |
| Reading scanned pages and documents | `sarvam-vision-v1` (Document AI) |
| Translation | Mayura or Sarvam Translate (get the ID from the docs) |

Don't use `sarvam-m`, `sarvam-30b` or `saaras:v3` in new code.

- Use the official `sarvamai` SDK (PyPI and npm).
- Read the key from `SARVAM_API_KEY`, on the server only. Never expose it to the browser.
- Put all Sarvam calls in one module, with model IDs defined in one place.
- Rate limits are per account, so separate keys on one account don't raise them. Back off and retry on 429 and 503. Don't retry 402: it means credits have run out, so tell the user.
- Cache results during development, especially audio and document parsing, to save credits.
- Don't add a non-Sarvam AI model without asking.

## Hackathon rules that affect us

- The repo must be **public**. Never commit secrets: keep `.env` in `.gitignore` and maintain `.env.example`. Assume competitors can read every file here, including `PRD.md` and `team/`.
- Judges' review is 90% of the score; the leaderboard is 10%. Prefer a polished, working demo over more features.
- The leaderboard counts commit days and Sarvam products used. Commit real work daily, and use several Sarvam products only where each one helps the reader.
- Submissions close on 30 December. Final requirements are announced on Discord, so ask the user for them rather than guessing.

### Daily progress post

When the day's work is wrapping up, or the user asks, draft one short progress post from that day's `HANDBOOK.md` entries: what we built, what we learned, and which screenshot or clip to attach. Tag **@SarvamAI** and **@SarvamForDevs**, because posts need both to count. Claim only what works. Give the draft to the user to post; never post it yourself. Log the link in `HANDBOOK.md` once it is live, so nobody posts the same update twice.

### Sarvam feedback

When an API call behaves unexpectedly, the docs are wrong, or output quality is poor, add it to `SARVAM_FEEDBACK.md`. Detailed product feedback earns community points. Rule out our own bug first, and never include API keys. Remind the user to submit the file's contents before 30 December.

## Building

- Build the smallest version that works end to end, then improve it.
- Don't add features that aren't in the PRD. Suggest them instead.
- Ground anything said about a book in its actual text. Never invent quotes, page numbers or plot points.
- Handle slow and failed API calls visibly in the UI.
- Record setup, run and test commands in `README.md` as soon as they exist.

## Templates

### HANDBOOK.md entry

```markdown
## YYYY-MM-DD HH:MM IST | <name> | <short title>
- **Did:** what changed, and the main files
- **Why:** the reason, or the PRD section
- **Result:** works / partly works / failed, and how it was checked
- **Next:** what is left, or "nothing"
```

### team/<name>.md

```markdown
# <name>

## Working on now
- <task>, with the files or folders it touches

## Done
- YYYY-MM-DD: <what>

## Ideas
- <idea, and why it might help>

## To discuss
- [ ] <question> (for: <name or everyone>)
```

When a discussion is settled, tick it and add the outcome. Move agreed ideas into `PRD.md`.

### DEMO.md

```markdown
# Demo
**Pitch:** <one sentence: who it helps and how>
**Setup:** <commands, test book, accounts>

| Step | What we show | What we say | Sarvam product |
| --- | --- | --- | --- |

**If something fails live:** <backup recording or cached result>
```

### SARVAM_FEEDBACK.md entry

```markdown
## YYYY-MM-DD | <product and model> | <short title>
- **Tried:** <request, with language and input type>
- **Expected / got:** <include the error or request ID>
- **Workaround or suggestion:** <...>
- **Submitted:** no
```

### PRD.md change log

```markdown
| Date | Who | Change | Reason | Solution |
| --- | --- | --- | --- | --- |
```
