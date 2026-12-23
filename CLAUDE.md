# RubricMaker — Claude Code Guide

Instructions for AI coding agents working in this repo. Also a reasonable map for a human contributor new to the codebase.

- [Project overview](#project-overview)
- [Commands](#commands)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Directory structure](#directory-structure)
- [Key utility modules](#key-utility-modules)
- [Code conventions](#code-conventions)
- [CI/CD](#cicd)
- [Environment variables](#environment-variables)
- [Deployment](#deployment)
- [Documentation maintenance](#documentation-maintenance)

## Project overview

RubricMaker is a rubric and grading application for teachers. It is **self-hostable with full functionality** (Supabase backend for persistence, sync, multi-device and multi-teacher features) and **offline-capable with reduced capabilities**: without a Supabase connection the app still runs from browser `localStorage`, but cloud-dependent features (collaboration, student portal, multi-device access) are unavailable. The app targets static hosting and can also be self-hosted with Docker.

Key domains:

- **Rubric Builder** — create/edit rubrics with criteria, levels, scoring modes
- **Grading** — interactive grading with comment bank, voice feedback, attachments
- **Analytics** — per-class and per-student charts, CEFR proficiency tracking
- **CEFR / Language assessment** — proficiency levels, speaking sessions, self-assessment
- **Essay writing** — TipTap rich-text editor, submission codes, peer review
- **Export** — PDF, DOCX (styled by uploaded table/style templates), CSV
- **Document analysis** — OCR via Tesseract.js, DOCX parsing via Mammoth

## Commands

```bash
npm run dev          # Vite dev server at http://localhost:5173
npm run build        # tsc && vite build → dist/
npm run typecheck    # tsc --noEmit (run before commits; also runs in the pre-push hook)
npm run check        # Full pre-push gate: typecheck + lint + format:check + knip + unit tests
npm run lint         # ESLint check (src only); fails on any warning or unused eslint-disable
npm run knip         # Unused files, exports, types and dependencies; fails on any finding
npm run format       # Prettier write
npm test             # Vitest, single run (NOT watch mode — use `npx vitest` for watch)
npm run coverage     # Coverage report (thresholds: 65% lines/statements, 60% functions, 58% branches)

# Single test file / single test
npx vitest run src/utils/gradeCalc.test.ts
npx vitest run -t "test name substring"

# Playwright e2e (testDir: e2e/specs; starts its own dev server on this checkout's port — 5173 for the
# first checkout, a stable neighbour for any other worktree, so two suites never share a server.
# `E2E_PORT=<n>` picks a port, `E2E_BASE_URL=<origin>` tests an already-running server of your
# choice, `E2E_REUSE_SERVER=1` attaches to a server on the port — but only one that serves *this*
# checkout (it advertises itself in the x-rm-checkout header; e2e/global-setup.ts compares it).
npm run e2e              # all specs, chromium + firefox projects
npm run e2e:chromium      # chromium only, faster local loop
npm run e2e -- e2e/specs/04-grading.spec.ts   # single spec
npm run e2e:ui            # Playwright UI mode
npm run e2e:supabase      # the Supabase-dependent specs excluded from the default projects (needs `npm run db:start` first)
npm run e2e:a11y          # axe gate: every route in light + dark, serious/critical only (~1 min)
A11Y_STRICT=1 npm run e2e:a11y   # same, but ignore e2e/a11y-baseline.json (zero violations)

# Supabase local dev
npm run db:start     # Start local Supabase stack
npm run db:stop      # Stop it
npm run db:reset     # Reset and re-apply all migrations
npm run db:status     # Print local stack connection info/ports
```

A pre-commit hook runs `lint-staged` (ESLint --fix + Prettier on staged files); pre-push runs `npm run typecheck`.

## Tech stack

| Layer       | Choice                                                                    |
| ----------- | ------------------------------------------------------------------------- |
| Framework   | React 19 + TypeScript 6 (strict)                                          |
| Build       | Vite 8                                                                    |
| Routing     | React Router v7 (lazy-loaded pages)                                       |
| State       | React Context (`AppContext`) + `useReducer`                               |
| Persistence | Supabase primary when configured; `localStorage` offline-capable fallback |
| Rich text   | TipTap 3 (ProseMirror)                                                    |
| Charts      | Recharts                                                                  |
| Export      | `docx`, `pdfjs-dist`, `file-saver`                                        |
| OCR         | Tesseract.js                                                              |
| i18n        | i18next (EN, NL, FR, DE, ES)                                              |
| Auth        | Supabase Auth (email OTP) — optional                                      |
| Tests       | Vitest + Testing Library                                                  |

## Architecture

### Data flow

```
User action → AppContext dispatch → useReducer → new state (always)
                                               → storage.ts (localStorage write — only while offline/disconnected)
                                               → StorageSync (Supabase write — only while connected)
```

`src/store/storage.ts` is the single write point for persistence. Never write to `localStorage` directly from components or hooks.

### Storage rule (Supabase-primary, offline-capable)

Supabase is the primary store whenever a connection is configured. The app must still start and run without Supabase — the `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` env vars are optional, and if absent, all database sync is silently skipped and `localStorage` is the sole, permanent store — but this local mode is a reduced-capability fallback, not the primary design target.

When a Supabase connection is live, `localStorage` is no longer a permanent duplicate copy — it's only a temporary buffer:

- The reducer (`src/context/AppContext.tsx`, `isOffline()`) only writes an entity to `localStorage` when `!navigator.onLine || !storageSync.isConnected()`. While connected, persistence is the Supabase push (`StorageSync.pushOne`, fired from the delta-sync effect after each dispatch).
- If a push fails while otherwise "connected" (RLS error, transient failure), it falls back to the pending-sync queue (`rm_pending_sync` in `storage.ts`) as a per-record retry buffer — this is the only copy of that edit in `localStorage` until the retry succeeds, at which point it's cleared. A queued payload never carries file bytes or base64 audio that the device blob store can take: the failed write is queued as it is, then `slimPendingWrite` (`src/services/pendingQueueBytes.ts`) moves the bytes there and rewrites the entry if it is still queued and the account and local data are unchanged (otherwise it deletes the blobs it created, never one that was already on the device). A write that fails after the account changed is not queued at all, and one too large to queue inline goes through `queueSlimmedWrite`, which moves the bytes first and then queues the smaller entry; a write that even slimmed cannot be queued keeps its blobs and makes the next sign-out keep local data (`hasUnqueuedWrites`). The flush reads them back, attachment pruning keeps queued attachments' bytes, and erasure and sign-out wait for `settlePendingQueueSlimming` before deleting a student's bytes or deciding whether the queue is empty.
  <<<<<<< HEAD
- On reconnect, `StorageSync.flushPendingQueue()` retries the queue; on initial connect/login, `hydrate()` pulls from Supabase and writes a merged snapshot back to `localStorage` purely as an offline-readiness cache for the next boot — not as a live mirror of every edit. The student-rubric cache (the largest collection) goes to IndexedDB instead (`src/services/snapshotCache.ts`, `saveStudentRubricsCache` / `loadCachedStudentRubrics` in `storage.ts`) so it can't hit the localStorage quota; it is merged into state asynchronously after boot, skipped once cloud data has been applied, wiped by `clearLocalData()`, and falls back to a size-trimmed `localStorage` write if IndexedDB is unavailable. The offline write path still uses `localStorage`. Attachment bytes are not in either cache: they live as blobs in the `rm_media` IndexedDB store (`src/services/attachmentStore.ts`), the attachment record keeps metadata only (`dataUrl` empty, `storagePath` once uploaded), and every reader goes through `loadAttachmentBlob` (or the `useAttachmentFile` hook, which shows a stored file through an object URL it revokes on unmount) — never `attachment.dataUrl`. Readers that parse a file (`extractText`, `convertDocxToHtml`, docx-preview) take the Blob itself rather than a `data:` URL, and nothing may `fetch()` a `blob:` or `data:` URL: the deploy CSP's `connect-src` allows neither. Hydrate fetches attachment metadata only; a cloud file is downloaded when opened and kept on the device, or ahead of time from the Settings Teaching tab (`src/services/offlinePrefetch.ts`: the current classes' missing files, capped, signed in batches with `createSignedUrls` and stopped if the account changes). Uploaded export templates work the same way (`src/services/exportTemplateStore.ts`, `tpl_` prefix): exports read only the parsed fields, so the .docx is read back only to upload it or put it in a backup, and hydrate signs no URL for it. Voice feedback works the same way until it is uploaded: a recording goes to `rm_media` (`src/services/feedbackAudioStore.ts`) and the grade entry keeps only `audioBlobKey`, a device-only key that every push swaps for `audioStoragePath` (or the inline bytes, if the upload fails) and that is never sent to Supabase; second marks keep their audio inline because peer-review rows have no upload step. Because this device copy can be the only one, the browser is asked to keep it (`navigator.storage.persist()`, `src/services/persistentStorage.ts`) once per session when local mode is chosen or a file or recording is first kept offline; the Settings Teaching tab shows the answer and usage. `clearLocalData()` empties the whole `rm_media` store (recordings, scans, attachments, voice feedback); a sign-out skips the wipe while a recording exists only on this device (`StorageSync.deviceOnlyRecordingIds`), because a failed recording upload is not queued.
  \=======
- On reconnect, `StorageSync.flushPendingQueue()` retries the queue; on initial connect/login, `hydrate()` pulls from Supabase and writes a merged snapshot back to `localStorage` purely as an offline-readiness cache for the next boot — not as a live mirror of every edit. The student-rubric cache (the largest collection) goes to IndexedDB instead (`src/services/snapshotCache.ts`, `saveStudentRubricsCache` / `loadCachedStudentRubrics` in `storage.ts`) so it can't hit the localStorage quota; it is merged into state asynchronously after boot, skipped once cloud data has been applied, wiped by `clearLocalData()`, and falls back to a size-trimmed `localStorage` write if IndexedDB is unavailable. The offline write path still uses `localStorage`. Attachment bytes are not in either cache: they live as blobs in the `rm_media` IndexedDB store (`src/services/attachmentStore.ts`), the attachment record keeps metadata only (`dataUrl` empty, `storagePath` once uploaded), and every reader goes through `loadAttachmentBlob` (or the `useAttachmentFile` hook, which shows a stored file through an object URL it revokes on unmount) — never `attachment.dataUrl`. Readers that parse a file (`extractText`, `convertDocxToHtml`, docx-preview) take the Blob itself rather than a `data:` URL, and nothing may `fetch()` a `blob:` or `data:` URL: the deploy CSP's `connect-src` allows neither. Hydrate fetches attachment metadata only; a cloud file is downloaded when opened and kept on the device. Uploaded export templates work the same way (`src/services/exportTemplateStore.ts`, `tpl_` prefix): exports read only the parsed fields, so the .docx is read back only to upload it or put it in a backup, and hydrate signs no URL for it. Voice feedback works the same way until it is uploaded: a recording goes to `rm_media` (`src/services/feedbackAudioStore.ts`) and the grade entry keeps only `audioBlobKey`, a device-only key that every push swaps for `audioStoragePath` (or the inline bytes, if the upload fails) and that is never sent to Supabase; second marks keep their audio inline because peer-review rows have no upload step. Because this device copy can be the only one, the browser is asked to keep it (`navigator.storage.persist()`, `src/services/persistentStorage.ts`) once per session when local mode is chosen or a file or recording is first kept offline; the Settings Teaching tab shows the answer and usage. `clearLocalData()` empties the whole `rm_media` store (recordings, scans, attachments, voice feedback); a sign-out skips the wipe while a recording exists only on this device or the recordings can't be listed (`StorageSync.deviceOnlyRecordingIds`, which checks the device's ids against the cloud in batches), because a failed recording upload is not queued. The whole-store clear is started first, so a write the next session makes runs after it.

> > > > > > > claude/viewer-object-urls

Do not reintroduce code that writes a full entity array to `localStorage` unconditionally — gate it through `isOffline()` (or the existing pending-queue mechanism) so a connected session doesn't keep a redundant local copy.

Conflict resolution for concurrent edits from different devices lives in `src/utils/syncMerge.ts` (per-record conflicts resolve last-write-wins by `updatedAt`, with in-flight pending-queue edits protected from being clobbered by a stale hydrate) and `src/utils/syncDiff.ts` (diffs a collection before/after a merge). `dedupeStudentRubrics` (also in `syncMerge.ts`) folds two live grades for the same student/rubric/round — e.g. one saved before the cloud grade loaded — into one; `applyHydrated` and the IndexedDB cache merge apply it, and the folded-away row is deleted remotely via the delta sync. Do not hand-roll merge logic elsewhere.

Bulk writes go through `src/services/database/batchEntities.ts`: one registry of `entity → table/row shape` that drives `upsertBatch`/`deleteBatch`, `pushMany`, the queue flush and `pushAll`. Its row shapes must match the per-row `upsertX` methods (`batchEntities.test.ts` pins them together) — add a column to both, or add a new entity to the registry rather than a new per-row-only path.

Every multi-step push (upload then metadata row, audio then grade, a batch, a queue flush) captures the signed-in account when it starts and checks it before each upload, retry and write, because the adapter reads the user id only at the moment each request is made. A change throws `AccountChangedError`: the write is dropped, never re-queued (the queue would replay it under the new account), and the queue flush stops and keeps what it has not sent. New multi-step pushes take the same `guard` (see `ownerGuard` in `StorageSync`).

Realtime change events are applied row by row for tables with a decoder in `src/services/database/realtimeRows.ts` (`realtimeRows.test.ts` pins each decoder to the matching `fetchX`, so a row from an event equals one from a refetch). The decoded rows are laid over the current collections (`applyRowChanges`) and merged through `mergeStoreData`, so pending-write protection, last-write-wins and the no-op echo of this device's own write come for free. Anything doubtful — no payload, a non-empty `errors`, a burst past the per-table limit, a table without a decoder, an admin's narrowed roster — refetches the table instead, and a channel that drops and resubscribes triggers a full re-sync, because missed events are not replayed.

Hydrate is incremental for the collections in `src/services/database/incrementalSpecs.ts` (grades, peer reviews, students, classes, self-assessments, speaking sessions, analysis results, attachment metadata): only tables whose `updated_at` a database trigger bumps on every UPDATE qualify (migration 005) — a column the client sets itself, or none, cannot prove a row did not change, so those stay full fetches. Each such collection carries a watermark (`rm_sync_watermarks`, per account) meaning "the local cache holds every row the server changed up to here"; it is only recorded after `flushToLocalStorage` has the collection safely in the cache and is withdrawn on any dropped or trimmed write, a wipe or an account switch. A hydrate reads the server's newest `updated_at` first, then the rows changed since the watermark minus a 5-minute margin, and finds deletes by comparing the server's exact row count with what the cache will hold (ids are compared only when they differ). Anything that cannot be trusted — no or foreign or week-old watermark, a narrowed admin roster, a failed or undecodable delta, too many missing rows — refetches the collection in full. The delta comes back as `HydrateResult.incremental` row changes, which `AppContext` lays over the current state (`resolveHydrated`) before the normal merge. Each hydrate leaves a `HydrateReport` (`storageSync.getHydrateReport()`, `hydrateReport.ts`) saying per collection whether it was topped up or fetched in full, and why (`FallbackReason`). A watermark withdrawn by a dropped or trimmed write leaves its cause in the watermark file (`invalidateWatermark(key, { userId, cause })`), so the next full fetch reports `write-dropped` or `write-trimmed` instead of `no-watermark`. A fallback because there was no watermark yet is routine; one because the cache write was dropped or trimmed, the delta request failed, a row would not decode or too many rows were missing is not, and is sent to the production error log once per session as `sync:incremental-fallback` (two identifiers, nothing a person wrote) — the fallback is safe, but it means the saving is silently lost. A new reason must be classified in `isUnexpectedFallback`. Every report is also added to a per-device tally (`rm_hydrate_tally`, `addToTally`), shown under Settings → Teaching → Data on this device and described in `docs/SYNC_MEASUREMENT.md`; it is what item 10 of #1563 (entity collections to IndexedDB) is decided on. A table gains incremental hydrate by getting a trigger-maintained `updated_at` in a migration, then an entry in `INCREMENTAL_SPECS` and a decoder in `realtimeRows.ts`.

Grade rows are mostly one rubric repeated per student: every saved grade embeds a copy of the rubric and grade scale it was graded with (`rubricSnapshot`, `gradeScaleSnapshot`), about four fifths of a row. Two things keep that cheap without changing what is stored: grade fetches are ordered by `rubric_id, id`, so a rubric's grades are adjacent and a proxy's gzip window sees the repeats (about 5x smaller on the wire than ordering by `id` alone), and `internSnapshots` (`src/utils/snapshotIntern.ts`, applied wherever a grade row is decoded) makes grades whose snapshots are `deepEqual` share one object, which cuts heap and the IndexedDB write by about 80%. Sharing relies on snapshots never being edited in place — an edit starts from `structuredClone` — so keep it that way. Do not send grades without their snapshots to save bytes: the client writes whole records back, so a grade held without its snapshot would erase the server's copy.

`src/services/database/` (adapters, `StorageSync`, `@supabase/supabase-js` itself) is dynamically imported via `loadDb()`/`getDb()` in `src/services/database/lazyDb.ts` rather than imported at module scope everywhere — this keeps the Supabase client chunk (~450KB) out of routes/components that never need a DB connection (e.g. `LoginButtons`). Route-level pages that always need sync (`RubricList`, `AdminPage`, etc.) can import `services/database` directly since they're already code-split by React Router lazy-loading. Prefer `loadDb()`/`getDb()` for anything rendered outside a specific lazy-loaded route.

`supabase/CLAUDE.md` has the full schema/migrations/RLS/edge-function reference — read it before touching anything under `supabase/`.

### State management

All app state lives in `AppContext` (`src/context/AppContext.tsx`). Do not introduce Redux, Zustand, or any other state library — the existing pattern is intentional.

`AppContext` splits its value into seven domain contexts so a dispatch that touches one collection only re-renders consumers that read that domain:

- `useRoster()` — students, classes, student rubrics, attachments
- `useAuthoring()` — rubrics, grade scales, comment bank, question bank, templates
- `useAssessment()` — tests, student tests, peer reviews, self-assessments, speaking sessions, analysis results
- `useEssays()` — essay assignments/submissions/templates, messages, news flashes
- `useFlashcards()` — flashcard decks/assignments/reviews, mastery targets (standards, grammar items, CEFR skills)
- `useSettings()` — settings, `updateSettings`, `getActiveGradeScale`
- `usePlatform()` — auth, landing/session, database connection, schools, backup

**Consume the domain hook for the data you read.** The old `useApp()` merged view — which spread every domain into one value and re-rendered on any change — is deleted, and a surface test (`src/context/AppContext.surface.test.tsx`) pins that it must not come back. Components that need several domains call each hook, e.g. `const { students } = useRoster(); const { rubrics } = useAuthoring();`. Pages and tests that need slices from many domains should subscribe via `useStoreSelector` (`src/context/useStore`) so they re-render only when one of the selected slices changes; a component that calls more than three domain hooks fails the `max-domains-in-component` lint rule, and tests composing domain hooks inside a single `renderHook` are capped at three by `max-domains-in-render-hook`.

Secondary contexts: `ToastContext` (notifications), `MobileMenuContext` (nav state).

### Routing

Pages are lazy-loaded from `src/pages/`. Key routes:

| Path                                  | Page                                                        |
| ------------------------------------- | ----------------------------------------------------------- |
| `/`                                   | HomePage (Dashboard and Activity tabs)                      |
| `/rubrics`                            | RubricList                                                  |
| `/rubrics/:rubricId`                  | RubricBuilder                                               |
| `/rubrics/:rubricId/grade`            | RubricGradingQueuePage                                      |
| `/rubrics/:rubricId/grade/:studentId` | GradeStudent                                                |
| `/rubrics/:rubricId/compare`          | ComparativeGrading                                          |
| `/students`                           | StudentsPage                                                |
| `/students/:id`                       | StudentWorkspacePage                                        |
| `/students/:id/cefr-overview`         | StudentCefrOverviewPage                                     |
| `/progress`                           | ProgressPage (CEFR, grammar, vocabulary tabs)               |
| `/library`                            | LibraryPage (comment bank, question bank, attachments tabs) |
| `/to-grade`                           | ToGradePage                                                 |
| `/second-marking`                     | ModerationQueuePage                                         |
| `/statistics`                         | StatisticsPage                                              |
| `/export`                             | ExportPage                                                  |
| `/settings`                           | SettingsPage                                                |

## Directory structure

```
src/
  context/        React contexts (state): AppContext, ToastContext, MobileMenuContext
  store/          localStorage + Supabase persistence wrapper (storage.ts is the single write point)
  services/       External integrations — services/database/ (Supabase adapters, StorageSync, lazyDb),
                  services/logging/ (client logger), standardsApi, cambridgeApi, mediaStore
  utils/          Pure business logic (grade calc, CEFR/placement/mastery aggregation, sync merge, export, etc.)
  hooks/          Custom React hooks
  components/     Reusable UI, grouped by domain (CEFR, Editor, Essay, Flashcards, Tests, Vocabulary,
                  Monitor, Recordings, Standards, Students, Statistics, Docs, Settings, auth, ui, Modals,
                  Layout, ...)
  pages/          Route-level page components (lazy-loaded by React Router)
  data/           Static reference data (CEFR descriptors, templates)
  types/          Domain model types
  locales/        i18n JSON files (en, nl, fr, de, es) + a key-parity test
supabase/
  migrations/     SQL migrations (numbered, sequential) — see supabase/CLAUDE.md
  functions/      Edge functions (Deno)
e2e/
  specs/          Playwright test specs
  pages/          Page Object Model classes
  fixtures/       Shared fixtures, data factories, storage helpers
docs/             Ops guides, engineering reference and audits, indexed in docs/README.md
  plans/          Design plans and research — built, partly built or draft; docs/README.md gives each one's status
```

## Key utility modules

Non-exhaustive — pointers to the modules most likely to matter across files. For the complete, currently-maintained list see README.md's "Key utility modules" table (kept in sync per the documentation-maintenance rule above).

| File                                                                  | Purpose                                                                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/utils/gradeCalc.ts`                                              | Score aggregation and weighted scoring engine                                                          |
| `src/utils/cefrStudentAggregator.ts`                                  | CEFR level computation across assessments                                                              |
| `src/utils/syncMerge.ts` / `syncDiff.ts`                              | Cloud/local conflict resolution (last-write-wins) and collection diffing — see the Storage rule above  |
| `src/utils/placementRouting.ts` / `placementResult.ts`                | Placement-test section routing and provisional CEFR estimate                                           |
| `supabase/functions/_shared/*.ts`                                     | Scoring, placement routing, staircase/Elo, seeded shuffle — shared by client and edge functions        |
| `src/utils/masteryProfileAggregator.ts` / `learningPathAggregator.ts` | Cross-domain grammar mastery and rule-based (no AI) learning-path recommendations                      |
| `src/utils/grammarWeightCalibration.ts`                               | Deterministic, gated calibration of the grammar evidence blend (standard 45/35/20 until data is thick) |
| `src/utils/cefrExpectationCalibration.ts` / `calibrationCohorts.ts`   | Gated ±1 sub-level CEFR expectation calibration and the shared per-(year, track) cohort builder        |
| `src/utils/globalSearch.ts`                                           | Token-aware (`type:`/`class:`/`year:`/`track:`) app-wide search                                        |
| `src/utils/docxExport.ts` / `docxTemplateExport.ts` / `pdfExport.ts`  | Export generation (raw and template-styled DOCX, PDF)                                                  |
| `src/utils/textExtraction.ts`                                         | OCR (Tesseract) + DOCX parsing (Mammoth)                                                               |
| `src/utils/flashcardScheduler.ts`                                     | Thin `ts-fsrs` wrapper (FSRS spaced repetition)                                                        |
| `src/services/standardsApi.ts`                                        | Common Standards Project API (CCSS, NGSS)                                                              |

## Code conventions

### TypeScript

Strict mode is on. All domain types live in `src/types/`, one file per domain (`rubric.ts`, `roster.ts`, `tests.ts`, `cefr.ts`, …), re-exported by the `src/types/index.ts` barrel. Import from the barrel (`'../types'`), add a new type to the file of its domain, and do not create ad-hoc inline types for data shapes already defined there.

`noUnusedLocals` and `noUnusedParameters` are on, so an unused import, local or parameter fails `npm run typecheck` (prefix a parameter kept only for its position with `_`). JSX uses the automatic runtime: do not `import React from 'react'` just to write JSX (import named hooks and types instead).

`npm run knip` (part of `check` and CI) fails on an unused file, export, exported type or dependency. Delete what is unused, or drop the `export` when only its own module uses it. A deliberate exception goes in `knip.jsonc` with a comment saying why. A second name kept on purpose for the same export carries an `@alias` JSDoc tag (`legibleFillFor`, `stripCommentHtml`).

Path aliases (tsconfig `paths` + `resolve.alias` in `vite.config.ts`): `@/…` is `src/…` and `@shared/…` is `supabase/functions/_shared/…`. Import the edge-shared modules through `@shared/`, never a `../../../supabase/…` chain.

### i18n

All user-visible strings must use the `useTranslation` hook and a key from `src/locales/en.json`. Never hardcode English text in JSX. When adding features, add translation keys to **all** locale files (en, nl, fr, de, es).

### Styling

The app uses CSS custom properties defined globally (`--accent`, `--text`, `--bg-elevated`, `--bg-panel`, etc.). Components use inline `style` props with these variables. There is no CSS-in-JS library; do not introduce one. Dark/light theme support is handled via class on `<html>`.

### No AI generation

Do not add AI/LLM content-generation features (auto-grading, auto-feedback, rubric generation by prompt, etc.). These are explicitly out of scope for this project.

### Comments

Write no comments unless the _why_ is non-obvious. Never describe what the code does; the identifiers do that.

### Testing

- Unit tests live alongside the file they test (`foo.ts` → `foo.test.ts`) or in a `__tests__/` subdirectory.
- Use `src/test-utils/renderWithProviders.tsx` to render components that need context.
- Do not mock `localStorage` globally; tests use the jsdom implementation.
- Keep coverage above the thresholds: 65% lines/statements, 60% functions, 58% branches (`vite.config.ts`).
- `src/locales/__tests__/` asserts every non-English locale has the same key set as `en.json` for at least the `cambridge` namespace — new locale keys that are only added to `en.json` will fail this test.
- `src/locales/__tests__/usedKeys.test.ts` scans `src/` for literal `t('…')` / `i18nKey="…"` keys and fails when any of them is missing from one of the five locale files (plural `_one`/`_other` variants count). An inline English default in `t('key', 'Default')` does not exempt a key.
- E2E specs (`e2e/specs/*.spec.ts`, Playwright) use a Page Object Model in `e2e/pages/` and shared fixtures/factories in `e2e/fixtures/`. Specs that require a live Supabase connection are excluded from the default `chromium`/`firefox` projects in `playwright.config.ts` and only run via `npm run e2e:supabase`.
- **Accessibility gate** (`e2e/specs/51-a11y.spec.ts`, project `a11y`): axe-core with WCAG 2.0/2.1/2.2 A+AA+AAA + best-practice tags, run against every route in `A11Y_ROUTES` (in `e2e/fixtures/a11y.fixture.ts`) in light and dark mode. The `wcag2aaa` tag is the automatable half of the AAA push in #533 (`color-contrast-enhanced`, `identical-links-same-purpose`, `meta-refresh-no-exceptions`); both AA and AAA colour contrast are at zero nodes, so new contrast debt fails outright. The offline half is `src/utils/contrastPalette.test.ts`, which floors every palette text tone, badge label and accent label at 7:1 against the real stylesheet — `docs/a11y/REPORT.md` §10 tracks which AAA criteria are met. It fails on **serious/critical** violations only. Known debt is recorded per route + theme + rule + node count in `e2e/a11y-baseline.json`; a new rule, a new route, or a growing node count fails the job (`target-size` allows +4 nodes for font-metric differences between macOS and Linux). Fix the violation, or — only when the debt is deliberately accepted — re-baseline with `A11Y_UPDATE_BASELINE=1 npm run e2e:a11y && npm run e2e:a11y:baseline` and commit the regenerated JSON. Delete the baseline file once the app is conformant and keep `A11Y_STRICT=1` in CI instead. Add every new route to `A11Y_ROUTES`; the baseline-integrity test fails otherwise.
- `src/__tests__/playwrightProjects.test.ts` guards the Playwright wiring: every spec in `e2e/specs/` must be run by at least one project, and `npm run e2e:*` scripts may only reference projects that exist. Keep `playwright.config.ts` project lists and this test in sync when adding/renaming specs or projects.
- **Flaky-spec quarantine**: a spec that flakes intermittently should be added to `e2e/quarantine.json` (`[{ "spec": "04-grading.spec.ts", "since": "2026-08-11", "reason": "…" }]`) rather than deleted — it is then excluded from every gating project (see `playwright.config.ts`) so it can't block CI, and the weekly `Quarantine Check` workflow re-tests it (3 clean runs, `--project=quarantine`) and opens a PR to unquarantine it once it's stable. Quarantine is only validated against the default browser projects; don't quarantine a spec that needs the Supabase stack unless it's debugged.
- **Flaky unit-test quarantine**: the same idea for vitest tests. Add the test to `quarantine-unit.json` (`[{ "id": "detects Arabic", "file": "src/utils/rtlLanguages.test.ts", "since": "2026-08-11", "reason": "…" }]`) and wrap the test as `it.skipIf(isQuarantined('detects Arabic'))('detects Arabic', fn)` from `src/test-utils/quarantine.ts` — it is then skipped in every run (local, CI, coverage). The `id` must be a regex-safe substring of the test title (the weekly re-check runs `vitest run <file> -t <id>`); the guard test `src/__tests__/quarantineUnit.test.ts` enforces all of this. `QUARANTINE_DISABLED=1 npm test` runs quarantined tests too (used by the weekly job). Both quarantine lists require a `since` date (YYYY-MM-DD) — the weekly report uses it to show how long each item has been quarantined.

## CI/CD

- `ci.yml` is the single gate: typecheck/lint/format/knip, unit tests + coverage, sharded e2e (chromium/firefox/webkit/fake-media/mobile, merged reports), Supabase e2e, the axe accessibility gate, and bundle analysis. It runs on PRs, main pushes, a weekly schedule, manual dispatch, and the merge queue (`merge_group` event).
- **E2E runs without apt**: the `E2E (n/2)` shards run inside the official `mcr.microsoft.com/playwright:v<version>-noble` container (browsers + OS deps preinstalled); the tag is read from `package-lock.json` by the `playwright-version` job, so a Playwright bump needs no workflow edit. `E2E — Supabase Integration` can't be containerised (`supabase start` needs host Docker), so it runs `playwright install chromium` without `--with-deps`, relying on the runner image's preinstalled Chrome libs. Don't reintroduce `--with-deps` — a slow Ubuntu mirror used to eat the whole 30-minute shard budget.
- **Deploys are gated on CI**: the `deploy-pages` / `deploy-hestiacp` jobs live inside `ci.yml` and only run when every verification job passed on a push to `main` — and only when the push changed app files (docs/CI-only pushes skip them via a `compare` of the pushed range). The standalone `deploy-*.yml` workflows are manual-only (`workflow_dispatch`) — use them to deploy without waiting on CI.
- Production-VPS deploys run in the `production` GitHub environment; add protection rules (e.g. required reviewers) there in Settings → Environments if manual approval is wanted.
- **Merge queue**: `ci.yml`, `codeql.yml` and `lighthouse.yml` listen for `merge_group` so their checks run on the merge queue's temporary branch. Enabling the queue is a branch-rule setting — see `docs/BRANCH_PROTECTION.md` → Merge queue.
- **Quarantine Check workflow** (`e2e-quarantine.yml`, weekly + dispatch): unquarantines stable e2e specs and unit tests, proposes quarantining e2e specs **and unit tests** that keep failing, and maintains a single **Flaky test quarantine report issue** (`scripts/flaky-report.py`). The dispatch input `dry_run` reports candidates without opening a PR.
- **Auto-quarantine detection**: `scripts/ci-quarantine-detect.py --kind e2e` (default) scans recent CI runs' `playwright-results` JUnit artifacts; `--kind unit` scans the `unit-results` artifact that the `ci` job uploads (emitted by the junit reporter in `vite.config.ts`). Thresholds: ≥ `--min-failures` (default 3) distinct failed runs AND ≥ `--min-ratio` (default 20%) of examined runs — tune via the dispatch inputs `min_failures`/`window`, or `--min-ratio`/`--days` on the script. Unit candidates are applied by `scripts/apply-unit-quarantine.py`, which appends to `quarantine-unit.json` **and** wraps the `it()` call with the `it.skipIf(isQuarantined('id'))` marker (adding the `isQuarantined` import) — the marker is what actually skips a quarantined test, so a JSON-only entry does nothing. Only regex-safe leaf titles are proposed (titles with quotes/metacharacters need a manual entry); the auto-quarantine PR is a normal PR, so the guard tests validate every proposal before merge.
- **Deploy security headers are guarded**: `src/__tests__/deploySecurityHeaders.test.ts` parses every deploy config and fails when a required header is missing, the CSP loses a hardening directive or a host in the maintained `REQUIRED_CSP_HOSTS` list, or the configs' allowlists disagree. It does not discover the hosts the app calls, so whoever adds a new external host must add it to `REQUIRED_CSP_HOSTS` and to every config together — see `docs/SECURITY_HEADERS.md`.
- **`AUTO_QUARANTINE_TOKEN` secret (recommended)**: the three PR-creating steps in `e2e-quarantine.yml` (unquarantine, unquarantine-unit, auto-quarantine) use `secrets.AUTO_QUARANTINE_TOKEN || secrets.GITHUB_TOKEN`. PRs opened with the plain `GITHUB_TOKEN` do **not** trigger workflow runs — GitHub suppresses events caused by that token — so without this secret the auto-PRs sit with no CI and can never pass the required checks on `main`. Set it to a **fine-grained personal access token** (Settings → Developer settings → Fine-grained tokens):
    - Repository access: **only** `NesiciCoding/RubricMaker`.
    - Permissions (the minimum — nothing else): **Contents → Read and write** (pushes the `ci/unquarantine-*` / `ci/quarantine-*` branches via an `x-access-token` URL) and **Pull requests → Read and write** (creates the PRs).
    - Add it as a repository secret: Settings → Secrets and variables → Actions → `AUTO_QUARANTINE_TOKEN`.
    - Behavior: when set, auto-PRs run CI like any normal PR. When unset or expired, the workflow silently falls back to `GITHUB_TOKEN` — the PR is still created but its checks never start; close & reopen it to kick CI. Fine-grained PATs expire (max 1 year), so budget a calendar reminder or the automation will silently stop triggering checks.

## Environment variables

```bash
VITE_SUPABASE_URL=       # optional — Supabase project URL
VITE_SUPABASE_ANON_KEY=  # optional — public anon key
```

When both are unset, all sync is disabled and the app runs fully offline. `.env.docker.example`, `.env.observability.example`, and `.env.production.example` are for the Docker/self-hosted deployment stack (Caddy, backups, Loki/Alloy/Grafana), not the frontend build — see `docs/` and the README's Deployment section rather than this file for those.

## Deployment

| Method         | Notes                                                                                 |
| -------------- | ------------------------------------------------------------------------------------- |
| Static hosting | `npm run build` → deploy `dist/`. GitHub Pages, Netlify, Vercel, SharePoint all work. |
| Docker         | `docker-compose.yml` includes frontend + Supabase. Caddy handles HTTPS.               |
| Traditional    | Apache/Nginx configs in `deploy/`. HestiaCP and Virtualmin guides in repo root.       |

The build uses `base: './'` in `vite.config.ts` so the app works from any sub-path without server-side routing config.

## Documentation maintenance

When you add, change, or remove any user-facing functionality, you **must** update all three of the following in the same task — not as a follow-up:

### 1. `src/pages/DocsPage.tsx` (in-app docs)

The docs page is the primary user-facing reference. `DocsPage.tsx` is only the shell (tab list and layout); each tab's content is its own file in `src/components/Docs/`, built from the shared blocks in `DocsBlocks.tsx`. For any feature change:

- **New feature** — add it to the relevant tab file in `src/components/Docs/` (`RubricsTab`, `GradingTab`, `CefrTab`, `EssaysTab`, `LiveWritingTab`, `AnalyticsTab`, `DataTab`, or `GettingStartedTab`). Include what the feature does, how to reach it, and any relevant notes for teachers or students.
- **New route** — add an entry to `getRouteTree` in `src/data/docsRouteTree.ts` (the map `RouteMapTab` renders) with the correct `path`, translated `label` and `description`, `color`, and optional `badge` (`'public'`, `'student'`, `'admin'`). Nest it under its parent node if applicable. `DocsPage.routes.test.ts` fails when `App.tsx` and the map disagree.
- **Removed feature** — delete or update the corresponding entry.

### 2. `README.md` (developer/deployment reference)

- Keep the **Routes** table in sync with `App.tsx`. Add or remove rows when routes change.
- Update the **Features** section if a major capability is added or significantly changed.
- Update **Key utility modules** if new utility files are introduced.

### 3. `src/pages/LandingPage.tsx` (public landing page)

The landing page's feature grid targets both teachers and students. Update it when:

- A significant new teacher feature is added → update or add a card in `TEACHER_FEATURES`.
- A significant new student-facing feature is added → update or add a card in `STUDENT_FEATURES`.
- A feature is removed → remove the corresponding card.

Keep card descriptions short (one sentence, no jargon) and written from the user's perspective.
