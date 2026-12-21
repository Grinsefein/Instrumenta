# Instrumenta — Workdesk

Instrumenta is a collaborative workspace app (documents, slides, bundles) with a Vite/React frontend, Android apps and a TypeScript realtime backend.

**Repository independence:** Instrumenta is its own git repository. It is not part of a monorepo and must not be merged with Fasti or Horrea. Shared backend auth/contract files are vendored byte-identically under `server/src/shared/` (see `AGENTS.md` and `server/README.md`).

## Quick start

Requires **Node.js ≥ 24** (native TypeScript type stripping; no build step for the server).

```bash
npm install --legacy-peer-deps   # pre-existing tiptap peer dependency conflict
npm run typecheck
npm test
npm start                        # node server/src/main.ts
```

Key backend endpoints: `GET /api/v1/health`, canonical `/api/v1/auth/*`, existing `/api/docs*` routes and WebSocket collaboration. The web frontend supports optional sign-in/registration (session token stored in the browser and sent as `Authorization: Bearer` on `/api/*` and `?token=` on the WebSocket); the Scripta, Rationes and Demonstratio Android apps can also sign in and store the session token in DataStore. Demo mode without a token remains available; invalid tokens are rejected with 401.

See `server/README.md` for configuration, architecture and the shared backend contract.

## TODO

- **Enrich the template library:** Add more professionally designed Docs, Sheets, Slides, and Forms templates and richer thumbnail previews across all categories (resumes, letters, proposals, budgets, trackers, pitch decks, surveys, and quizzes).
- **Integrate external Drive repository:** Connect the standalone Drive app (separate repository) into this workspace to replace the `Drive — Coming soon` entry in the navigation drawer and app launcher with live cross-app file browsing and folder picking.
- **Forms follow-ups:** File upload questions (with server-side size/MIME validation and private storage), email notifications on new submissions, and embeddable iframe snippet generation.
- **Docs feature gaps:** Document tabs within one file, enhanced pageless mode, Smart Canvas `@`-building blocks (meeting notes, roadmaps, dropdown chips), suggestion/track-changes mode, citations/bibliography, voice typing, and document comparison.
- **Sheets feature gaps:** `QUERY` language, pivot tables, slicers, named filter views, sparklines, sheet/range protection, macros/scripting, and smart fill/data cleanup tools.
- **Slides feature gaps:** Master slide/layout editor, object & transition animations, audience Q&A, live captions, laser pointer, and embedded video/audio playback controls.
