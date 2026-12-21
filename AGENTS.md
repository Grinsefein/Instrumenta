# Instrumenta (Workdesk) Agent Guide

Instrumenta is an independent repository: do not merge it into a monorepo or move code into Fasti/Horrea. Shared backend files under `server/src/shared/` are vendored byte-identically; see the workspace `AGENTS.md` and `server/README.md`.

## Layout

- Root Vite/React app in `src/`, plus Android apps under `android-apps/`.
- Backend under `server/`:
  - `server/src/main.ts`, `app.ts` — entrypoint and Express app.
  - `server/src/config.ts`, `constants.ts` — env via shared `parseBaseEnv`; identity DB at `$DATA_DIR/db/workdesk.sqlite`.
  - `server/src/store.ts` — JSON workspace store at `data/workspace-store.json`.
  - `server/src/db/database.ts` — shared `SqliteDatabase` + canonical auth tables.
  - `server/src/controllers/` — `bundles`, `docs` controllers.
  - `server/src/middleware/identity.ts` — resolves registered users or isolated demo identity.
  - `server/src/ws/ws-server.ts` — WebSocket server; accepts token via `?token=` query or `Authorization: Bearer` header, rejects invalid token with 401, and remains usable without token until frontend login/SSO exists.
  - `server/src/shared/` — vendored shared contract layer.
  - `server/test/` — `auth.test.ts`, `contract.test.ts`.

## Conventions and compatibility

- Node ≥ 24 native TS stripping: explicit `.ts` imports, erasable syntax only, `npm run typecheck` passes.
- Canonical auth at `/api/v1/auth/*`; `/api/v1/health` and `/api/health`.
- Keep `/api/docs*` and WebSocket usable without a token (demo mode) alongside optional authenticated frontend/Android sessions. Unauthenticated requests use an isolated demo `userEmail` identity and must never be able to impersonate registered users. The web client (`src/lib/auth.ts`) and companion Android apps send `Authorization: Bearer` tokens and pass `?token=` to the WebSocket; stale tokens are cleared with a demo-mode fallback.
- Root scripts: `npm start` runs `node server/src/main.ts`; `npm test` runs `node --test --test-force-exit server/test/*.test.ts`.
- Install dependencies with `npm install --legacy-peer-deps` (pre-existing tiptap peer conflict).
- Run: `npm install --legacy-peer-deps && npm run typecheck && npm test`.
