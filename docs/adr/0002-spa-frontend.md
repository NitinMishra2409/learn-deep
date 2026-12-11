# The learner UI is a React single-page app served by the existing Node server

The learner interface ("Editorial IDE") is a client-rendered single-page app: React 19, Vite, Tailwind CSS v4 (semantic colour tokens as CSS custom properties for Warm Obsidian dark and Warm Paper light), lucide-react, and later CodeMirror 6. It is plain JavaScript/JSX, like the rest of the repo. Source is in `client/`; `npm run build` writes `dist/client/` (not committed), and `src/server.js` serves it. There is still one process on `127.0.0.1`: no separate frontend server in production, no database, and content and learner records stay plain files (ADR 0001). The server only gains static serving and a few read-model fields.

We chose this over more server-rendered pages because the redesign needs state that outlives navigation (the Session timer, an autosaving Attempt notebook, split panes, a command palette, a slide-over Ask drawer), and the old pair of inline-script HTML pages could not share it. We chose Vite and React for the ecosystem (CodeMirror 6 bindings, routing) and Tailwind with role-named tokens so a theme is only a set of variable values.

## How it fits together

- **Server**: `/api/*` always wins. `/assets/*` and `/favicon.svg` come from `dist/client`. `/gitea/README.md` is unchanged. Any other extension-less GET under the SPA base returns the HTML shell, so client routes (`/`, `/tracks/:trackId`, `/problem?id=...`, `/review`) work on direct load with their query strings. If the build is missing, the SPA routes answer 503 saying to run `npm run build`; nothing else is affected.
- **Rollout (expand–contract)**: the legacy pages `public/index.html` and `public/problem.html` keep serving `/` and `/problem` until the cutover ticket, because their behaviour is covered by existing tests and the learner still needs them. The SPA is therefore mounted under a base path, `/app` (`createServer` option `spaBase`, default `'/app'`). The router reads the base from `<meta name="learn-deep-base">`, which the server fills in when serving the shell, and assets are always at `/assets/`, so the same build works at any base. Cutover is: default `spaBase` to `''`, delete `public/*.html` and their two routes, and set `SPA_BASE = ''` in `e2e/support/fixtures.js`.
- **State**: the server is the source of truth. `GET /api/today` returns `activeSession` (the one unfinished Session or `null`) and the server clock `now`; `POST /api/sessions` and `POST /api/light` answer `409 { error, activeSession }` while a Session is unfinished. The client keeps Session state in a module-level store, so it survives route changes, and recovers from the server after a reload.
- **Tests**: server behaviour is tested with `node:test` over temp fixture copies (`npm test`). The browser is tested with Playwright Chromium against a live temp server (`npm run e2e`, which builds first). Pure client logic such as timer maths is unit-tested under `node:test` too.

## Consequences

- A fresh checkout needs `npm install` and `npm run build` before the SPA is served; `npm run e2e` builds for you. `npm start` serves whatever `dist/client` holds, and `npm run dev` runs Vite with hot reload and proxies `/api` and `/gitea` to `npm start` on port 3000.
- The legacy pages and the SPA both work during rollout, at the cost of two UIs until the cutover ticket removes the old one.
- An unfinished Session blocks new ones until it is finished, even if it was forgotten days ago; finishing records the elapsed minutes.
