# Supabase — Claude Code Guide

See root `CLAUDE.md` for overall project context.

## Local development

```bash
npm run db:start   # starts local Supabase stack (PostgreSQL + Auth + Storage)
npm run db:stop
npm run db:reset   # drops everything and re-applies all migrations
```

Supabase CLI config is in `supabase/config.toml`. The local studio runs at http://localhost:54323.

## Migrations

### Naming convention

Files are numbered sequentially: `NNN_description.sql`. The next number is always one higher than the highest existing `NNN_`-prefixed migration. See `supabase/migrations/` for the current list rather than relying on a hardcoded snapshot here — it changes often.

One legacy migration, `20260617093844_delete_old_attachments_fn.sql`, uses a timestamp prefix. It is kept under that name because existing remotes recorded it by that version — renaming it would make `supabase db push` report a remote version missing locally. Because its version sorts after every `NNN_` file, a remote that has applied it rejects newer numbered migrations as out of order unless pushed with `npx supabase db push --include-all` (the HestiaCP/Virtualmin guides document this).

Never add another timestamp-prefixed migration: if `supabase migration new` or `db diff` generates one, rename it to the next `NNN_description.sql` before committing. `src/__tests__/migrationNaming.test.ts` enforces this (only the legacy file is allow-listed) and rejects reused numbers.

### Rules

- Every `CREATE TABLE` must be in a migration file, never executed ad-hoc.
- Always include `IF NOT EXISTS` guards so migrations are idempotent when possible.
- Never modify an already-applied migration — create a new one instead.
- Run `npm run db:reset` locally to verify a new migration applies cleanly from scratch.
- Migrations must be able to run inside a transaction: the Docker migrator (`docker/migrate.sh`) applies each file and its `public._migrations` row in one transaction, so a failing file rolls back completely. A migration that truly can't (e.g. `CREATE INDEX CONCURRENTLY`) needs a `-- migrate:no-transaction` line in its first 20 lines.
- After adding, changing or removing a migration, run `./scripts/generate-bootstrap.sh` and commit the regenerated `supabase/bootstrap.sql` (the single-file schema for fresh self-hosted deploys). CI fails when it is stale.

## Row-level security (RLS)

All tables have RLS enabled. The pattern is:

- Users can only access rows they own. Most tables scope on `owner_id` (`auth.uid() = owner_id`); `student_rubrics` uses `grader_id` (`auth.uid() = grader_id`), and `profiles`/`class_members` key on `id`/`user_id`.
- Public/shared data uses specific policies defined per table.
- The `site_config` table has its own access rules (see `012_site_config.sql`): signed-in users read every key, logged-out visitors only `auth_providers` (`088_site_config_anon_providers.sql`) because other values can hold API keys. Provider configuration is documented in `docs/SELF_HOSTING_OPS.md` → Login providers.

When adding a table, always:

1. Enable RLS: `ALTER TABLE foo ENABLE ROW LEVEL SECURITY;`
2. Add ownership policies for SELECT, INSERT, UPDATE, DELETE.
3. Do not rely on application-level auth checks alone.
4. Register it in `owner_data_tables()` (latest definition: `079_owner_data_registry.sql`, redefine it in a new migration) with its key and owner predicate, or add it to `NOT_OWNER_DATA` in `src/__tests__/ownerDataRegistry.test.ts` if it is account/org-level. The registry drives `export_owner_backup()` (nightly backups) and `erase_my_data()` (Admin → Database → "Delete all my database data", migration 080, which removes storage first via `my_storage_objects()`); the test fails until the new table is in one of the two.
5. If the table links rows to a student (a `student_id` column, a `studentId` in `data`, or a parent row that has one), register it in `student_data_tables()` (latest definition: `084_erase_student.sql`) with its student predicate and owner predicate, children before the parents their predicates look up. It drives `erase_student()` (Admin → Archive → "Erase permanently"); `src/__tests__/studentDataRegistry.test.ts` fails when a table with a `student_id` column is missing. If the table holds a file path, add the bucket to `student_storage_objects()` too.

The RLS recursion bug (fixed in `013_fix_rls_recursion.sql`) was caused by policies that referenced the same table in a subquery. Avoid circular policy references.

## Student identity and write-path guards

- `get_my_student_ids()` (and the sibling `get_my_*_as_student()` helpers) match roster emails against the confirmed email in `auth.users` via `get_my_verified_email()` (migration 076), not the editable `profiles.email`. If the project auto-confirms signups (`GOTRUE_MAILER_AUTOCONFIRM` / `enable_confirmations = false`), an address is "confirmed" without proof of ownership, so keep email confirmation on for any deployment that holds real student data.
- Guard triggers (076): `profiles.email`/`id` are not client-updatable, `rubrics.owner_id` can only be changed by the owner, a student may only flip `messages.read_by_student`, and `attachments.updated_at` is set by the server on insert. They only constrain requests carrying a user JWT, so service-role and edge-function writes are unaffected.
- `handle_new_user()` only grants the student role from roster rows owned by a teacher or admin profile.
- Role changes (`protect_role_changes()`, latest 083): a client may only change roles as an admin (or a teacher downgrading themselves to student), and never demote the last admin. Operator requests — no request claims (SQL editor, `psql`, pg_cron) or the service-role key — skip both checks so a lost admin can be restored; the recovery runbook is in `docs/SELF_HOSTING_OPS.md` → Admin recovery. Any new path that changes `profiles.role` from the client must handle the `Cannot remove the last admin` error (`isLastAdminError` in `src/utils/roleChangeError.ts`).
- Profile reads (077): admins read every profile; teachers read their own row, non-student profiles in a school they belong to (`school_members`), and colleagues they share a rubric or class with (`is_collaborator()`). Look up a colleague by email with the `find_profile_by_email(text)` RPC (exact match, teacher/admin results only, logged to `audit_logs` and capped at 30 per caller per 10 minutes) — never by querying `profiles.email` directly.
- Grade rows (077): `student_rubrics` inserts/updates require a teacher/admin who owns the student or is an `editor` on the student's class (`can_grade_student()`), so the student row must exist server-side first (`pushAll` upserts students before grades). The portal only shows a student rows whose grader passes the same check.

## Material sharing (095)

- Rubrics, tests and folders carry an optional `sharing` object in `data` (`{"visibility": "private"|"coteachers"|"school", "access": "view"|"edit"}`); the owner's default is `user_settings.settings->'materialSharing'`. `material_sharing(owner, sharing, folder_id)` resolves it nearest-first: own setting, then each folder up the `folderId`/`parentId` chain, then the default, then private. `src/utils/materialSharing.ts` mirrors it for the UI — keep the two in step.
- `material_access(owner, sharing, folder_id)` returns `'edit'`, `'view'` or NULL for the caller: `school` reaches teachers/admins in the owner's school (`same_school()`), `coteachers` (and `school`) reaches anyone sharing a class with the owner via `class_members` (`is_coteacher()`), and a school admin always gets `'view'`. The caller must have role `teacher` or `admin`, so students never match — tests carry answer keys. Policies `rubrics_/tests_material_select|update` and `folders_material_select` use it; the 041 `rubrics_school_select` policy and rubric `sharedWithSchool` flag are gone (converted to `sharing`).
- A shared editor writes with a plain UPDATE (`SupabaseAdapter.updateSharedMaterial`), never an upsert; `protect_shared_material()` (BEFORE UPDATE on `rubrics`/`tests`) rejects owner/id changes and restores `sharing`, `folderId` and `displayOrder` from the old row for anyone but the owner.
- The client lists colleagues' material with `list_shared_materials(kind)` (SECURITY INVOKER, so RLS still filters), which also folds in per-person `rubric_shares`. Owner fetches (`fetchRubrics`, `fetchTests`, `fetchFolders`) and realtime stay scoped to `owner_id`, so shared rows never enter a teacher's own state, local cache or backups.

## Co-teacher grading (096)

- A class co-teacher (`class_members`, any role) reads the grades (`student_rubrics`), test results (`student_tests`) and test assignments of the class's students (`can_view_student_work()`), plus the rubrics and tests that class uses — linked via `classes.data->'rubricIds'`, graded, assigned or taken — even when the owner keeps them private (`rubric_in_coteaching()`, `test_in_coteaching()`). The student's owner sees co-teachers' grades and results the same way.
- The student's owner and class `editor`s (`can_edit_student_work()`, i.e. 077's `can_grade_student()`) may UPDATE any grade or result for that student, not only their own. `protect_coteacher_edit()` keeps the original `grader_id`/`owner_id` (a co-teacher's client upserts with its own id) and stamps `data->'lastEditedBy'` only when the content changed. Clients keep upserting as before.
- An editor may assign a colleague's test it can read (`can_assign_colleague_test()`), but the `test_assignments` row is owned by the test's owner (`TestAssignment.ownerId`), because `tests_student_select`, `get-test-assignment` and `submit-test` require assignment owner = test owner; results therefore land with the test owner and reach the co-teacher through the policies above.
- `list_shared_materials('test')` (redefined) now returns every test RLS lets the caller read, like the rubric branch, so the client finds co-taught tests in the same list as shared ones.

## Assignment availability window (121, 122)

- `test_assignments.opens_at` / `essay_assignments.opens_at` (121) are the "available from" time; NULL opens at once. Before it, `get-test-assignment` / `get-essay-assignment` answer 423 with `opensAt`, and `submit-test`, `submit-essay` and `next-placement-question` refuse — all through `_shared/assignmentWindow.ts`, which the student pages use too.
- The student policies `test_assignments_student_select`, `essay_assignments_student_self` and `tests_student_select` require `opens_at IS NULL OR opens_at <= now()`, so neither the portal nor a direct REST read reaches an essay prompt or test content early. Owner/co-teacher policies are unchanged.
- `get_my_upcoming_assignments()` (122, SECURITY DEFINER, `authenticated` only) is the one way a student sees a not-yet-open assignment: kind, id, title, times and time limit, never content. Anything added to it must stay content-free.
- The window is per row, so per class: the test assign dialog re-reads each class's saved window (`fetchTestAssignmentWindows`) instead of re-saving one default over every class.

## Student erasure

- `erase_student(p_student_id, p_storage_failures)` (084) deletes every row keyed to one student, walking `student_data_tables()`; `student_storage_objects(p_student_id)` lists their files (attachments, scans, recordings, essays, voice feedback) for the client to remove through the Storage API first (`SupabaseAdapter.eraseStudentData`). Only the student's teacher (`students.owner_id`) may erase them; that includes grades other teachers gave the student in a shared class. When the student row was never synced, only the caller's own rows go.
- Files Storage RLS won't let the teacher delete (voice feedback in another grader's folder) are passed in `p_storage_failures` and recorded in the `audit_logs` row (`action = 'erase_student'`, counts only — nothing identifying) for an operator to remove.
- Not covered: the student's own `auth.users`/`profiles` login account (an admin deletes it in Supabase Auth), and copies in earlier backups — nightly snapshots keep the 7 most recent per teacher, so an erased student ages out within 7 days; JSON exports and `scripts/backup.sh` dumps must be deleted by hand.

## Audit log

- `audit_logs` (038) holds client entries (`logAuditEvent`, fire-and-forget: exports, grade saves) and server entries. Sensitive changes are written by AFTER triggers (081) through `write_audit_entry()`, in the same transaction as the change and only when a row really changed: role and school changes on `profiles`, `school_members` add/remove, `schools` create/update/delete, `rubric_shares` and `class_members` grants, `sharedWithSchool` toggles on `comment_bank`, `sharing` changes on `rubrics`/`tests`/`folders` (095, `material_sharing_change`), and `site_config` changes (key only, never the value). Don't add a client-side `logAuditEvent` for these. `erase_my_data()` (080) and the `set-student-password` edge function write their own entries.

## Client diagnostics log

- `client_logs` (035, 072) holds the stress-test diagnostics the client writes when built with `VITE_STRESS_TEST_LOGGING=true`. `089_client_logs_bounds.sql` adds a `NOT VALID` size check (`client_logs_bounded`, byte limits 4x the character limits `boundLogRow` in `src/services/logging/clientLogger.ts` clamps to — keep the two in step) and the nightly `client-logs-cleanup` pg_cron job that deletes rows older than 30 days.

## Monitoring

- `monitoring.failed_jobs(since interval default '1 day')` (091) returns two counts — failed `pg_cron` runs and failed `pg_net` calls — for the Grafana alerts in `docker/observability/alerting/`. It is `SECURITY DEFINER` because pg_cron's RLS hides the migrator's jobs from any other role, so it returns counts only (never job commands or response bodies), sits in the `monitoring` schema that PostgREST does not expose, and is executable only by `pg_monitor` members.
- `monitoring.app_*` (092) feed Grafana's Application Usage dashboard under the same rules: `app_entity_counts()`, `app_active_teachers(from, to)`, `app_daily_activity(from, to)` (UTC days), `app_school_activity()`, `app_top_graders(max_rows)` and `app_latest_activity()` return counts, timestamps, school names and display names (or a masked email initial), never row contents. A new dashboard panel over app data gets a new function here, not a direct table query or a `BYPASSRLS` role. 092 also lets `pg_monitor` read `client_logs` (policy `client_logs_monitor_select`) for the Client Diagnostics and Web Vitals dashboards.

## School highlights (109)

- `school_highlight_snapshots` holds one aggregate row per teacher per day (`student_count`, `cefr` level counts, `grammar` per-item `n`/`sum`), pushed by the teacher's client (`SchoolHighlightsSync` → `SchoolHighlightsAdapter`, built by `src/utils/schoolHighlights.ts` from the same aggregators the UI uses). Owner-only RLS, registered in `owner_data_tables()`, pruned after 730 days (`school-highlight-snapshots-cleanup`). It must never gain a student id, name, class or text column — `observabilityStack.test.ts` guards that.
- 119 extends the Application Usage reads: `app_active_teachers(from, to)` now counts a teacher who created a rubric or essay assignment or recorded a grade (it used to count rubric creators only), `app_active_users_daily(from, to)` returns per-UTC-day distinct teachers over trailing 1/7/30 days and students over 7 days, and `app_ui_hidden_items()` counts teachers who hid each Statistics card / Dashboard widget (`user_settings.settings.statisticsHiddenSections`, `dashboardWidgets.hidden`), returning nothing until `hl_min_cohort()` teachers have saved settings. The per-person helpers `teacher_events(since)` and `student_events(since)` are not granted to `pg_monitor`.
- 120 adds storage reads for the same dashboard, same rules: `app_storage_usage()` (objects and bytes per bucket, from `storage.objects` `metadata->>'size'`), `app_storage_daily(from, to)` (bytes uploaded per UTC day and bucket) and `app_table_sizes(max_rows)` (largest `public` tables, indexes and TOAST included). Sizes and counts only: no object names, paths or owners.
- `monitoring.hl_*` feed Grafana's School Highlights dashboard under the same rules as `app_*` (092): `SECURITY DEFINER`, pinned search_path, `pg_monitor` only. They sum each teacher's newest snapshot from the last 60 days per school **id** (`hl_owner_schools()` labels duplicate names with an id suffix) and return only figures with at least `hl_min_cohort()` (5) students behind them: each CEFR level, each grammar item, and weekly activity (a period needs 5 distinct students, only teachers with a recent snapshot count, and a suppressed period is NULL, not 0). A teacher with `user_settings.settings.shareSchoolHighlights = false` is excluded from all of them at once (`hl_shares()`), already-pushed snapshots included. Only the five reporting functions are granted to `pg_monitor`; `hl_current_snapshots()`, `hl_owner_schools()`, `hl_shares()`, `hl_object()` and `hl_min_cohort()` are not, because they return unsuppressed data. Malformed snapshot JSON reads as empty and malformed activity timestamps are skipped (`public.try_timestamptz`), so one bad row never fails a panel. New panels get a new function here, not a direct table query.

## Prior-comment search (113)

- `comment_bank.search_tsv` is a stored generated column (`to_tsvector('dutch', data->>'text')`) behind a GIN index. `pg_trgm` is installed for the dictionary-free `similarity()` tiebreak, but there is no trigram index on the text column: nothing filters on trigram similarity (the RPC filters on `search_tsv`, typo ranking is client-side), so an index would only cost writes. Recreate one in the migration that adds a fuzzy server-side predicate, with its measured plan. The Dutch dictionary is deliberate (#887) and stems English snippets imperfectly — the `similarity()` tiebreak is dictionary-free, so typo'd and English queries still match.
- `search_prior_comments(p_query, p_limit)` is `SECURITY INVOKER` with a pinned `search_path`: RLS scopes the corpus and `owner_id = auth.uid()` keeps school-shared snippets out of "comments I have written". It clamps the limit to 1–50, returns nothing for a blank query, and only `authenticated` may execute it.
- `search_prior_comments` is one indexed pass: `plainto_tsquery` + `ts_rank_cd`, with `0.5 * similarity()` only as a ranking tiebreak. Do not add a second filter or OR a trigram predicate into it — measured over 60k rows that made the planner drop both GIN indexes for a ~590 ms sequential scan. Typo tolerance lives in the client-side ranking (`src/utils/commentRecall.ts`), which runs on the hydrated comment bank either way, so a misspelt word never needs a server-side fallback.
- The grading composer's "similar past comments" box ranks the hydrated comment bank and past criterion comments locally (`src/utils/commentRecall.ts`, same trigram maths) so it works with no connection; when connected, `usePriorCommentSearch` merges the RPC's bank ranking ahead of the local feedback hits. Keep the TypeScript ranking and the SQL in step.

## Retention job

- `live-draft-snapshots-cleanup` (105) deletes `live_draft_snapshots` rows older than 30 days nightly at 03:50. The live monitor stores one essay draft per student per minute, so without the sweep `export_owner_backup()` would carry every lesson ever monitored into every nightly snapshot.
- `anonymize_overdue_students()` runs nightly at 02:00 via pg_cron (scheduled in 038, rewritten in 078). It anonymizes students whose latest `student_rubrics.gradedAt` (any grader) is older than their teacher's school `retention_years`; a teacher's school comes from `profiles.school_id` or `school_members`. Students with a grade whose `gradedAt` cannot be parsed are skipped rather than anonymized. Each run writes one `audit_logs` row (`action = 'retention_anonymize'`, with `anonymized`/`failed`/`skipped_unreadable_date` counts). `e2e/specs/49-retention-anonymization.spec.ts` and `src/__tests__/retentionAnonymization.test.ts` guard it — keep them passing when touching `students`/`student_rubrics` columns.

## Storage buckets

- `attachments` — file attachments for grading (DOCX, PDF, images), `003_storage_buckets.sql`
- `export-templates` — uploaded DOCX export templates (rubric table / style), `003_storage_buckets.sql`
- `essays` — essay submission files, `008_essay_tables.sql`
- `recordings` — speaking-assessment audio recordings, `034_recordings_storage.sql`
- `feedback-audio` — per-criterion voice-feedback audio, kept out of `student_rubrics.data` jsonb (perf, issue #275); the `ScoreEntry` holds only `audioStoragePath`. `069_feedback_audio_storage.sql`. Students get a long-TTL signed URL minted by the teacher at `/feedback/:code` share-link generation time (no anonymous bucket access).
- `scans` — scanned handwriting images (Phase 33), private, 15 MB, images only; `074_scans_storage.sql`. Kept for one academic year — `get_overdue_scans()` (same migration) lists path-bearing scans older than a year, mirroring `get_overdue_attachments()`; `082_scans_sweep_guard.sql` skips rows whose `school_year` has no leading four-digit year so one bad value can't abort the query, and also returns text-only scans (NULL `storage_path`), whose row alone is deleted. Swept nightly by the same `delete-old-attachments` function / `scripts/delete-old-attachments.sh` as attachments
- `backups` — nightly per-owner data dumps (JSON), `048_nightly_backup.sql`

Access is controlled by per-bucket storage policies, which do not all key on the uploader: `attachments` and `export-templates` match the first path folder to `auth.uid()`, while `essays` is keyed on the assignment id in the path (an `essay_assignments` row owned by `auth.uid()`). Check each bucket's migration for its exact rules.

## Edge functions

Located in `supabase/functions/`. Written in TypeScript for Deno.

Current functions:

- `submit-essay` — validates and persists a student essay submission server-side (word-count, expiry, and duplicate-submission checks the client could otherwise bypass)
- `submit-test` — mirrors `submit-essay` for test submissions: server-side expiry check and duplicate-submission guard (backed by the unique index on `student_tests.assignment_id`). Also replays a staircase placement test's `levelPath` for validation and, on success, best-effort recomputes each asked question's Elo `eloRating` (roadmap Phase 25.4 self-calibration) via the `update_test_question_elo()` RPC (roadmap 28.4), sending only the replay inputs (opponent rating, correct flag) rather than a precomputed rating — the RPC applies the delta to whatever `eloRating` the row actually holds once its single atomic `jsonb_set` UPDATE acquires the row lock, so concurrent submissions touching the same question can no longer clobber each other's rating changes (an absolute client-computed replacement would still lose an update here, since it's only correct against the pre-lock snapshot the second caller read before waiting). For a generator-engine placement test (roadmap 27.1) it skips that replay entirely and instead trusts the already-validated `placement_sessions` record written incrementally by `next-placement-question`.
- `get-essay-assignment` — returns the student-facing content of an essay assignment; the only way anonymous/portal students can read assignment content, since direct REST access is blocked
- `get-test-assignment` — mirrors `get-essay-assignment` for test content on a bare share-code link
- `get-seb-config` — builds the Safe Exam Browser settings file for one assignment from `APP_URL` (a real document navigation for the quit URL, the app's URL filter, `plnd` + gzip container), so every device receives identical bytes; `verify_jwt = false` because the random assignment code is the credential and the file holds no secrets
- `next-placement-question` — server-authoritative question picker for a generator-engine placement test (roadmap 27.1): scores the previous answer, updates level/Elo state (per-item, on `question_bank_items` — same no-whole-blob-race approach `submit-test` now also uses via `update_test_question_elo()`), applies any pending teacher level nudge (roadmap 27.2, `placement_sessions.override_direction`), and picks the next question live from the bank
- `notify-student-graded` — emails a student when a teacher saves a grade, if the student has an email on file and SMTP is configured
- `notify-student-message` — emails a student when a teacher sends or replies to a message (same conditions)
- `scheduled-digest` — nightly (pg_cron, migration 059/066); emails each opted-in teacher a summary of unread messages, overdue grading and pending moderation
- `set-student-password` — lets a teacher set/reset a student's login password, as a fallback when school email filters block Supabase's OTP mail
- `delete-old-attachments` — run nightly via Supabase Cron; deletes storage files and metadata rows for attachments past the owner's school retention period, and for handwriting scans older than the current academic year (`get_overdue_scans()`)
- `nightly-backup` — run nightly via Supabase Cron (or a self-hosted scheduler hitting the function URL); dumps each teacher/admin's rows via `export_owner_backup()` into the `backups` bucket. The bundled Docker Compose stack has no functions runtime, so self-hosted deployments use `scripts/backup.sh` instead — see the README's "Nightly cloud backup" section

### Edge function rules

- Use the Deno standard library and `@supabase/supabase-js` only (already available in the Supabase edge runtime).
- Notification emails go out over SMTP through `_deno/mail.ts` (`sendEmail`, `appLink`), which wraps the runtime-neutral client in `_shared/smtp.ts`; bodies come from `_shared/notificationEmails.ts`. Don't add an email library or reuse GoTrue's `generateLink` as a stand-in — it creates a link and sends nothing. Deno-only helpers shared by several functions go in `_deno/`, never `_shared/`.
- Validate the request body and return proper HTTP status codes.
- The service role key is available as `Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')` inside edge functions — never expose it to the client.
- Deploy via: `supabase functions deploy <function-name>`
- Code shared between functions lives in `supabase/functions/_shared/` (imported as `../_shared/<file>.ts`), and the client imports the same files, so the server validates exactly what the student's browser computed. `_shared/` is the **only** implementation of: test auto-scoring and cloze/hot-text parsing (`testScoring.ts`), MST placement routing (`placementRouting.ts`), the staircase/generator CEFR ladder and Elo item calibration (`placementStaircase.ts`), `seededShuffle.ts`, and the SEB settings renderer (`sebConfig.ts`, shared with `src/utils/sebConfig.ts`). `src/utils/testCalc.ts`, `clozeParse.ts`, `placementRouting.ts`, `placementStaircase.ts` and `seededShuffle.ts` re-export them, so never copy this logic into a function or into `src/`. Files in `_shared/` may only import sibling `./*.ts` files and must use no Deno or DOM globals. `npm run typecheck:edge-shared` (run in CI) type-checks them under Deno, and `src/__tests__/sharedEdgeModules.test.ts` blocks copies from being reintroduced.

## Key tables

| Table                       | Purpose                                                                                                                                                                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`                  | User profile, created automatically on signup via trigger                                                                                                                                                                                                                                         |
| `rubrics`                   | Rubric templates owned by a user                                                                                                                                                                                                                                                                  |
| `classes`                   | Class/group records                                                                                                                                                                                                                                                                               |
| `class_members`             | Student–class membership                                                                                                                                                                                                                                                                          |
| `students`                  | Student records (with optional email for portal access)                                                                                                                                                                                                                                           |
| `student_rubrics`           | Grade records (student + rubric + scores); peer reviews are rows with `is_peer_review = true`, not a separate table                                                                                                                                                                               |
| `attachments`               | File attachment metadata                                                                                                                                                                                                                                                                          |
| `grade_scales`              | Custom scoring scale definitions                                                                                                                                                                                                                                                                  |
| `comment_snippets`          | Reusable comment bank entries                                                                                                                                                                                                                                                                     |
| `messages`                  | Student <-> teacher Q&A threads (migration 050), grouped client-side by `(student_id, context_type, context_id)`; portal-authenticated students only                                                                                                                                              |
| `peer_reviews`              | Peer review entries on essay submissions                                                                                                                                                                                                                                                          |
| `comment_bank`              | Shared/library comment bank entries                                                                                                                                                                                                                                                               |
| `export_templates`          | Uploaded DOCX export template metadata                                                                                                                                                                                                                                                            |
| `favorite_standards`        | User-starred Common Standards (CCSS/NGSS) entries                                                                                                                                                                                                                                                 |
| `self_assessments`          | Student CEFR self-assessment records                                                                                                                                                                                                                                                              |
| `speaking_sessions`         | Speaking assessment session records                                                                                                                                                                                                                                                               |
| `scan_metadata`             | Metadata for `scans` storage bucket handwriting images (Phase 33); `school_year` drives the one-academic-year retention sweep                                                                                                                                                                     |
| `recording_metadata`        | Metadata for `recordings` storage bucket audio files                                                                                                                                                                                                                                              |
| `analysis_results`          | Document analysis (OCR/DOCX parsing) results                                                                                                                                                                                                                                                      |
| `user_settings`             | Per-user app settings                                                                                                                                                                                                                                                                             |
| `user_templates`            | Saved rubric templates ("save as template"), synced across devices                                                                                                                                                                                                                                |
| `rubric_shares`             | Rubric sharing grants between users                                                                                                                                                                                                                                                               |
| `essay_assignments`         | Essay prompts created by teachers, one row per shareable link                                                                                                                                                                                                                                     |
| `essay_submissions`         | Student essay submissions for the online student-portal flow (Storage-bucket file paths)                                                                                                                                                                                                          |
| `essay_batch_assignments`   | Teacher's class-assignment bookkeeping (which student was assigned which essay), used by the Activity Dashboard/EssayListPage; distinct from `essay_assignments`                                                                                                                                  |
| `essay_offline_submissions` | Essays imported via a manually pasted share code (fully offline path, no student account); embeds full HTML content, distinct from `essay_submissions`                                                                                                                                            |
| `essay_templates`           | Reusable essay assignment templates                                                                                                                                                                                                                                                               |
| `test_assignments`          | Per-student test assignment records, mirrors `essay_assignments` so the student portal can list assigned tests                                                                                                                                                                                    |
| `tests`                     | Test/quiz definitions (including cloze and hot-text questions)                                                                                                                                                                                                                                    |
| `student_tests`             | Student test attempts and results                                                                                                                                                                                                                                                                 |
| `site_config`               | Site-wide key/value config (public read, admin write)                                                                                                                                                                                                                                             |
| `schools`                   | School/organisation records for multi-user deployments                                                                                                                                                                                                                                            |
| `school_members`            | Membership join table (`profiles` ↔ `schools`; no role column — roles live on `profiles.role`)                                                                                                                                                                                                    |
| `client_logs`               | Client-side error/diagnostic logs                                                                                                                                                                                                                                                                 |
| `audit_logs`                | Audit trail of sensitive actions                                                                                                                                                                                                                                                                  |
| `grading_tasks`             | Async grading job records                                                                                                                                                                                                                                                                         |
| `marketplace_listings`      | Published rubrics, tests, or flashcard decks on the school marketplace, discriminated by `kind`                                                                                                                                                                                                   |
| `marketplace_upvotes`       | Upvotes on marketplace listings                                                                                                                                                                                                                                                                   |
| `question_bank_items`       | Reusable test questions saved outside any one test (roadmap 24.1)                                                                                                                                                                                                                                 |
| `document_comments`         | Inline anchored comments on graded documents (essay/DOCX attachments), grading-side only (roadmap 26.3)                                                                                                                                                                                           |
| `placement_sessions`        | Server-authoritative per-(assignment,student) run state for a generator-engine placement test (roadmap 27.1) — level/Elo trace, asked-item ids, and a one-shot teacher level nudge (roadmap 27.2); written only by `next-placement-question` (service role) or the `set_placement_override()` RPC |
| `comparative_matchups`      | Append-only log of completed comparative-grading matchups (rubric + both student ids); derives the per-student, per-rubric comparison cap (`Rubric.comparativeMatchupLimit`) so it persists across reloads/devices instead of resetting every session                                             |

The full schema is spread across migrations — `001_initial_schema.sql` covers most core tables; see individual `NNN_description.sql` files (named after the feature) for the rest.

## Storage rule (Supabase-primary, offline-capable)

Supabase is the primary store whenever a connection is configured. The app must still start and run without Supabase — `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are optional, and if absent, all sync is silently skipped and `localStorage` is the sole, permanent store — but this local mode is a reduced-capability fallback, not the primary design target.

When a Supabase connection is live, `localStorage` is no longer a permanent duplicate copy — it's only a temporary buffer: writes go to Supabase first (`isOffline()`-gated in the reducer), a failed push falls back to the pending-sync queue as a per-record retry buffer, and `hydrate()` writes a merged snapshot back to `localStorage` purely as an offline-readiness cache, not a live mirror. See root `CLAUDE.md`'s "Storage rule (Supabase-primary, offline-capable)" section for the full mechanics.

Sync logic lives in `src/services/database/StorageSync.ts`. Do not add Supabase calls directly to components or pages — route them through the service adapters in `src/services/database/`.
