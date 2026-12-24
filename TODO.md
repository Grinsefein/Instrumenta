Below is the entire roadmap sliced into **18 sequential, copy-paste-ready AI Execution Chunks**.

Every chunk is scoped to fit comfortably inside a single Coding AI context window (`1–3 hours` of agent work per chunk), preserves all hard workspace rules from `instrumenta-current-outline.md`, and ends with explicit verification gates so the codebase stays green after every single step.

---

## Global Preamble (Paste Into Every Coding AI Session)

**WORKDESK / INSTRUMENTA HARD RULES (ALWAYS ENFORCE):**
- [ ] 1. Operate **only** inside `Instrumenta/`. Never modify `Fasti/` or `Horrea/` and never create a root monorepo.
- [ ] 2. **Shared backend contract:** `server/src/shared/*.ts`, `contract.manifest.json`, and `server/test/contract.test.ts` must remain **byte-identical across all 3 repos**. Do **not** modify `server/src/shared/*` unless a task explicitly requires it and you report the exact files changed so they can be mirrored.
- [ ] 3. **Node ≥ 24 native TS stripping in `server/`:** Use explicit `.ts` import extensions and **erasable TS syntax only** (NO `enum`, NO `namespace`, NO constructor `private/public` parameter properties). No server build step.
- [ ] 4. **Preserve existing endpoints & auth contract:** Keep `/api/v1/auth/*`, `/api/v1/health`, `/api/health`, `/api/docs*`, `/api/forms*`, `WS /ws/docs/:id`, `sso: { enabled: false, providers: [] }`, and isolated demo mode behavior.
- [ ] 5. Install dependencies only with `npm install --legacy-peer-deps`.
- [ ] 6. **No dead stubs:** Every visible menu item/button you touch must either perform its exact real behavior or be intentionally hidden behind a feature flag.
- [ ] 7. After completing the chunk, run **all** checks and report results:
  `npm run typecheck && npm test && npx tsx --test src/lib/**/*.test.ts && npm run build`

---

## Dependency Order Overview

* **Phase 0 (Chunk 0.1):** Test script wiring & `data/` git hygiene
* **Phase 1 (Chunks 1.1 – 1.3):** P0 Backend trust, SQLite migration (kills lag), ACLs, security
* **Phase 2 (Chunks 2.1 – 2.2):** P1/P2 Folders (`Move`), server search, real sharing & activity log
* **Phase 3 (Chunks 3.1 – 3.2):** P5 Unified `EditorShell` menus/command palette, lag-free awareness & offline PWA
* **Phase 4 (Chunks 4.1 – 4.2):** Forms perfection (all 11 types, dual-plane publishing, quiz security, branching stack, sheet link)
* **Phase 5 (Chunks 5.1 – 5.3):** Docs perfection (incremental pagination + pageless, suggesting mode, tabs, ruler/tools)
* **Phase 6 (Chunks 6.1 – 6.3):** Sheets perfection (Canvas 60fps grid, stable row/col CRDT, Worker formula compiler, pivots/filter views)
* **Phase 7 (Chunks 7.1 – 7.3):** Slides perfection (OBB drag/rotate, Master/Layout inheritance, connectors, animations, Presenter View + Q&A)
* **Phase 8 (Chunks 8.1 – 8.2):** Metric fonts, headless PDF/OOXML fidelity, sandboxed macros & full Playwright E2E

---

## Phase 0 — Hygiene & Unified Verification Gate

### Chunk 0.1 — Unified Test Gate, Git Data Hygiene & Bundle Guardrails
* **Scope:** `package.json`, `.gitignore`, `scripts/test.sh`, `server/src/main.ts`
* **Prompt for Coding AI:**
Fix repository hygiene and test unification without altering app behavior:
- [x] 1. Separate tracked seed/demo state from live mutable runtime data: ensure `data/db/*.sqlite*` (`-wal`, `-shm`) and live runtime `data/workspace-store.json` mutations are gitignored (keep a static seed/fixture template path if needed on first boot when `data/` is empty).
- [x] 2. Add `"test:client": "npx tsx --test src/lib/**/*.test.ts"` and `"test:all": "npm run typecheck && npm test && npm run test:client && npm run build"` to `package.json`.
- [x] 3. Ensure `scripts/test.sh` calls these consistently and exits non-zero on any failure.
- [x] 4. Add strict ESLint (or Biome) config in warn/error mode that catches unused vars, React hooks dependency bugs, and non-erasable TS syntax in `server/src/`.
- [x] 5. Verify `npm run test:all` passes cleanly.

---

## Phase 1 — P0 Backend Foundation (Eliminate Event-Loop Lag & Permission Leaks)

### Chunk 1.1 — Extract Inline Seed Data + Fail-Loud Store Versioning
* **Scope:** `server/src/store.ts`, new `server/src/seeds/templates.seed.ts`, `server/test/`
* **Prompt for Coding AI:**
Refactor `server/src/store.ts` (`3,223` lines) to separate seed fixtures from persistence logic and eliminate silent data-loss on corrupt JSON:
- [x] 1. Extract all inline seed documents, template definitions, and sample sheet/slide/form data into `server/src/seeds/templates.seed.ts` (pure erasable TS, `.ts` imports).
- [x] 2. Add `schemaVersion: number` to the store state.
- [x] 3. If `workspace-store.json` exists on startup and fails `JSON.parse` or schema validation, **do NOT silently overwrite it with an empty store**: copy the corrupt file to `workspace-store.corrupt.<timestamp>.json` and throw a clear fatal error (unless `ALLOW_CORRUPT_STORE_RESET=1` is explicitly set).
- [x] 4. Before overwriting `workspace-store.json`, retain a rolling `workspace-store.bak.json` backup.
- [x] 5. Write unit tests in `server/test/store.test.ts` verifying corrupt-file fail-loud behavior and seed extraction.

### Chunk 1.2 — Migrate `WorkspaceStore` to SQLite Incremental WAL + WS Room Eviction
* **Scope:** `server/src/db/database.ts`, `server/src/store.ts`, `server/src/ws/ws-server.ts`, `server/test/`
* **Why this kills lag:** Eliminates the 150ms whole-DB `JSON.stringify` stall on the Node event loop and fixes the WS room memory leak.
* **Prompt for Coding AI:**
Replace whole-file `workspace-store.json` persistence with incremental SQLite tables inside `server/src/db/database.ts` (`data/db/workdesk.sqlite`), preserving the `WorkspaceStore` public interface used by controllers and `ws-server.ts`:
- [x] 1. Create SQLite tables: `documents`, `doc_yjs_updates (id INTEGER PK, doc_id, update_blob BLOB, seq, created_at)`, `doc_snapshots`, `doc_versions (id, doc_id, name, snapshot_blob BLOB, contributors_json, created_by, created_at)`, `doc_comments`, `forms_meta`, `form_versions`, `form_responses`, `form_sheet_links`.
- [x] 2. On startup, if `workspace-store.json` exists and the `documents` table is empty, run an idempotent one-time migration into SQLite and rename the legacy JSON file to `.migrated.json`.
- [x] 3. Append Yjs deltas directly via prepared `INSERT` statements (no full-DB serialization). Compact updates into `doc_snapshots` every 200 updates per doc inside an atomic SQLite transaction, keeping up to 40 version checkpoints (grouping consecutive edits by same author within 10 minutes unless explicitly named).
- [x] 4. In `server/src/ws/ws-server.ts`: implement **LRU / idle eviction** for rooms with `0` connected sockets (flush snapshot, call `ydoc.destroy()`, and evict from memory map after 60s idle).
- [x] 5. Write tests covering migration, compaction, version checkpointing, and room eviction.

### Chunk 1.3 — Private-by-Default ACLs, Security Restrictions, Headers & Bundle Gate
* **Scope:** `server/src/store.ts`, `server/src/middleware/identity.ts`, `server/src/controllers/*`, `server/src/ws/ws-server.ts`, `server/src/app.ts`, `src/hooks/useDocSession.ts`
* **Prompt for Coding AI:**
Enforce real private-by-default permissions and close security gaps across REST, WebSocket, and client session state:
- [x] 1. Fix `getRoleForUser` in `server/src/store.ts` / `identity.ts` so non-owners without an explicit grant, link permission, or demo exemption default to `'none'` instead of `'editor'`. Support an env flag `WORKDESK_DEMO_SEED_PUBLIC=true` only for explicitly marked sample/demo docs (`isPublicDemo: true`), never for user-created private docs.
- [x] 2. Fix `useDocSession.ts` so it never optimistically assigns `'editor'` before server metadata arrives (use `'loading'`/`'viewer'` until confirmed).
- [x] 3. Enforce role checks (`viewer | commenter | editor | owner`) on **every** endpoint: doc list filtering, `GET /api/docs/:id`, version preview/list/restore, comments read/create/resolve, export, and WS sync/write gates.
- [x] 4. Add `securityRestrictions: { disableViewerDownloadPrintCopy: boolean }` on `DocMeta`, editable by `owner/editor` and enforced on export/copy endpoints and client UI.
- [x] 5. In `server/src/app.ts`: add strict security headers (`CSP`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options`), auth endpoint rate limiting, and gate/cache `bundles.controller.ts` behind `ENABLE_ANDROID_BUNDLES=1` (excluding `build/`, `.gradle/`, and caching zip output).
- [x] 6. Add a full **permission-matrix test suite** (`server/test/permissions.test.ts`) testing `none`, `viewer`, `commenter`, `editor`, `owner`, `demo`, and `disableViewerDownloadPrintCopy` across all REST + WS operations.

---

## Phase 2 — P1/P2 Virtual File System (Folders), Search & Enterprise Sharing

### Chunk 2.1 — Native Folder Hierarchy, `Move` Modal, Trash Policy & Server Search
* **Scope:** `server/src/db/database.ts`, `server/src/controllers/docs.controller.ts`, `src/pages/HomeHub.tsx`, `src/components/`
* **Prompt for Coding AI:**
Implement a full Virtual File System (folders, shortcuts, trash, and server-side search) so `HomeHub` and the `Move` menu item work end-to-end:
- [x] 1. Add `folders (id, name, parent_id, owner_id, trashed_at, created_at, updated_at)` and add `folder_id`, `trashed_at`, `starred_by_json` (per-user stars instead of global star!) to `documents`.
- [x] 2. Implement CRUD endpoints for folders + `POST /api/docs/:id/move` and `POST /api/folders/:id/move` with **atomic descendant-cycle prevention** (cannot move a folder into itself or a child).
- [x] 3. Implement `GET /api/workspace/items` with server-side pagination (`cursor`, `limit`), sorting, and search parser supporting `owner:`, `type:docs|sheets|slides|forms|folder`, `is:starred`, `in:trash`, and text matching on title + extracted plain-text preview (indexed on snapshot compaction).
- [x] 4. In `HomeHub.tsx`: replace client-side fetch-all filtering with debounced server search; replace the `"Drive Coming soon"` nav stub with real Folder tree navigation & breadcrumbs; implement `Trash` context actions (`Restore`, `Delete forever` with confirm modal) and prevent editing trashed docs.
- [x] 5. Build a reusable `<MoveToFolderModal />` wired to both `HomeHub` context menu and the editor header `Move` icon / `File -> Move`.

### Chunk 2.2 — Real Link Sharing, Collaborator Invites, Ownership Transfer & Audit Log
* **Scope:** `server/src/db/database.ts`, `server/src/controllers/docs.controller.ts`, `src/components/ShareDialog.tsx`, `src/lib/i18n.tsx`
* **Prompt for Coding AI:**
Replace cosmetic sharing and hardcoded `ShareDialog` strings with enterprise link controls, invites, and an activity log:
- [x] 1. Add `linkAccess: { scope: 'restricted' | 'anyone_with_link', role: 'viewer' | 'commenter' | 'editor', expiresAt?: number }` to documents, plus `pending_invites (id, doc_id, email, role, invited_by, created_at)` (auto-claimed when an account with that email signs up/logs in) and `doc_activity_log (id, doc_id, actor_id, action, details_json, created_at)`.
- [x] 2. Implement endpoints for link access updates, invite creation/revocation, ownership transfer (`owner` -> another collaborator, downgrading previous owner to `editor`), and `GET /api/docs/:id/activity`.
- [x] 3. Refactor `ShareDialog.tsx`:
  - Remove **all** hardcoded English strings and route every label through `src/lib/i18n.tsx` (`de/en/es/fr`).
  - Make `"Copy link"` copy the real canonical URL (with clipboard fallback + toast confirmation).
  - Support switching General Access (`Restricted` vs `Anyone with link` + role dropdown + optional expiration date), collaborator role dropdowns (`Viewer / Commenter / Editor / Transfer ownership / Remove`), and the `Security restrictions` gear icon (`disableViewerDownloadPrintCopy`).
- [x] 4. Add a `Details & Activity` modal accessible from `File -> Details` showing owner, folder path, created/modified timestamps, and chronological activity feed.

---

## Phase 3 — P5 Unified `EditorShell`, Command Palette & Lag-Free Awareness

### Chunk 3.1 — Unify `ActionRegistry`, Menubar, Hover-Safe Submenus & Global Command Palette
* **Scope:** `src/components/EditorShell.tsx`, new `src/lib/actions/ActionRegistry.ts`, remove duplicated `build*Menus` + 3 command palettes + redundant `*MenuDialogs.tsx`
* **Prompt for Coding AI:**
Consolidate the triplicated menu systems (`buildDocsMenus`, `buildSheetsMenus`, `buildSlidesMenus`), 3 `*MenuDialogs.tsx`, and 3 separate command palettes into a single Google-grade `ActionRegistry` + menu bar inside `EditorShell.tsx`:
- [x] 1. Create a typed `ActionRegistry` where each action specifies `{ id, menuPath, labelKey, shortcut, icon, isVisible(ctx), isEnabled(ctx), disabledReason(ctx), isChecked(ctx), run(ctx) }`.
- [x] 2. Register all shared actions once in `EditorShell`: `File` (`New`, `Open`, `Make a copy` with optional `"Copy comments"` checkbox, `Move`, `Rename`, `Share`, `Publish to web`, `Download` submenu, `Available offline`, `Version history` + `Name current version`, `Details`, `Security restrictions`, `Move to trash`, `Print`), `Edit` (`Undo`, `Redo`, `Cut`, `Copy`, `Paste`, `Paste without formatting`, `Find & Replace`), `View` (`Comments`, `Fullscreen`), `Help` (`Search menus`, `Keyboard shortcuts`).
- [x] 3. Upgrade the MenuBar UI to Google Workspace UX parity:
  - Implement **hover-intent / triangular safe-zone delay (~150ms)** on submenus so moving the pointer diagonally into a submenu never closes it early.
  - Full keyboard navigation (`Alt+F` / arrow keys `↑/↓/←/→`, `Enter`, `Esc`) + focus trap on dialogs + **return focus to the active editor surface when menus/dialogs close**.
  - Role-aware hiding/disabling (`viewer` cannot mutate; `Sicherheitsbeschränkungen` disables Download/Copy/Print for viewers).
- [x] 4. Replace the 3 duplicate command palettes with one universal `Ctrl+K` / `Alt+/` fuzzy-search Command Palette in `EditorShell` querying `ActionRegistry`, showing disabled reasons and OS-accurate shortcut badges (`⌘` vs `Ctrl+`).
- [x] 5. Audit every menu item left in Docs, Sheets, Slides, and Forms: remove or implement any stub so 100% of visible menu items execute real behavior.

### Chunk 3.2 — Zero-Re-Render Presence/Cursors, Jump-to-Collaborator, Anchored Comments & Offline PWA
* **Scope:** `src/hooks/useDocSession.ts`, `src/lib/crdt/workspaceDoc.ts`, `src/components/EditorShell.tsx`, `src/components/CommentsPanel.tsx`, `public/sw.js` / `vite.config.ts`
* **Prompt for Coding AI:**
Eliminate awareness-induced React re-renders, make comment anchors resilient to concurrent edits, and complete the offline PWA shell:
- [x] 1. **Decouple Yjs Awareness from React Context:** Expose awareness cursor/selection/pointer streams via an external subscription (`useSyncExternalStore` or direct emitter) so mouse/cursor broadcasts never re-render `EditorShell`, toolbars, or menus—only the tiny `<PresenceAvatars />` and cursor overlay layers update.
- [x] 2. **Presence Avatars UX:** Deduplicate multi-tab self connections, cap at 4 avatars + `+N` popover, and make clicking any collaborator avatar **scroll/jump the viewport** to their active Docs cursor, Sheets cell/tab, or Slides slide.
- [x] 3. **Sync Pill & Offline Drawer:** Show 4 exact states in `EditorShell` header (`Saving…`, `Saved`, `Saved offline (N pending)`, `Reconnecting…`) with an interactive Sync Status popover showing pending IndexedDB deltas and manual retry.
- [x] 4. **Edit-Resilient Comment Anchors & `@mentions`:** Store Docs anchors as Yjs `RelativePosition` (start/end), Sheets anchors as `(sheetId, rowId, colId)`, Slides anchors as `(slideId, elementId)`. Add `@`-mention autocomplete querying workspace users + server-stored in-app notifications bell in `HomeHub` & `EditorShell`.
- [x] 5. **PWA App Shell:** Add `manifest.webmanifest` and a Service Worker caching static app shell, WASM/worker chunks, and fonts so reloading `/docs/:id` offline boots into IndexedDB cleanly.

---

## Phase 4 — Forms Enterprise Parity

### Chunk 4.1 — Forms Unified Chrome, 11 Question Types, Theme Palette & Dual-Plane Publishing
* **Scope:** `src/pages/FormsEditor.tsx`, `src/lib/forms/engine.ts`, `server/src/controllers/forms.controller.ts`
* **Prompt for Coding AI:**
Upgrade `FormsEditor.tsx` to Google Forms enterprise parity and connect it to `EditorShell`:
- [x] 1. Mount `FormsEditor` inside `EditorShell` preserving the 3 centered tabs (`Questions | Responses (N) | Settings`), Undo/Redo (via Yjs), Preview (`👁`), Copy Responder Link (`🔗` with `Shorten URL` toggle & working short-slug route `/f/:slug`), Share (split **`Editors`** vs **`Responders`** access control!), and `Published` state pill (`Publish options` modal: Accepting responses toggle + custom closed message, close at specific date/time, close after N responses, Unpublish).
- [x] 2. **Dual-Plane Compilation:** Keep editing inside Yjs draft, and compile an immutable `PublishedFormSnapshot` (`form_versions`) on Publish/Update so live respondents are isolated from half-typed draft edits.
- [x] 3. **Design Sidebar:** Independent font family + size for `Header`, `Question`, `Text`; header image upload/crop + automatic dominant color extraction suggesting Theme Accent Swatches + 4 auto-computed Background Tint shades.
- [x] 4. **All 11 Question Types + Editor Rail:** Floating vertical rail tracking the active card (`Add Question`, `Import Questions` from another form, `Add Title/Desc`, `Add Image`, `Add Video`, `Add Section`); support drag-reorder of questions & sections, `+ "Other"` option on Multiple Choice, per-option images, `Linear Scale`, `Rating` (Stars/Hearts/Thumbs), `MC/Checkbox Grid` (one per row/column), `Date`/`Time`/`Duration`, `File Upload` question settings (allowed types, max count, max size), and `Response Validation` (number/text/length/regex + custom error text).
- [x] 5. Implement `More (⋮)` actions: `Get pre-filled link` (interactive builder generating `?entry.<qId>=...`), `Embed HTML` (width/height + `<iframe>` copy), `Keyboard shortcuts`, `Make a copy`, `Print`.

### Chunk 4.2 — Forms Respondent Security, Branching History Pruning, Quiz Grading & Live Sheet Link
* **Scope:** `src/pages/FormRespondentView.tsx`, `src/pages/FormsEditor.tsx` (Responses/Settings), `server/src/controllers/forms.controller.ts`
* **Prompt for Coding AI:**
Harden `FormRespondentView.tsx` and `forms.controller.ts` to close quiz/upload security gaps and perfect branching & response views:
- [x] 1. **Zero Quiz Answer Leakage:** Verify `/api/forms/:id/public` strips `correctAnswers`, `points`, and `feedback` completely. Perform grading strictly server-side (`immediate` vs `manual review` release), returning only allowed breakdown flags (`missedQuestions`, `correctAnswers`, `pointValues`).
- [x] 2. **Conditional Branching Stack & Stale Answer Pruning:** Maintain the respondent's active section path `[s0, s2, ...]`. If the user hits Back, changes an answer, and takes a different branch, **automatically prune answers from orphaned sections** before validating `required` fields and submitting. Add editor DFS cycle/unreachable-section warnings.
- [x] 3. **Limits, Privacy & File Uploads:** Enforce `Max 1 response` via atomic Postgres/SQLite `UNIQUE(form_id, user_id)` (with edit-after-submit support when enabled) and `Max N responses` via atomic `UPDATE ... WHERE response_count < max_responses`. Implement **`Disable autosave for all respondents`** kiosk toggle bypassing local/server draft saving. Implement private File Upload endpoints (streamed to disk/object store with MIME magic-byte inspection, strict size enforcement, and `Content-Disposition: attachment` download headers).
- [x] 4. **Responses Tab (`Antworten`):** Implement all 3 subtabs (`Summary` with charts & frequently-missed quiz metrics, `Question` with inline manual point/feedback override + Save, `Individual` with prev/next pager, print, delete, and individual grade release notification).
- [x] 5. **Stable Form -> Sheet Link:** Store persistent `Map<questionId, sheetColId>` so reordering/renaming form questions appends/updates the exact right column in the linked Sheet via the server Yjs room.

---

## Phase 5 — Docs Parity & 60fps Pagination Engine

### Chunk 5.1 — Incremental `rAF` Pagination Engine (`applyDomPagination.ts`) + Pageless Mode
* **Scope:** `src/lib/docs/applyDomPagination.ts`, `src/pages/DocsEditor.tsx`, `src/lib/docs/print.css`
* **Prompt for Coding AI:**
Eliminate keystroke lag in `applyDomPagination.ts` (`601` lines) and bring Page Setup + Print/PDF output to exact Google Docs parity:
- [x] 1. **Incremental Dirty-Block Pagination:** Replace full-document layout recalculations with a `requestAnimationFrame`-batched two-phase pass (`measure reads` first, `spacer/page-break writes` second—never interleaved). Cache block heights/page indices and start re-paginating only from the edited block forward, stopping early once break boundaries match the prior pass.
- [x] 2. **Pagination Rules:** Support `keepWithNext` (headings stay with following paragraph), widow/orphan prevention (min 2 lines at page boundaries), repeating table header rows (`<thead>`) when tables split across pages, and an **oscillation cycle guard** for footnote heights pushing their own anchors to the next page.
- [x] 3. **Page Setup (`Seiteneinrichtung`):** Dual tabs **`Pages`** (Portrait/Landscape, A4/Letter/Legal/A3/A5, Top/Bottom/Left/Right margins, Page color, `Set as default`) vs **`Pageless`** (continuous vertical flow, text width Narrow/Medium/Wide, horizontally scrollable wide tables, background color).
- [x] 4. Ensure `@media print` and PDF export share the exact rendered page geometry and margins without extra blank pages.
- [x] 5. Add regression unit/Playwright geometry tests covering 20-page docs, split tables, and pageless switching.

### Chunk 5.2 — Docs Suggesting Mode (`Vorschläge`), Document Tabs (`Dokumenttabs`) & Compare Docs
* **Scope:** `src/pages/DocsEditor.tsx`, new TipTap marks/extensions in `src/components/docs/`
* **Prompt for Coding AI:**
Implement inline collaborative Suggesting Mode (`Vorschläge`), Document Tabs, and Compare Documents in `DocsEditor.tsx`:
- [ ] 1. **Mode Switcher (`Editing | Suggesting | Viewing`):** `commenter` role defaults to `Suggesting` (locked out of `Editing`); `viewer` locks to `Viewing`.
- [ ] 2. **Inline Suggestion Marks (CRDT-Safe):** Store suggestions as inline TipTap/ProseMirror marks (`suggestion: { id, type: 'insert' | 'delete' | 'format', authorId, authorName, createdAt }`) synced via Yjs:
  - Typing in Suggesting mode adds text with an `insert` mark (green underline).
  - Backspace/Delete over permanent text applies a `delete` mark (strikethrough) without deleting the chars; deleting your *own* uncommitted `insert` suggestion removes it directly.
  - Floating suggestion review card + `Tools -> Review suggested edits` modal with Accept / Reject / Accept All / Reject All (atomically unwrapping or removing marked ranges cleanly).
- [ ] 3. **Document Tabs (`Dokumenttabs`):** Refactor Yjs root doc structure to `tabs: Y.Array<Tab>` (backward-compatible auto-migration for single-body legacy docs!) with left sidebar showing nested Tabs (`Add tab`, `Add subtab`, `Rename`, `Duplicate`, `Delete`) + live `H1–H6` Document Outline below active tab.
- [ ] 4. **Compare Documents (`Tools -> Compare documents`):** Pick a target Doc, diff normalized text/structure via Myers diff, and create a new Doc with all differences materialized as Suggesting Mode `insert`/`delete` marks!

### Chunk 5.3 — Docs Rich Editing Tools Perfection (`Format`, `Einfügen`, `Tools`)
* **Scope:** `src/pages/DocsEditor.tsx`, `src/components/docs/`, `src/lib/export/exporters.ts`
* **Prompt for Coding AI:**
Complete and polish every remaining Google Docs toolbar control, ruler feature, and menu tool:
- [ ] 1. **Toolbar Precision:** Implement **mixed-selection display** (blank font size & un-pressed toggles when selection mixes styles); **Paint Format (`Format übertragen`)** with single-click apply-once AND **double-click sticky lock** until `Esc`; **Paragraph Style dropdown** with live preview + `Update 'Heading N' to match`; **Split list chevrons** (`• ◦ ▪`, `1. a. i.`, Checklist strikethrough).
- [ ] 2. **Interactive Horizontal Ruler:** Left Indent, First-Line Indent (independent hanging indents!), Right Indent, and click-to-place Left/Center/Right **Tab Stops**.
- [ ] 3. **Non-Blocking Floating `Find & Replace` (`Ctrl+H`):** Match case, Regex, Match diacritics, live `"3 of 17"` counter, `Prev/Next/Replace/Replace all`.
- [ ] 4. **View & Insert Completeness:** `Non-printing characters` toggle (`¶ · → ↵`); interactive `Table` hover `+` row/col insert bars & column drag-resizing; `Image` floating wrap/crop/options bar; `Footnotes` (`Ctrl+Alt+F` jumping to bottom footnote section with auto-renumbering); `Equation` inline KaTeX editor + symbol bar; `Watermark` sidebar (text/image diagonal behind pages); `Headers & Footers` (`Different first page`, `Different odd & even`); `Section breaks` (Next page & Continuous for 1/2/3-column sections); `Bookmarks`; auto-updating `Table of Contents`; `Smart Chips` (`@` trigger) & inline `Dropdown` pills.
- [ ] 5. **Tools & OOXML Export:** Live `Word count` floating bottom-left HUD (`Ctrl+Shift+C`); `Line numbers`; `Citations` (`citeproc-js` / BibTeX-CSL); `Translate document` (copy); `Preferences` (smart quotes & text substitutions table); update `.docx` export in `exporters.ts` to emit tracked changes (`<w:ins>`/`<w:del>`), footnotes, headers/footers, and comments cleanly.

---

## Phase 6 — Sheets 60fps Virtual Canvas Grid & Compiler

### Chunk 6.1 — High-FPS Virtualized `<canvas>` Grid, Frozen Panes, AutoFill & Editing Overlay
* **Scope:** `src/pages/SheetsEditor.tsx`, new `src/components/sheets/SheetCanvasGrid.tsx`
* **Prompt for Coding AI:**
Replace the non-virtualized DOM grid in `SheetsEditor.tsx` with a 60fps `<canvas>` virtualized grid matching Google Sheets interaction fidelity:
- [ ] 1. **Canvas Viewport Renderer (`SheetCanvasGrid.tsx`):**
  - Scale backing store by `window.devicePixelRatio` with `+0.5px` crisp gridlines.
  - Virtualize visible `[startRow..endRow]` / `[startCol..endCol]` via prefix-sum / Fenwick tree lookup over custom row heights and column widths (`O(log N)`).
  - Render 4 clipped quadrants to support **Frozen Rows & Columns (`Fixieren`)** plus draggable freeze-line divider bars on top-left headers!
  - Render text `Overflow` (scanning empty neighbor cells), `Wrap` (auto-expanding row height), `Clip`, text rotation (`±45°`, `±90°`, vertical), borders, merged cells, checkboxes, colored dropdown chips, comment/note corner triangles, and crosshatched protected ranges.
- [ ] 2. **Floating Active Cell Editor Overlay:** Double-clicking, pressing `F2`, or typing mounts a single positioned DOM `<div contenteditable>` editor over the active cell (and syncs bidirectionally with the `fx` Formula Bar). Typing `=` enters **Formula Pointing Mode** (clicking/arrow-keying cells inserts refs and draws colored dashed highlights around referenced ranges on canvas) + function autocomplete popup.
- [ ] 3. **Headers & AutoFill Handle:** Double-clicking a column/row resize border auto-fits width/height to content; resizing while multi-selected resizes all selected columns/rows uniformly. Dragging the bottom-right blue **AutoFill Handle** (or double-clicking to fill down to match adjacent column) extrapolates numeric/date/month patterns and translates relative formula refs while preserving `$A$1` locks!
- [ ] 4. **Status Bar:** Live bottom-right `Sum / Avg / Min / Max / Count` switcher computed asynchronously for multi-cell numeric selections.

### Chunk 6.2 — Structural Row/Column CRDT Model & Sparse Layered Styles
* **Scope:** `src/lib/crdt/workspaceDoc.ts` (Sheets schema), `src/pages/SheetsEditor.tsx`, `src/lib/sheets/formulaEngine.ts`
* **Prompt for Coding AI:**
Eliminate `"A1"` coordinate corruption during concurrent edits and memory bloat from full-column formatting:
- [ ] 1. Represent each sheet tab's structure using **ordered CRDT lists of stable `rowId` and `colId` strings** (`Y.Array<string>` / fractional keys) and store cells sparsely as `Y.Map` keyed by `${rowId}:${colId}` (supporting backward-compatible auto-migration for legacy `"A1"` sheets on first load).
- [ ] 2. Store formulas internally referencing `rowId`/`colId` tokens (preserving `$` absolute markers) and decompile dynamically to display `"A1"` notation based on current list positions—so concurrent row/col insertions, deletions, or sorts never break formula targets.
- [ ] 3. Implement **layered sparse style resolution** (`SheetDefault < AlternatingColorBands < ColStyle < RowStyle < CellStyle < ConditionalFormatting`) so styling an entire column or applying alternating colors takes $O(1)$ storage instead of creating thousands of cell entries.

### Chunk 6.3 — Web Worker Formula Compiler, Locale/Iterative Calc, Pivot Tables & Filter Views
* **Scope:** `src/lib/sheets/formulaEngine.ts`, new `src/lib/sheets/formulaWorker.ts`, `src/pages/SheetsEditor.tsx`, `server/src/ws/ws-server.ts`
* **Prompt for Coding AI:**
Upgrade `formulaEngine.ts` (`1,095` lines) into an off-thread Web Worker compiler + add missing Google Sheets data tools:
- [ ] 1. **Web Worker + Interval-Tree Range DAG:** Move evaluation into a Web Worker (`formulaWorker.ts`). Build dependency graph indexing range refs in an Interval Tree, topologically sorting dirty subgraphs (Kahn's algorithm) so diamond dependencies evaluate once, and detecting cycles via Tarjan's SCC.
- [ ] 2. **Spreadsheet Settings (`File -> Settings`):**
  - `Locale` (e.g., `de-DE` vs `en-US` driving decimal `,`/`.` and formula argument separators `;`/`,`) & `Timezone`.
  - `Calculation mode`: `On change` | `Every minute` | `Every hour` (for volatile `NOW()`, `TODAY()`, `RAND()`).
  - `Iterative calculation`: On/Off, `Max iterations`, `Convergence threshold`.
- [ ] 3. **Functions & Dynamic Array Spilling:** Expand from ~19 functions to full standard suite (`SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `COUNTA`, `COUNTBLANK`, `ROUND*`, `SUBTOTAL`, `SUMPRODUCT`, `TEXT*`, `REGEX*`, `DATE/EDATE/EOMONTH/DATEDIF/NETWORKDAYS`, `UNIQUE`, `SORT`, `FILTER`, `ARRAYFORMULA`, `SPARKLINE`, `QUERY` SQL subset) with `#REF!` spill-collision detection and Decimal-safe precision (`decimal.js` or 15-sig-digit rounding) + Excel format pattern renderer (`#,##0.00 €;[Red]-#,##0.00 €`).
- [ ] 4. **Data & Formatting Tools:** All 8 `Paste Special` sub-modes (Values, Formatting, Formula, Conditional Formatting, Data Validation, Transpose, Column widths, All except borders); Conditional Formatting (single color + color scales); `Named Ranges` & `Named Functions`; **Per-User Private Filter Views (`Filteransichten`)** + **Slicers**; **Pivot Table** builder sidebar; **Protected Ranges** enforced inside `ws-server.ts`; `Column stats` histogram sidebar; `Remove duplicates`, `Trim whitespace`, `Split text to columns`; `Notes` vs `Comments`; reactive Chart sidebar bound to live range edits.

---

## Phase 7 — Slides Scene Graph, Master Inheritance & Presenter Pro

### Chunk 7.1 — Non-Laggy Direct Canvas Manipulation, OBB Rotation, Guides & Cached Filmstrip
* **Scope:** `src/pages/SlidesEditor.tsx`, `src/components/slides/`
* **Prompt for Coding AI:**
Make `SlidesEditor.tsx` (`2,475` lines) feel effortless at 60fps and fix geometry edge cases:
- [ ] 1. **Zero-Lag Pointer Drag/Resize/Rotate:** During `pointermove`, update element transforms imperatively (via refs/local overlay transform) and commit to React/Yjs only on `pointerup` (throttling `Live-Zeiger` / awareness broadcasts to 30fps).
- [ ] 2. **Oriented Bounding Box (OBB) Math:** When resizing a rotated shape, project pointer deltas into the shape’s local unrotated space (`-angle`), compute new bounds, and anchor the **opposite corner in world space** so rotated shapes never drift! Support `Shift` (aspect lock / $15^\circ$ snap / axis constrain), marquee selection, and yellow diamond shape-parameter handles (corner radius, arrow head, callout tail).
- [ ] 3. **Snapping & Alignment Guides:** Snap moved/resized shapes within 5px screen space to slide edges/center, sibling edges/centers, persistent ruler `Guides`, and equal-spacing intervals, painting transient red snap guides.
- [ ] 4. **Smart Power-Duplicate (`Ctrl+D`):** Track the delta `(dx, dy)` between a duplicated element and its subsequent drag; pressing `Ctrl+D` again repeats that exact step offset!
- [ ] 5. **Cached Filmstrip & Grid View Thumbnails:** Render left filmstrip & `Rasteransicht` (Grid View) via `requestIdleCallback` offscreen bitmap/SVG snapshots (debounced 250ms per dirty slide) instead of mounting 50 live editors.

### Chunk 7.2 — 3-Tier Master/Layout Inheritance (`Design-Builder`), Smart Connectors & Linked Objects
* **Scope:** `src/pages/SlidesEditor.tsx`, `src/components/slides/`, `src/lib/export/exporters.ts`
* **Prompt for Coding AI:**
Implement Google Slides' theme/master cascading architecture, magnetic connectors, and rich object tools:
- [ ] 1. **3-Tier Cascading Inheritance (`Theme -> Master -> Layout -> Slide`):**
  - Store Theme color tokens (`accent1..6`, `dark1`, `light1`) and font pair (`major/minor`) rather than raw hex where themed.
  - Elements referencing a Layout placeholder (`placeholderId`) store **only overridden properties**; changing a Master background, font, or logo updates all non-overridden slides live.
  - Implement **`Design-Builder`** (`View -> Theme builder` / `Slide -> Edit theme`) + `Apply layout` + `Import slides` (checkbox picker from other decks with `"Keep original theme"` option).
- [ ] 2. **Smart Magnetic Connectors:** Add `Straight`, `Elbow` (orthogonal routing), and `Curved` connectors snapping to connection ports on shape perimeters and re-routing dynamically when connected shapes move.
- [ ] 3. **Object Perfection:** Double-click image `Crop` & **`Crop to shape`** masks; `Text fitting` (`Do not autofit` / `Shrink text on overflow` binary-search scaling / `Resize shape`); `Format options` sidebar (`Size & Rotation`, `Position`, `Drop shadow`, `Reflection`); `Arrange` (`Order`, `Align to slide/selection`, `Distribute H/V`, `Center on page`, `Group/Ungroup` with double-click group edit); `WordArt`; `Smart Diagrams` (Timeline/Hierarchy/Process/Cycle generator); `Linked Charts/Tables` from Sheets (`Update` badge checking source permissions).
- [ ] 4. Upgrade `.pptx` export (`pptxgenjs`) and `.svg`/`.png`/`.jpg` single-slide download + Print Handout previews (`1–9 slides/page`, `with notes`).

### Chunk 7.3 — Animations Sequencer, Transitions, Presenter View & Live Audience Q&A
* **Scope:** `src/pages/SlidesEditor.tsx`, `src/pages/PresentMode.tsx`, `server/src/ws/ws-server.ts`
* **Prompt for Coding AI:**
Complete slide transitions, object animations, and dual-screen Presenter View:
- [ ] 1. **Transitions & Object Animations (`Motion` sidebar):**
  - Slide transitions (`None`, `Dissolve`, `Fade`, `Slide from right/left`, `Flip`, `Cube`, `Gallery`) with speed slider + `Apply to all slides`.
  - Object animation queue (`Appear`, `Disappear`, `Fade in/out`, `Fly in/out`, `Zoom in/out`, `Spin`) with triggers (`On click`, `With previous`, `After previous`), speed, and **`By paragraph` (`Absatzweise`)** sub-step expansion!
- [ ] 2. **Slideshow Runtime (`PresentMode.tsx`):** Skip slides marked `Skip slide`; step cleanly through animations & transitions via Space/Arrows/Click; `B`/`W` screen blackout; `L` fading Laser Pointer; `N + Enter` jump-to-slide; floating bottom-left hover bar.
- [ ] 3. **Synchronized Presenter View (`Vortragenden-Ansicht`) & Q&A:** Sync main slideshow & presenter console via `BroadcastChannel` (and optional WS session ID for remote casting) with elapsed timer (`Pause/Reset`), Current/Next slide previews, scalable Speaker Notes, and **Audience Q&A (`F&A-Verlauf`)** where audience URL `/present/:id/qa` lets viewers submit & upvote questions live!
- [ ] 4. Add collaborative **`Live-Zeiger` (Live Pointers)** toggle in edit mode (`View -> Live pointers`) rendering fading collaborator cursor pointers across the canvas.

---

## Phase 8 — High-Fidelity Office Interop, Sandboxed Scripting & Full E2E

### Chunk 8.1 — Metric-Compatible Fonts, Headless PDF Pipeline & OOXML Round-Trip Suite
* **Scope:** `Dockerfile` / `server/src/controllers/export.controller.ts` (new), `src/lib/export/exporters.ts`, `public/fonts/`
* **Prompt for Coding AI:**
Guarantee pixel-accurate self-hosted PDF export and reliable Office file round-tripping:
- [ ] 1. Bundle open-source **metric-compatible fonts** (`Carlito`, `Caladea`, `Liberation Sans/Arimo`, `Liberation Serif/Tinos`, `Noto Sans`) locally in `public/fonts/` (and worker OS fontconfig) so `.docx`/`.pptx`/`.xlsx` documents match Calibri/Cambria/Arial/Times metrics offline without proprietary Microsoft fonts.
- [ ] 2. Add an async server-side export job queue (`POST /api/docs/:id/export` -> poll/stream) using headless Chromium rendering a dedicated print route for pixel-identical `.pdf` (and optional LibreOffice headless adapter for `.odt`/`.ods`/`.odp`/`.rtf`/`.epub`).
- [ ] 3. Add automated round-trip tests (`import -> mutate -> export -> re-import`) for `.docx`, `.xlsx`, `.pptx`, and `.csv` verifying formulas, headings, tables, comments, and master slides survive cleanly.

### Chunk 8.2 — Sandboxed Apps Script / Macros + Full Playwright Workflow E2E
* **Scope:** `server/src/sandbox/` (optional script runner), `scripts/visual-smoke.mjs`, new `e2e/` Playwright suite
* **Prompt for Coding AI:**
Add sandboxed automation and complete end-to-end verification across the entire Workspace suite:
- [ ] 1. **Macro Recorder (Sheets) & Sandboxed Script Runner (`Apps Script`):** Record Sheets UI actions as JS snippets; execute user scripts inside an isolated `QuickJS-WASM` or `Deno` / `isolated-vm` sandbox (strict 5s/30s CPU cap, 128MB RAM cap, SSRF-blocked fetch, scoped to caller's auth token against Docs/Sheets/Slides/Forms APIs). Render Add-on panels inside `<iframe sandbox="allow-scripts">` (no `allow-same-origin`) via `postMessage` RPC.
- [ ] 2. **Full E2E Playwright Suite (`npm run test:e2e`):** Automate real browser multi-user workflows covering:
  - Register/login -> Create Doc/Sheet/Slide/Form -> Move into Folder -> Share (`Viewer` vs `Editor` vs `Anyone with link`) -> Verify Viewer cannot mutate & Security Restriction blocks download
  - Realtime 2-browser collaboration (Docs Suggesting mode accept/reject, Sheets formula recalculation + Filter View isolation, Slides OBB drag + Presenter mode, Forms quiz submission verifying answer keys aren't leaked in `/public` payload + live Sheet row projection)
  - Version History restore -> Export -> Offline reconnect merge
  - Expand `scripts/visual-smoke.mjs` to assert zero horizontal overflow, zero console/page errors, and sub-100ms input latency budgets across desktop & mobile viewports.

---

### How to Use This Plan Right Now
1. Decide quickly on your 4 questions in `§10` (for Chunk **1.3** and **2.1**, the AI can assume **Private-by-default with a `WORKDESK_DEMO_SEED_PUBLIC=true` flag for sample demo docs**, **Native SQLite folders** that can cleanly sync to `Horrea` later if desired, **Docs -> Sheets -> Slides** after Forms, and **Gating `bundles.controller.ts` behind `ENABLE_ANDROID_BUNDLES=1`**).
2. Feed the **Global Preamble + Chunk 0.1** to your Coding AI first, verify `npm run test:all`, then proceed strictly chunk-by-chunk (`1.1 -> 1.2 -> 1.3 -> ...`).
3. If you want, paste `server/src/store.ts` (top 300 lines) or `EditorShell.tsx` + `buildDocsMenus` here whenever you hit a tricky chunk and I can tailor that chunk down to exact line-level code edits!
