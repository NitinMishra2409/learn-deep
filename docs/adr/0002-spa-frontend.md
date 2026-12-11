# Frontend is a single-page app built with React and Vite

The learner UI is a client-rendered single-page app (React, Vite, Tailwind CSS, and CodeMirror 6) built to static assets and served by the existing Node HTTP server, while all content and learner history remain plain files on disk per ADR 0001.

We chose this because an editorial IDE experience—keeping a live 25-minute Session timer running across navigation, splitting the Problem workspace into resizable panes, and editing C++17 code with syntax highlighting—outgrew independent static HTML pages without shared client state.

## Considered options

- **Vanilla HTML and ES modules with zero build step**: preserves zero npm dependencies, but duplicates state across pages, drops live Session timers on navigation, and makes resizable multi-pane workspaces and an embedded C++ editor brittle to maintain.
- **Full-stack meta-framework (Next.js / Remix)**: unnecessary server complexity for a localhost single-learner app that already has a clean plain-file Node API.

## How it fits together

- **Server**: `/api/*` always wins. `/assets/*` and `/favicon.svg` come from `dist/client`. `/gitea/README.md` is unchanged. Any other extension-less GET under the SPA base returns the HTML shell, so client routes (`/`, `/tracks/:trackId`, `/problem?id=...`, `/review`) work on direct load with their query strings. If the build is missing, the SPA routes answer 503 saying to run `npm run build`; nothing else is affected.
- **Rollout (expand–contract)**: the legacy pages `public/index.html` and `public/problem.html` keep serving `/` and `/problem` until the cutover ticket, because their behaviour is covered by existing tests and the learner still needs them. The SPA is therefore mounted under a base path, `/app` (`createServer` option `spaBase`, default `'/app'`). The router reads the base from `<meta name="learn-deep-base">`, which the server fills in when serving the shell, and assets are always at `/assets/`, so the same build works at any base. Cutover is: default `spaBase` to `''`, delete `public/*.html` and their two routes, and set `SPA_BASE = ''` in `e2e/support/fixtures.js`.
- **State**: the server is the source of truth. `GET /api/today` returns `activeSession` (the one unfinished Session or `null`) and the server clock `now`; `POST /api/sessions` and `POST /api/light` answer `409 { error, activeSession }` while a Session is unfinished. The client keeps Session state in a module-level store, so it survives route changes, and recovers from the server after a reload.
- **Tests**: server behaviour is tested with `node:test` over temp fixture copies (`npm test`). The browser is tested with Playwright Chromium against a live temp server (`npm run e2e`, which builds first). Pure client logic such as timer maths is unit-tested under `node:test` too.

## Consequences

- A fresh checkout needs `npm install` and `npm run build` before the SPA is served; `npm run e2e` builds for you. `npm start` serves whatever `dist/client` holds, and `npm run dev` runs Vite with hot reload and proxies `/api` and `/gitea` to `npm start` on port 3000.
- The legacy pages and the SPA both work during rollout, at the cost of two UIs until the cutover ticket removes the old one.
- An unfinished Session blocks new ones until it is finished, even if it was forgotten days ago; finishing records the elapsed minutes.
