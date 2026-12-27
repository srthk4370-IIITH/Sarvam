# Porting features into the reading room

You are porting PRD features from the old Next.js UI (deleted; read it with `git show 803a555~1:frontend/src/components/<path>`) into the new Vite + React app. The backend and the API clients in `src/lib/api-*.ts` are unchanged and already work. **Port the behaviour, redesign the look.**

## Contract
- Types: `src/features/types.ts` (`FeatureDef`, `FeatureProps`, `Surface`, `Genre`).
- Parts: `src/features/kit.tsx` (Kicker, Block, Card, BookQuote, Outside, Field, Choice, Slider, Empty, useLoad, Loaded, PlayButton, Reveal, Button, ErrorLine, Ink). Motion: `motion/react`. Icons: `lucide-react`. Fx: `@/ui/fx` (Scramble, Count, Ticks, Spark).
- Work **only inside your folder** `src/features/<area>/`. One file per feature (`ClueBoard.tsx`, default export the component taking `FeatureProps`). Your folder's `index.ts` exports `const features: FeatureDef[]`.
- **Do not edit anything outside your folder** (not `lib/`, not `ui/`, not `reader/`, not other features). If an API client function is missing, call it inline in your file with `fetch(\`${API}/...\`)` (import `API` from `@/lib/api`) and note it in your final report.
- Components render **content only**: the host gives the frame (title, close button, scroll). No outer panel, no close button, no fixed positioning.
- Width: the host frame is ~420px wide (desk/command) or full width (brain/you). Design for 420px first; for `brain` surface make it look good wide too.

## Look (the reading room)
- Dark: near-black room, ivory text. Tailwind tokens: `text-ivory`, `text-ivory-2`, `text-ivory-3`, `bg-room-2`, `border-line`, `border-line-2`, `bg-maroon`, `text-maroon-3`, `bg-maroon/10`.
- **Maroon is the one accent and means "yours / now"**: the reader's own guesses, pins, verdicts, stance, the current position. Book content stays neutral ivory. Data series may use ivory tints; never introduce new hues (no blue/green/gold).
- Type: book text and titles `font-serif` (Libre Baskerville); UI `font-sans` (Helvetica Neue); numbers, labels and instrument readouts `font-mono` via the `.readout` class (uppercase, small).
- Motion: things arrive (spring in, stagger 40 ms); use `spring`/`softSpring` from `@/ui/kit`. Subtle. Respect reduced motion (motion/react does by default for transforms).
- Copy: short, warm, plain. No exclamation marks. Empty states say how the thing fills up ("Pin a clue while you read; it waits here.").

## Rules (non-negotiable)
- **Spoiler wall:** always pass `position` to the API. Never show anything past it.
- **Never invent book text, quotes, page numbers or plot points.** Only render what the API returned. Label context that's not from the book with `<Outside/>`.
- Loading and errors must be visible: use `useLoad` + `Loaded`, or `Ink` / `ErrorLine` with retry.
- Do not call Sarvam directly; only our backend (`API`).
- TypeScript strict; no `any` unless unavoidable. No new dependencies.
- Check your work: `cd frontend && npx tsc --noEmit -p tsconfig.app.json 2>&1 | grep "src/features/<area>"` must print nothing. Ignore errors in other folders (other agents are working in parallel). Do not run the dev server, do not run git commands, do not commit.

## Final report
List: each feature (id, PRD id, surface, file), any endpoint you called inline, anything you could not port and why, and any backend behaviour that looked broken (with the request).
