# Frontend is a single-page app built with React and Vite

The learner UI is a client-rendered single-page app (React, Vite, Tailwind CSS, and CodeMirror 6) built to static assets and served by the existing Node HTTP server, while all content and learner history remain plain files on disk per ADR 0001.

We chose this because an editorial IDE experience—keeping a live 25-minute Session timer running across navigation, splitting the Problem workspace into resizable panes, and editing C++17 code with syntax highlighting—outgrew independent static HTML pages without shared client state.

## Considered options

- **Vanilla HTML and ES modules with zero build step**: preserves zero npm dependencies, but duplicates state across pages, drops live Session timers on navigation, and makes resizable multi-pane workspaces and an embedded C++ editor brittle to maintain.
- **Full-stack meta-framework (Next.js / Remix)**: unnecessary server complexity for a localhost single-learner app that already has a clean plain-file Node API.
