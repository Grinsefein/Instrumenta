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

Key backend endpoints: `GET /api/v1/health`, canonical `/api/v1/auth/*`, existing `/api/docs*` routes and WebSocket collaboration (token optional via `?token=` or `Authorization: Bearer` until frontend login/SSO exists; invalid tokens are rejected with 401).

See `server/README.md` for configuration, architecture and the shared backend contract.
