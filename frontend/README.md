# Frontend

Vite + React single-page app (PRD 6.3, "the reading room").

```bash
pnpm install
pnpm dev        # http://localhost:3000, expects the backend on http://localhost:8000
pnpm build      # static site in dist/
npx tsc -b      # type check
pnpm lint       # oxlint
```

Set `VITE_API_URL` in `.env.local` if the backend runs elsewhere (see `.env.example`).

Layout: `src/reader` (the reading room), `src/brain` (Book Brain), `src/pages` (Today, Library, You), `src/ui` (room, motion kit, fx), `src/lib` (API clients, sound, local storage).
