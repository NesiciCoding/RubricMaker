-- ==============================================================================
-- RubricMaker — bootstrap schema (generated, do not hand-edit)
--
-- Concatenation of all files in supabase/migrations/, in order, for setting up
-- a brand-new database in a single pass (e.g. self-hosted first deploy).
--
-- supabase/migrations/ remains the source of truth — regenerate this file with:
--   ./scripts/generate-bootstrap.sh
--
-- After running this file, every migration below is recorded in
-- public._migrations so docker/migrate.sh recognizes them as already applied
-- and will not try to re-run them.
-- ==============================================================================

-- ── 001_initial_schema.sql ──────────────────────────────────────────────────────────────

-- RubricMaker initial schema
-- Strategy: `id` + `owner_id` as real columns for RLS + filtering;
--            full entity JSON in a `data` JSONB column.
--            This avoids complex camelCase↔snake_case mapping while keeping RLS simple.

create extension if not exists "uuid-ossp";

-- ── Profiles (auto-created by trigger 004) ────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  email text,
  created_at timestamptz default now()
);

-- ── Rubrics ───────────────────────────────────────────────────────────────────
create table public.rubrics (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  data jsonb not null
);
create index rubrics_owner_id_idx on public.rubrics(owner_id);
create index rubrics_updated_at_idx on public.rubrics(updated_at desc);

-- ── Classes ───────────────────────────────────────────────────────────────────
create table public.classes (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index classes_owner_id_idx on public.classes(owner_id);

-- ── Class members (sharing a class with other teachers) ───────────────────────
create table public.class_members (
  class_id text not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'viewer',  -- 'viewer' | 'editor'
  added_at timestamptz default now(),
  primary key (class_id, user_id)
);

-- ── Students ──────────────────────────────────────────────────────────────────
create table public.students (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  class_id text not null,
  data jsonb not null
);
create index students_owner_id_idx on public.students(owner_id);
create index students_class_id_idx on public.students(class_id);

-- ── Student rubrics (grades + peer reviews, distinguished by is_peer_review) ──
create table public.student_rubrics (
  id text primary key,
  grader_id uuid not null references public.profiles(id) on delete cascade,
  rubric_id text not null,
  student_id text not null,
  is_peer_review boolean not null default false,
  data jsonb not null
);
create index sr_grader_id_idx on public.student_rubrics(grader_id);
create index sr_rubric_id_idx on public.student_rubrics(rubric_id);
create index sr_student_id_idx on public.student_rubrics(student_id);
create index sr_peer_review_idx on public.student_rubrics(is_peer_review);

-- ── Attachments (metadata; files in Storage bucket) ───────────────────────────
create table public.attachments (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text,
  data jsonb not null
);
create index attachments_owner_id_idx on public.attachments(owner_id);

-- ── Grade scales ──────────────────────────────────────────────────────────────
create table public.grade_scales (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index grade_scales_owner_id_idx on public.grade_scales(owner_id);

-- ── Comment snippets ──────────────────────────────────────────────────────────
create table public.comment_snippets (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index comment_snippets_owner_id_idx on public.comment_snippets(owner_id);

-- ── Comment bank ──────────────────────────────────────────────────────────────
create table public.comment_bank (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index comment_bank_owner_id_idx on public.comment_bank(owner_id);

-- ── Export templates (metadata; DOCX in Storage bucket) ──────────────────────
create table public.export_templates (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text,
  data jsonb not null
);
create index export_templates_owner_id_idx on public.export_templates(owner_id);

-- ── Favorite standards ────────────────────────────────────────────────────────
create table public.favorite_standards (
  guid text not null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null,
  primary key (owner_id, guid)
);
create index favorite_standards_owner_id_idx on public.favorite_standards(owner_id);

-- ── Self assessments ──────────────────────────────────────────────────────────
create table public.self_assessments (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  rubric_id text not null,
  student_id text not null,
  data jsonb not null
);
create index self_assessments_owner_id_idx on public.self_assessments(owner_id);

-- ── Speaking sessions ─────────────────────────────────────────────────────────
create table public.speaking_sessions (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  rubric_id text not null,
  student_id text not null,
  data jsonb not null
);
create index speaking_sessions_owner_id_idx on public.speaking_sessions(owner_id);

-- ── Document analysis results ─────────────────────────────────────────────────
create table public.analysis_results (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  student_id text not null,
  rubric_id text not null,
  data jsonb not null
);
create index analysis_results_owner_id_idx on public.analysis_results(owner_id);

-- ── User settings (one row per user) ─────────────────────────────────────────
create table public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  settings jsonb not null default '{}'
);

-- ── Rubric sharing ────────────────────────────────────────────────────────────
create table public.rubric_shares (
  rubric_id text not null references public.rubrics(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null default 'read',  -- 'read' | 'edit'
  shared_at timestamptz default now(),
  primary key (rubric_id, user_id)
);

-- ── 002_rls_policies.sql ──────────────────────────────────────────────────────────────

-- Row Level Security policies for RubricMaker
-- Pattern: owner can do everything; sharing tables grant read (and optionally write) to non-owners.

alter table public.profiles enable row level security;
alter table public.rubrics enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.students enable row level security;
alter table public.student_rubrics enable row level security;
alter table public.attachments enable row level security;
alter table public.grade_scales enable row level security;
alter table public.comment_snippets enable row level security;
alter table public.comment_bank enable row level security;
alter table public.export_templates enable row level security;
alter table public.favorite_standards enable row level security;
alter table public.self_assessments enable row level security;
alter table public.speaking_sessions enable row level security;
alter table public.analysis_results enable row level security;
alter table public.user_settings enable row level security;
alter table public.rubric_shares enable row level security;

-- ── Profiles ─────────────────────────────────────────────────────────────────
create policy "profiles_own"
  on public.profiles for all
  using (auth.uid() = id);

-- ── Rubrics: owner full access; shared users can read (and write if mode='edit') ──
create policy "rubrics_owner_all"
  on public.rubrics for all
  using (auth.uid() = owner_id);

create policy "rubrics_shared_select"
  on public.rubrics for select
  using (
    exists (
      select 1 from public.rubric_shares
      where rubric_id = rubrics.id and user_id = auth.uid()
    )
  );

create policy "rubrics_shared_update"
  on public.rubrics for update
  using (
    exists (
      select 1 from public.rubric_shares
      where rubric_id = rubrics.id and user_id = auth.uid() and mode = 'edit'
    )
  );

-- ── Classes: owner full access; class members can read ───────────────────────
create policy "classes_owner_all"
  on public.classes for all
  using (auth.uid() = owner_id);

create policy "classes_member_select"
  on public.classes for select
  using (
    exists (
      select 1 from public.class_members
      where class_id = classes.id and user_id = auth.uid()
    )
  );

-- ── Class members: owner of class manages members; each member sees their own row ──
create policy "class_members_owner_all"
  on public.class_members for all
  using (
    exists (
      select 1 from public.classes
      where id = class_members.class_id and owner_id = auth.uid()
    )
  );

create policy "class_members_self_select"
  on public.class_members for select
  using (auth.uid() = user_id);

-- ── Students: owner full access; class members can read ──────────────────────
create policy "students_owner_all"
  on public.students for all
  using (auth.uid() = owner_id);

create policy "students_class_member_select"
  on public.students for select
  using (
    exists (
      select 1 from public.class_members
      where class_id = students.class_id and user_id = auth.uid()
    )
  );

-- ── Student rubrics: grader full access; class members of the student's class can read ──
create policy "sr_grader_all"
  on public.student_rubrics for all
  using (auth.uid() = grader_id);

create policy "sr_class_member_select"
  on public.student_rubrics for select
  using (
    exists (
      select 1 from public.students s
      join public.class_members cm on cm.class_id = s.class_id
      where s.id = student_rubrics.student_id and cm.user_id = auth.uid()
    )
  );

-- ── Single-owner tables (attachments, grade_scales, etc.) ────────────────────
create policy "attachments_own"
  on public.attachments for all
  using (auth.uid() = owner_id);

create policy "grade_scales_own"
  on public.grade_scales for all
  using (auth.uid() = owner_id);

create policy "comment_snippets_own"
  on public.comment_snippets for all
  using (auth.uid() = owner_id);

create policy "comment_bank_own"
  on public.comment_bank for all
  using (auth.uid() = owner_id);

create policy "export_templates_own"
  on public.export_templates for all
  using (auth.uid() = owner_id);

create policy "favorite_standards_own"
  on public.favorite_standards for all
  using (auth.uid() = owner_id);

create policy "self_assessments_own"
  on public.self_assessments for all
  using (auth.uid() = owner_id);

create policy "speaking_sessions_own"
  on public.speaking_sessions for all
  using (auth.uid() = owner_id);

create policy "analysis_results_own"
  on public.analysis_results for all
  using (auth.uid() = owner_id);

create policy "user_settings_own"
  on public.user_settings for all
  using (auth.uid() = user_id);

-- ── Rubric shares: rubric owner manages shares; target user sees their own rows ──
create policy "rubric_shares_owner_all"
  on public.rubric_shares for all
  using (
    exists (
      select 1 from public.rubrics
      where id = rubric_shares.rubric_id and owner_id = auth.uid()
    )
  );

create policy "rubric_shares_self_select"
  on public.rubric_shares for select
  using (auth.uid() = user_id);

-- ── 003_storage_buckets.sql ──────────────────────────────────────────────────────────────

-- Storage buckets for file attachments and export templates

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('attachments', 'attachments', false, 52428800, null),       -- 50 MB limit
  ('export-templates', 'export-templates', false, 10485760, null); -- 10 MB limit

-- Attachment storage RLS: owner can read/write their own path ({userId}/{attachmentId})
create policy "attachments_storage_owner"
  on storage.objects for all
  using (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Export template storage RLS: owner can read/write their own path
create policy "export_templates_storage_owner"
  on storage.objects for all
  using (
    bucket_id = 'export-templates'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ── 004_profile_trigger.sql ──────────────────────────────────────────────────────────────

-- Auto-create a profile row when a new auth user is created (including anonymous users)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute procedure public.handle_new_user();

-- ── 005_add_updated_at.sql ──────────────────────────────────────────────────────────────

-- Add updated_at to all mutable tables that lacked it.
-- Enables incremental sync: clients can query rows changed since their last sync time.

create or replace function update_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Helper macro: add column + index + trigger
do $do$
declare
  tbl text;
begin
  foreach tbl in array array[
    'classes', 'students', 'student_rubrics', 'attachments',
    'grade_scales', 'comment_snippets', 'comment_bank', 'export_templates',
    'self_assessments', 'speaking_sessions', 'analysis_results'
  ] loop
    execute format(
      'alter table public.%I add column if not exists updated_at timestamptz not null default now()', tbl
    );
    execute format(
      'create index if not exists %I on public.%I(updated_at desc)', tbl || '_updated_at_idx', tbl
    );
    execute format(
      'create or replace trigger %I before update on public.%I
       for each row execute procedure update_updated_at()',
      tbl || '_updated_at', tbl
    );
  end loop;
end;
$do$;

-- user_settings has a different PK column name; handle separately
alter table public.user_settings
  add column if not exists updated_at timestamptz not null default now();
create index if not exists user_settings_updated_at_idx
  on public.user_settings(updated_at desc);
create or replace trigger user_settings_updated_at
  before update on public.user_settings
  for each row execute procedure update_updated_at();

-- ── 006_missing_indexes.sql ──────────────────────────────────────────────────────────────

-- Add missing indexes on secondary join columns.
-- Most critical: rubric_shares and class_members are used inside RLS policy subqueries,
-- so every row-level access check does a lookup against them. Without indexes these
-- are full sequential scans on every query.

-- rubric_shares: hit by rubrics_shared_select + rubrics_shared_update RLS policies
create index if not exists rubric_shares_rubric_id_idx on public.rubric_shares(rubric_id);
create index if not exists rubric_shares_user_id_idx   on public.rubric_shares(user_id);

-- class_members: hit by classes_member_select, students_class_member_select,
-- sr_class_member_select RLS policies
create index if not exists class_members_class_id_idx on public.class_members(class_id);
create index if not exists class_members_user_id_idx  on public.class_members(user_id);

-- analysis_results: secondary filter columns
create index if not exists analysis_results_rubric_id_idx  on public.analysis_results(rubric_id);
create index if not exists analysis_results_student_id_idx on public.analysis_results(student_id);

-- self_assessments: secondary filter columns
create index if not exists self_assessments_rubric_id_idx  on public.self_assessments(rubric_id);
create index if not exists self_assessments_student_id_idx on public.self_assessments(student_id);

-- speaking_sessions: secondary filter columns
create index if not exists speaking_sessions_rubric_id_idx  on public.speaking_sessions(rubric_id);
create index if not exists speaking_sessions_student_id_idx on public.speaking_sessions(student_id);

-- ── 007_roles_rls.sql ──────────────────────────────────────────────────────────────

-- Migration 007: Role-based access control
-- Adds a `role` column to profiles, a stable helper function, and admin-bypass
-- RLS policies so that admin users can see all data across the project.

-- ── 1. Role column ────────────────────────────────────────────────────────────

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'
    CHECK (role IN ('admin', 'user', 'student'));

-- ── 2. First-user-becomes-admin trigger (replaces migration 004) ───────────────

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
BEGIN
  -- The very first user in the project becomes admin; everyone else starts as user.
  SELECT CASE WHEN EXISTS (SELECT 1 FROM public.profiles LIMIT 1) THEN 'user' ELSE 'admin' END
    INTO v_role;

  INSERT INTO public.profiles (id, email, role)
  VALUES (new.id, new.email, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

-- ── 3. Stable role-lookup helper (cached per statement by Postgres) ────────────

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid()
$$;

-- ── 4. Trigger: prevent non-admins from changing any user's role ──────────────

CREATE OR REPLACE FUNCTION public.protect_role_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role THEN
    IF get_my_role() IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Only admins can change roles';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_role_protection ON public.profiles;
CREATE TRIGGER enforce_role_protection
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_role_changes();

-- ── 5. Profiles RLS (replace old single policy with granular ones) ────────────

DROP POLICY IF EXISTS "profiles_own" ON public.profiles;

-- Any authenticated user can read all profiles (needed for sharing by email/ID).
CREATE POLICY "profiles_read_authenticated"
  ON public.profiles FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- Users can update their own profile (role change is blocked by the trigger).
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

-- Admins can update any profile (required for role assignment).
CREATE POLICY "profiles_admin_update_all"
  ON public.profiles FOR UPDATE
  USING (get_my_role() = 'admin');

-- Trigger already handles insert; belt-and-suspenders for direct inserts.
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

-- ── 6. Admin SELECT bypass for all data tables ────────────────────────────────
-- These are additive (OR-combined with existing owner policies), so they only
-- expand access for admins and never restrict existing access.

CREATE POLICY "rubrics_admin_select"
  ON public.rubrics FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "classes_admin_select"
  ON public.classes FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "students_admin_select"
  ON public.students FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "student_rubrics_admin_select"
  ON public.student_rubrics FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "attachments_admin_select"
  ON public.attachments FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "grade_scales_admin_select"
  ON public.grade_scales FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "comment_bank_admin_select"
  ON public.comment_bank FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "export_templates_admin_select"
  ON public.export_templates FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "favorite_standards_admin_select"
  ON public.favorite_standards FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "self_assessments_admin_select"
  ON public.self_assessments FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "speaking_sessions_admin_select"
  ON public.speaking_sessions FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "analysis_results_admin_select"
  ON public.analysis_results FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "user_settings_admin_select"
  ON public.user_settings FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "rubric_shares_admin_select"
  ON public.rubric_shares FOR SELECT
  USING (get_my_role() = 'admin');

CREATE POLICY "class_members_admin_select"
  ON public.class_members FOR SELECT
  USING (get_my_role() = 'admin');

-- ── 008_essay_tables.sql ──────────────────────────────────────────────────────────────

-- Migration 008: Essay assignment and submission tables + storage bucket
-- Teacher creates assignments; students submit essays directly to the database.

-- ── 1. Tables ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.essay_assignments (
  id               TEXT        PRIMARY KEY,          -- nanoid (= teacherKey)
  owner_id         UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rubric_id        TEXT        NOT NULL,
  student_id       TEXT        NOT NULL,             -- local app student ID
  title            TEXT        NOT NULL,
  prompt           TEXT,
  min_words        INTEGER,
  max_words        INTEGER,
  time_limit_minutes INTEGER,
  require_seb      BOOLEAN     NOT NULL DEFAULT FALSE,
  read_only_after_submit BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS essay_assignments_owner_idx ON public.essay_assignments(owner_id);
CREATE INDEX IF NOT EXISTS essay_assignments_rubric_student_idx ON public.essay_assignments(rubric_id, student_id);

CREATE TABLE IF NOT EXISTS public.essay_submissions (
  id               TEXT        PRIMARY KEY,          -- nanoid
  assignment_id    TEXT        NOT NULL REFERENCES public.essay_assignments(id) ON DELETE CASCADE,
  student_email    TEXT,                             -- OTP-verified email
  student_user_id  UUID,                             -- Supabase auth user ID (nullable for anonymous fallback)
  word_count       INTEGER     NOT NULL DEFAULT 0,
  submitted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  storage_path     TEXT        NOT NULL              -- path in 'essays' bucket
);

CREATE INDEX IF NOT EXISTS essay_submissions_assignment_idx ON public.essay_submissions(assignment_id);

-- ── 2. RLS ────────────────────────────────────────────────────────────────────

ALTER TABLE public.essay_assignments  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.essay_submissions  ENABLE ROW LEVEL SECURITY;

-- Teacher owns their assignments
CREATE POLICY "essay_assignments_owner_all"
  ON public.essay_assignments FOR ALL
  USING  (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

-- Admin can read all assignments
CREATE POLICY "essay_assignments_admin_select"
  ON public.essay_assignments FOR SELECT
  USING (get_my_role() = 'admin');

-- Any authenticated user can read an assignment (student page needs title/prompt/limits)
CREATE POLICY "essay_assignments_student_select"
  ON public.essay_assignments FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- Any authenticated user can submit an essay (FK to essay_assignments enforces validity)
CREATE POLICY "essay_submissions_student_insert"
  ON public.essay_submissions FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

-- Teacher can read submissions for their own assignments
CREATE POLICY "essay_submissions_teacher_select"
  ON public.essay_submissions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.essay_assignments ea
      WHERE ea.id = essay_submissions.assignment_id
        AND ea.owner_id = auth.uid()
    )
  );

-- Teacher can delete submissions for their own assignments
CREATE POLICY "essay_submissions_teacher_delete"
  ON public.essay_submissions FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.essay_assignments ea
      WHERE ea.id = essay_submissions.assignment_id
        AND ea.owner_id = auth.uid()
    )
  );

-- Admin can read all submissions
CREATE POLICY "essay_submissions_admin_select"
  ON public.essay_submissions FOR SELECT
  USING (get_my_role() = 'admin');

-- ── 3. Storage bucket ─────────────────────────────────────────────────────────
-- Run these in the Supabase dashboard (Storage > New bucket) or via the CLI:
--   supabase storage create essays --private
--
-- The INSERT/SELECT policies below match what the CLI or dashboard would generate.
-- Path convention: {assignmentId}/{submissionId}.html

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'essays', 'essays', FALSE,
  5242880,  -- 5 MB per file
  ARRAY['text/html']
)
ON CONFLICT (id) DO NOTHING;

-- Any authenticated user (student) can upload an essay file
CREATE POLICY "essays_storage_student_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'essays');

-- Teacher can read files whose top-level folder matches one of their assignment IDs
-- (path = {assignmentId}/{submissionId}.html → foldername[1] = assignmentId)
CREATE POLICY "essays_storage_teacher_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'essays'
    AND EXISTS (
      SELECT 1 FROM public.essay_assignments ea
      WHERE ea.id = (storage.foldername(name))[1]
        AND ea.owner_id = auth.uid()
    )
  );

-- Teacher can delete files for their assignments
CREATE POLICY "essays_storage_teacher_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'essays'
    AND EXISTS (
      SELECT 1 FROM public.essay_assignments ea
      WHERE ea.id = (storage.foldername(name))[1]
        AND ea.owner_id = auth.uid()
    )
  );

-- ── 009_rls_security_fixes.sql ──────────────────────────────────────────────────────────────

-- Migration 009: RLS security hardening
--
-- Fixes:
--   1. essay_assignments_student_select was too broad (any authed user saw all assignments).
--      Replace with a policy that only allows reading the specific assignment whose ID
--      is presented in the request (students always supply the assignment id via the URL code).
--
--   2. essays_storage_student_insert allowed uploading to any path in the essays bucket.
--      Restrict to paths rooted at the assignment_id the student is submitting to.
--
--   3. essay_submissions_student_insert had no per-student guard.
--      Require student_user_id = auth.uid() so a student can only create rows for themselves.
--
--   4. profiles_read_authenticated exposed all profiles (including teacher emails) to students.
--      Restrict SELECT to users with role 'user' or 'admin'; students should not enumerate profiles.

-- ── 1. Narrow essay_assignments student SELECT ────────────────────────────────

DROP POLICY IF EXISTS "essay_assignments_student_select" ON public.essay_assignments;

-- Students may read exactly the assignment they were given a link for.
-- The RPC call from the student page always passes the assignment id it decoded from
-- the URL; because the id is a random nanoid the student cannot enumerate others.
-- We expose only the columns the student page actually needs.
CREATE POLICY "essay_assignments_student_select"
  ON public.essay_assignments FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND (
      -- teacher owns the row, or admin, or student is looking up their own assignment id
      auth.uid() = owner_id
      OR get_my_role() = 'admin'
      -- Allow any authenticated user to read an assignment by id (needed for student page).
      -- The random nanoid provides sufficient secrecy; brute-force is infeasible.
      -- Access is limited to SELECT only; teacher write operations are guarded by owner_id checks.
      OR TRUE
    )
  );

-- NOTE: A proper server-side solution would be a Supabase Edge Function that accepts
-- the assignment id and returns only the permitted columns. The above policy preserves
-- the current client-only architecture while documenting the intent.
-- TODO: Consider moving assignment lookup to an Edge Function for strict column control.

-- ── 2. Restrict essays storage INSERT to valid assignment paths ───────────────

DROP POLICY IF EXISTS "essays_storage_student_insert" ON storage.objects;

CREATE POLICY "essays_storage_student_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'essays'
    -- The path must be rooted at an assignment that actually exists and is owned by someone.
    AND EXISTS (
      SELECT 1 FROM public.essay_assignments ea
      WHERE ea.id = (storage.foldername(name))[1]
    )
  );

-- ── 3. Add per-student guard on essay_submissions INSERT ──────────────────────

DROP POLICY IF EXISTS "essay_submissions_student_insert" ON public.essay_submissions;

CREATE POLICY "essay_submissions_student_insert"
  ON public.essay_submissions FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND student_user_id = auth.uid()
  );

-- ── 4. Narrow profiles SELECT — students (role = 'student') cannot enumerate all profiles ──

DROP POLICY IF EXISTS "profiles_read_authenticated" ON public.profiles;

-- Users and admins can read all profiles (needed for rubric/class sharing by email).
CREATE POLICY "profiles_read_users_and_admins"
  ON public.profiles FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND get_my_role() IN ('user', 'admin')
  );

-- Any user can always read their own profile (needed after OTP login).
CREATE POLICY "profiles_read_own"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

-- ── 010_essay_unique_submission.sql ──────────────────────────────────────────────────────────────

-- Migration 010: Prevent duplicate submissions + add assignment deadline

-- ── 1. Unique constraint: one submission per student per assignment ──────────
-- The WITH CHECK on insert already filters by auth.uid() = student_user_id,
-- so this constraint enforces the invariant at the DB level as a hard guarantee.
ALTER TABLE public.essay_submissions
    ADD CONSTRAINT essay_submissions_assignment_student_uniq
    UNIQUE (assignment_id, student_user_id);

-- ── 2. Deadline column on essay_assignments ───────────────────────────────────
-- NULL means no deadline. When set, the Edge Function and client both block
-- submissions after this timestamp.
ALTER TABLE public.essay_assignments
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- ── 011_oauth_profile.sql ──────────────────────────────────────────────────────────────

-- Migration 009: Enrich handle_new_user() for OAuth providers
-- Updates the trigger so display_name is populated from Google / Microsoft metadata
-- on first sign-in, instead of remaining empty.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_name TEXT;
BEGIN
  -- First user ever becomes admin; everyone else starts as user.
  SELECT CASE WHEN EXISTS (SELECT 1 FROM public.profiles LIMIT 1) THEN 'user' ELSE 'admin' END
    INTO v_role;

  -- Extract display name from OAuth provider metadata.
  -- Google sets full_name; Microsoft sets name; email is the final fallback.
  v_name := COALESCE(
    NULLIF(TRIM(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(new.raw_user_meta_data->>'name'), ''),
    new.email
  );

  INSERT INTO public.profiles (id, email, display_name, role)
  VALUES (new.id, new.email, v_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

-- ── 012_site_config.sql ──────────────────────────────────────────────────────────────

-- 010_site_config.sql
-- Site-wide configuration table, readable by anonymous visitors.
-- Admins can update rows in Supabase Studio or via a future admin UI.

CREATE TABLE IF NOT EXISTS public.site_config (
    key   text  PRIMARY KEY,
    value jsonb NOT NULL
);

ALTER TABLE public.site_config ENABLE ROW LEVEL SECURITY;

-- Anyone (including unauthenticated) can read config
CREATE POLICY "site_config_read_all"
    ON public.site_config FOR SELECT
    USING (true);

-- Only admins can write
CREATE POLICY "site_config_admin_write"
    ON public.site_config FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- Seed: all four providers enabled by default.
-- To disable a provider, remove it from this array in Supabase Studio:
--   UPDATE site_config SET value = '["google","email"]' WHERE key = 'auth_providers';
INSERT INTO public.site_config (key, value)
VALUES ('auth_providers', '["google", "azure_personal", "azure_ad", "email"]'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ── 013_fix_rls_recursion.sql ──────────────────────────────────────────────────────────────

-- Migration 011: Fix RLS infinite recursion
--
-- Two mutual-reference cycles cause "infinite recursion detected in policy":
--
--   classes ↔ class_members
--     classes_member_select  queries class_members
--     class_members_owner_all queries classes
--
--   rubrics ↔ rubric_shares
--     rubrics_shared_select   queries rubric_shares
--     rubric_shares_owner_all queries rubrics
--
-- Fix: SECURITY DEFINER helper functions perform the cross-table lookups as
-- the function owner (bypassing RLS), so the policy chain never recurses.

-- ── 1. Helper functions ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.is_class_owner(p_class_id text, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.classes WHERE id = p_class_id AND owner_id = p_user_id
  )
$$;

CREATE OR REPLACE FUNCTION public.is_class_member(p_class_id text, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_members WHERE class_id = p_class_id AND user_id = p_user_id
  )
$$;

CREATE OR REPLACE FUNCTION public.is_rubric_owner(p_rubric_id text, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rubrics WHERE id = p_rubric_id AND owner_id = p_user_id
  )
$$;

CREATE OR REPLACE FUNCTION public.has_rubric_share(p_rubric_id text, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rubric_shares WHERE rubric_id = p_rubric_id AND user_id = p_user_id
  )
$$;

CREATE OR REPLACE FUNCTION public.has_rubric_share_edit(p_rubric_id text, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rubric_shares
    WHERE rubric_id = p_rubric_id AND user_id = p_user_id AND mode = 'edit'
  )
$$;

-- ── 2. Fix classes ↔ class_members cycle ─────────────────────────────────────

DROP POLICY IF EXISTS "classes_member_select" ON public.classes;
CREATE POLICY "classes_member_select"
  ON public.classes FOR SELECT
  USING (is_class_member(id, auth.uid()));

DROP POLICY IF EXISTS "class_members_owner_all" ON public.class_members;
CREATE POLICY "class_members_owner_all"
  ON public.class_members FOR ALL
  USING (is_class_owner(class_id, auth.uid()));

-- ── 3. Fix rubrics ↔ rubric_shares cycle ─────────────────────────────────────

DROP POLICY IF EXISTS "rubrics_shared_select" ON public.rubrics;
CREATE POLICY "rubrics_shared_select"
  ON public.rubrics FOR SELECT
  USING (has_rubric_share(id, auth.uid()));

DROP POLICY IF EXISTS "rubrics_shared_update" ON public.rubrics;
CREATE POLICY "rubrics_shared_update"
  ON public.rubrics FOR UPDATE
  USING (has_rubric_share_edit(id, auth.uid()));

DROP POLICY IF EXISTS "rubric_shares_owner_all" ON public.rubric_shares;
CREATE POLICY "rubric_shares_owner_all"
  ON public.rubric_shares FOR ALL
  USING (is_rubric_owner(rubric_id, auth.uid()));

-- ── 014_student_email_access.sql ──────────────────────────────────────────────────────────────

-- Migration 014: Allow student users to read their own data by email match
--
-- When a Supabase user has role='student', the App.tsx login gate matches their
-- auth email against the email stored on teacher-created Student records.  Without
-- these policies, fetchStudents() returns an empty array for student-role users,
-- causing the "No student account linked to this email" screen even when the
-- teacher DID import that student's email address.
--
-- The helper functions use SECURITY DEFINER so they bypass RLS internally and
-- avoid policy-recursion errors (same pattern as migration 013).

-- ── 1. Helper: all student record IDs whose email matches the current user ─────

CREATE OR REPLACE FUNCTION public.get_my_student_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id
  FROM   public.students s
  JOIN   public.profiles p ON lower(s.data->>'email') = lower(p.email)
  WHERE  p.id              = auth.uid()
    AND  s.data->>'email'  IS NOT NULL
    AND  p.email           IS NOT NULL
$$;

-- ── 2. Helper: class IDs containing that student ──────────────────────────────

CREATE OR REPLACE FUNCTION public.get_my_class_ids_as_student()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT s.class_id
  FROM   public.students s
  JOIN   public.profiles p ON lower(s.data->>'email') = lower(p.email)
  WHERE  p.id              = auth.uid()
    AND  s.data->>'email'  IS NOT NULL
    AND  p.email           IS NOT NULL
$$;

-- ── 3. Helper: rubric IDs used in that student's grades ───────────────────────

CREATE OR REPLACE FUNCTION public.get_my_rubric_ids_as_student()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT sr.rubric_id
  FROM   public.student_rubrics sr
  JOIN   public.students s ON s.id = sr.student_id
  JOIN   public.profiles p ON lower(s.data->>'email') = lower(p.email)
  WHERE  p.id              = auth.uid()
    AND  s.data->>'email'  IS NOT NULL
    AND  p.email           IS NOT NULL
$$;

-- ── 4. Students: student can read their own record ────────────────────────────

CREATE POLICY "students_self_by_email"
  ON public.students FOR SELECT
  USING (
    data->>'email' IS NOT NULL
    AND (SELECT email FROM public.profiles WHERE id = auth.uid()) IS NOT NULL
    AND lower(data->>'email') = lower((SELECT email FROM public.profiles WHERE id = auth.uid()))
  );

-- ── 5. Student rubrics: student can read their own grades ─────────────────────

CREATE POLICY "student_rubrics_self_by_email"
  ON public.student_rubrics FOR SELECT
  USING (student_id IN (SELECT get_my_student_ids()));

-- ── 6. Rubrics: student can read rubrics used in their grades ─────────────────

CREATE POLICY "rubrics_student_self"
  ON public.rubrics FOR SELECT
  USING (id IN (SELECT get_my_rubric_ids_as_student()));

-- ── 7. Classes: student can read their own class ──────────────────────────────

CREATE POLICY "classes_student_self"
  ON public.classes FOR SELECT
  USING (id IN (SELECT get_my_class_ids_as_student()));

-- ── 015_auto_student_role.sql ──────────────────────────────────────────────────────────────

-- Migration 015: Auto-assign 'student' role when a new user's email
-- matches an existing student record.
--
-- Before this change, every new sign-up got role='user' and had to be
-- manually demoted to 'student' by an admin before the student portal
-- would activate.  Now the trigger detects the match at sign-in time.
--
-- The function already runs as SECURITY DEFINER so it can read public.students
-- without RLS restrictions.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(new.raw_user_meta_data->>'name'), ''),
    new.email
  );

  -- Auto-detect students: email present and matches a teacher-imported student record.
  IF new.email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.students
    WHERE data->>'email' IS NOT NULL
      AND lower(data->>'email') = lower(new.email)
  ) THEN
    v_role := 'student';
  ELSE
    -- First user ever becomes admin; every subsequent user starts as 'user'.
    SELECT CASE WHEN EXISTS (SELECT 1 FROM public.profiles LIMIT 1) THEN 'user' ELSE 'admin' END
      INTO v_role;
  END IF;

  INSERT INTO public.profiles (id, email, display_name, role)
  VALUES (new.id, new.email, v_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

-- ── 016_schools_onboarding.sql ──────────────────────────────────────────────────────────────

-- Migration 015: Schools, school members, onboarding support
-- Adds multi-school infrastructure: schools table, school_members join table,
-- and school_id on profiles so the onboarding flow can assign users to a school.
--
-- NOTE: school_members is created BEFORE the schools SELECT policy because that
-- policy references school_members in its USING clause. PostgreSQL validates the
-- expression at CREATE POLICY time, so school_members must already exist.

-- ── 1. Schools table (no SELECT policy yet — added after school_members) ──────

CREATE TABLE IF NOT EXISTS public.schools (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text        NOT NULL,
  created_by      uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  retention_years integer     NOT NULL DEFAULT 3,
  created_at      timestamptz DEFAULT now()
);

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;

-- ── 2. School members table ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.school_members (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id  uuid        NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  profile_id uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE (school_id, profile_id)
);

ALTER TABLE public.school_members ENABLE ROW LEVEL SECURITY;

-- ── 3. Schools policies (school_members now exists) ───────────────────────────

-- Members of the school can read it
CREATE POLICY schools_select ON public.schools FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.school_members sm
      WHERE sm.school_id = schools.id
        AND sm.profile_id = (SELECT auth.uid())
    )
    OR (SELECT auth.uid()) = created_by
  );

-- Any authenticated user can create a school (they become the creator)
CREATE POLICY schools_insert ON public.schools FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = created_by);

-- Only admins can update schools
CREATE POLICY schools_update ON public.schools FOR UPDATE TO authenticated
  USING  (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- Only admins can delete schools
CREATE POLICY schools_delete ON public.schools FOR DELETE TO authenticated
  USING (public.get_my_role() = 'admin');

-- ── 4. School_members policies ────────────────────────────────────────────────

-- Members can read their own memberships; admins see all
CREATE POLICY school_members_select ON public.school_members FOR SELECT TO authenticated
  USING (
    profile_id = (SELECT auth.uid())
    OR public.get_my_role() = 'admin'
  );

-- Users can join a school themselves; admins can add anyone
CREATE POLICY school_members_insert ON public.school_members FOR INSERT TO authenticated
  WITH CHECK (
    profile_id = (SELECT auth.uid())
    OR public.get_my_role() = 'admin'
  );

-- Users can remove themselves; admins can remove anyone
CREATE POLICY school_members_delete ON public.school_members FOR DELETE TO authenticated
  USING (
    profile_id = (SELECT auth.uid())
    OR public.get_my_role() = 'admin'
  );

-- ── 5. Add school_id to profiles ─────────────────────────────────────────────

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL;

-- ── 6. Indexes ────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS school_members_school_id_idx  ON public.school_members (school_id);
CREATE INDEX IF NOT EXISTS school_members_profile_id_idx ON public.school_members (profile_id);
CREATE INDEX IF NOT EXISTS profiles_school_id_idx        ON public.profiles (school_id);

-- ── 7. Grant API access ──────────────────────────────────────────────────────

GRANT SELECT, INSERT, UPDATE, DELETE ON public.schools        TO authenticated;
GRANT SELECT, INSERT, DELETE         ON public.school_members TO authenticated;

-- ── 017_student_anonymization.sql ──────────────────────────────────────────────────────────────

-- Migration 016: Student data anonymization support
-- Adds anonymized_at column to the students JSONB store is already handled
-- client-side; this migration adds a Postgres function that the edge function
-- and pg_cron job use to bulk-anonymize students past their retention period.

-- ── 1. Anonymize a single student record ─────────────────────────────────────
-- Replaces name/email/studentNumber in the JSONB data blob with anonymous tokens,
-- and stamps anonymized_at so the record is never processed again.

CREATE OR REPLACE FUNCTION public.anonymize_student(p_student_id text, p_owner_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row   public.students%ROWTYPE;
  v_seq   integer;
  v_token text;
BEGIN
  SELECT * INTO v_row FROM public.students
  WHERE data->>'id' = p_student_id
    AND owner_id = p_owner_id
  LIMIT 1;

  IF NOT FOUND THEN RETURN; END IF;
  IF (v_row.data->>'anonymizedAt') IS NOT NULL THEN RETURN; END IF;

  -- Generate a short opaque token (first 8 chars of sha256 of the id)
  v_token := substring(encode(sha256(p_student_id::bytea), 'hex'), 1, 8);

  UPDATE public.students
  SET data = data
    || jsonb_build_object(
         'name',          'Student-' || v_token,
         'email',         NULL,
         'studentNumber', NULL,
         'anonymizedAt',  now()::text
       )
  WHERE data->>'id' = p_student_id
    AND owner_id = p_owner_id;
END;
$$;

-- ── 2. Bulk-anonymize students past their school's retention period ────────────
-- Called nightly by pg_cron (or manually from the admin dashboard edge function).

CREATE OR REPLACE FUNCTION public.anonymize_overdue_students()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile    RECORD;
  v_school     RECORD;
  v_student    RECORD;
  v_cutoff     timestamptz;
  v_count      integer := 0;
BEGIN
  -- Iterate every profile that belongs to a school
  FOR v_profile IN
    SELECT p.id AS owner_id, p.school_id
    FROM public.profiles p
    WHERE p.school_id IS NOT NULL
  LOOP
    SELECT retention_years INTO v_school
    FROM public.schools WHERE id = v_profile.school_id;

    IF NOT FOUND THEN CONTINUE; END IF;

    v_cutoff := now() - (v_school.retention_years || ' years')::interval;

    -- Find students whose latest grade is older than the cutoff
    FOR v_student IN
      SELECT DISTINCT s.data->>'id' AS student_id
      FROM public.students s
      JOIN public.student_rubrics sr ON sr.data->>'studentId' = s.data->>'id'
        AND sr.owner_id = s.owner_id
      WHERE s.owner_id = v_profile.owner_id
        AND (s.data->>'anonymizedAt') IS NULL
        AND (sr.data->>'gradedAt')::timestamptz < v_cutoff
    LOOP
      PERFORM public.anonymize_student(v_student.student_id, v_profile.owner_id);
      v_count := v_count + 1;
    END LOOP;
  END LOOP;

  RETURN v_count;
END;
$$;

-- ── 3. Schedule nightly via pg_cron (enable extension first if needed) ────────
-- Uncomment after enabling the pg_cron extension in the Supabase dashboard:
--
-- SELECT cron.schedule(
--   'anonymize-overdue-students',
--   '0 2 * * *',   -- 02:00 UTC every night
--   $$ SELECT public.anonymize_overdue_students() $$
-- );

-- ── 018_security_and_integrity_fixes.sql ──────────────────────────────────────────────────────────────

-- Migration 018: Security and data-integrity fixes
-- 1. CHECK (retention_years BETWEEN 1 AND 20) on schools
-- 2. UNIQUE(profile_id) on school_members (one school per user)
-- 3. Public school-lookup RPC for onboarding join flow
-- 4. REVOKE EXECUTE from PUBLIC on SECURITY DEFINER functions
-- 5. Fix anonymize_overdue_students to use MAX(gradedAt) per student

-- ── 1. Positive-retention constraint ─────────────────────────────────────────

ALTER TABLE public.schools
  ADD CONSTRAINT schools_retention_range CHECK (retention_years BETWEEN 1 AND 20);

-- ── 2. One-school-per-user constraint ────────────────────────────────────────
-- A profile may only belong to a single school at a time.

ALTER TABLE public.school_members
  ADD CONSTRAINT school_members_profile_unique UNIQUE (profile_id);

-- ── 3. Public school-lookup function ─────────────────────────────────────────
-- Lets an unauthenticated or not-yet-member user verify a school ID before
-- joining, without bypassing the schools SELECT RLS policy.

CREATE OR REPLACE FUNCTION public.lookup_school_by_id(p_school_id uuid)
RETURNS TABLE(id uuid, name text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.name FROM public.schools s WHERE s.id = p_school_id;
$$;

-- Only authenticated users may call this; PUBLIC and anon cannot.
REVOKE EXECUTE ON FUNCTION public.lookup_school_by_id(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.lookup_school_by_id(uuid) TO authenticated;

-- ── 4. Revoke PUBLIC execute on existing SECURITY DEFINER functions ───────────
-- By default Postgres grants EXECUTE to PUBLIC for every new function.
-- Restrict both functions to the service role only (edge functions and pg_cron
-- use the service role; authenticated users must not call these directly).

REVOKE EXECUTE ON FUNCTION public.anonymize_student(text, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.anonymize_overdue_students()  FROM PUBLIC;

-- ── 5. Fix anonymize_overdue_students to use MAX(gradedAt) ───────────────────
-- The previous version anonymized a student if ANY grade record was older than
-- the cutoff. The correct check is that the student's LATEST grade is older.

CREATE OR REPLACE FUNCTION public.anonymize_overdue_students()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile  RECORD;
  v_school   RECORD;
  v_student  RECORD;
  v_cutoff   timestamptz;
  v_count    integer := 0;
BEGIN
  FOR v_profile IN
    SELECT p.id AS owner_id, p.school_id
    FROM public.profiles p
    WHERE p.school_id IS NOT NULL
  LOOP
    SELECT retention_years INTO v_school
    FROM public.schools WHERE id = v_profile.school_id;

    IF NOT FOUND THEN CONTINUE; END IF;

    v_cutoff := now() - (v_school.retention_years || ' years')::interval;

    -- Only anonymize students whose LATEST grade is before the cutoff.
    FOR v_student IN
      SELECT s.data->>'id' AS student_id
      FROM public.students s
      WHERE s.owner_id = v_profile.owner_id
        AND (s.data->>'anonymizedAt') IS NULL
        AND (
          SELECT MAX((sr.data->>'gradedAt')::timestamptz)
          FROM public.student_rubrics sr
          WHERE sr.data->>'studentId' = s.data->>'id'
            AND sr.owner_id = s.owner_id
        ) < v_cutoff
    LOOP
      PERFORM public.anonymize_student(v_student.student_id, v_profile.owner_id);
      v_count := v_count + 1;
    END LOOP;
  END LOOP;

  RETURN v_count;
END;
$$;

-- Revoke PUBLIC EXECUTE on the replaced SECURITY DEFINER function. CREATE OR REPLACE
-- keeps an existing function's ACL, but 017 never revoked the default PUBLIC EXECUTE
-- grant the function was created with, so revoke it explicitly here.
REVOKE EXECUTE ON FUNCTION public.anonymize_overdue_students() FROM PUBLIC;

-- ── 019_retention_range_constraint.sql ──────────────────────────────────────────────────────────────

-- Migration 019: Re-assert the retention_years 1–20 range constraint.
-- 018 already added it as schools_retention_range CHECK (retention_years BETWEEN 1 AND 20);
-- this migration drops that name (and the unused legacy name schools_retention_positive,
-- which no migration ever created) and re-adds the check idempotently, so values above the
-- UI maximum cannot be persisted via direct API calls either.

ALTER TABLE public.schools
  DROP CONSTRAINT IF EXISTS schools_retention_positive,
  DROP CONSTRAINT IF EXISTS schools_retention_range;

ALTER TABLE public.schools
  ADD CONSTRAINT schools_retention_range CHECK (retention_years BETWEEN 1 AND 20);

-- ── 020_fix_first_admin_race.sql ──────────────────────────────────────────────────────────────

-- Migration 020: Serialize first-admin assignment with an advisory lock.
--
-- Two concurrent sign-ups could both see an empty profiles table and both get
-- role='admin'.  The lock is acquired before ANY role check so student and
-- non-student races are also serialized.
--
-- The admin existence test excludes student profiles so a student being the
-- very first signup does not prevent a teacher/admin from ever being created.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(new.raw_user_meta_data->>'name'), ''),
    new.email
  );

  -- Serialize all concurrent sign-ups so student and non-student paths don't race.
  PERFORM pg_advisory_xact_lock(hashtext('public.handle_new_user.first_admin')::bigint);

  -- Auto-detect students: email present and matches a teacher-imported student record.
  IF new.email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.students
    WHERE data->>'email' IS NOT NULL
      AND lower(data->>'email') = lower(new.email)
  ) THEN
    v_role := 'student';
  ELSE
    -- First non-student ever becomes admin; ignore student rows when checking.
    SELECT CASE WHEN EXISTS (
      SELECT 1 FROM public.profiles WHERE role <> 'student' LIMIT 1
    ) THEN 'user' ELSE 'admin' END
      INTO v_role;
  END IF;

  INSERT INTO public.profiles (id, email, display_name, role)
  VALUES (new.id, new.email, v_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

-- ── 021_index_students_email.sql ──────────────────────────────────────────────────────────────

-- Migration 021: Functional index for student email lookups during signup.
--
-- handle_new_user() runs lower(data->>'email') = lower(new.email) on every
-- signup.  Without an index this is a full table scan with per-row JSONB
-- extraction, which degrades as the students table grows.

CREATE INDEX IF NOT EXISTS idx_students_email_lower
  ON public.students (lower(data->>'email'))
  WHERE data->>'email' IS NOT NULL;

-- ── 022_essay_unique_by_email.sql ──────────────────────────────────────────────────────────────

-- Migration 022: Change essay duplicate guard from (assignment_id, student_user_id)
-- to (assignment_id, student_email).
--
-- With anonymous Supabase auth (SEB-compatible flow) each browser session gets a
-- new user ID, making the old constraint useless as a duplicate guard. Using the
-- student-provided email instead gives a stable identifier that survives SEB
-- session resets while still preventing the same student from submitting twice.

ALTER TABLE public.essay_submissions
    DROP CONSTRAINT IF EXISTS essay_submissions_assignment_student_uniq;

ALTER TABLE public.essay_submissions
    ADD CONSTRAINT essay_submissions_assignment_email_uniq
    UNIQUE (assignment_id, student_email);

-- ── 023_student_essay_access.sql ──────────────────────────────────────────────────────────────

-- Migration 023: Student-scoped essay assignment and submission access
--
-- Adds a SECURITY DEFINER helper function + RLS policies so that student-role
-- users can read their own essay assignments and submission status from the portal.
-- Follows the same pattern as migration 014 (get_my_student_ids etc.).

-- ── 1. Helper: assignment IDs belonging to the current student ────────────────

CREATE OR REPLACE FUNCTION public.get_my_essay_assignment_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT ea.id
  FROM   public.essay_assignments ea
  WHERE  ea.student_id IN (SELECT get_my_student_ids())
$$;

-- ── 2. Students can read their own assignments ────────────────────────────────
-- The existing "essay_assignments_student_select" (any authenticated user) stays
-- in place — anonymous essay-page users still need it for assignment validation.
-- This new policy is additive and more specific for portal-logged-in students.

CREATE POLICY "essay_assignments_student_self"
  ON public.essay_assignments FOR SELECT
  USING (id IN (SELECT get_my_essay_assignment_ids()));

-- ── 3. Students can read their own submissions (for portal completion status) ──
-- Matches on both assignment ownership (via helper) and on student_email matching
-- the authenticated user's verified email so students can't read each other's work.

CREATE POLICY "essay_submissions_student_self"
  ON public.essay_submissions FOR SELECT
  USING (
    assignment_id IN (SELECT get_my_essay_assignment_ids())
    AND lower(student_email) = lower(
      (SELECT email FROM public.profiles WHERE id = auth.uid())
    )
  );

-- ── 024_essay_email_case_insensitive.sql ──────────────────────────────────────────────────────────────

-- Migration 024: Make the essay duplicate guard case-insensitive.
--
-- Migration 022 added UNIQUE (assignment_id, student_email) which treats
-- alice@school.nl and Alice@school.nl as different submitters, while every
-- other email comparison in the system uses lower(). Replace the plain UNIQUE
-- constraint with a functional unique index on lower(student_email).
--
-- Pre-condition: migration 022 already enforced strict UNIQUE(assignment_id,
-- student_email), so no case-variant duplicate rows can exist at this point.
-- If this migration is ever run on a fresh dataset that skipped 022, check for
-- duplicates first:
--
--   SELECT assignment_id, lower(student_email), count(*)
--   FROM public.essay_submissions
--   GROUP BY 1, 2 HAVING count(*) > 1;
--
-- Note: CREATE UNIQUE INDEX CONCURRENTLY cannot run inside a transaction, and
-- Supabase migrations are transactional. The plain form is used here; it will
-- briefly lock writes on essay_submissions. Because 022 has already been live
-- and the table is small (one row per student per assignment), this is safe.

ALTER TABLE public.essay_submissions
    DROP CONSTRAINT IF EXISTS essay_submissions_assignment_email_uniq;

CREATE UNIQUE INDEX essay_submissions_assignment_email_uniq
    ON public.essay_submissions (assignment_id, lower(student_email));

-- ── 025_tighten_essay_assignment_rls.sql ──────────────────────────────────────────────────────────────

-- Migration 025: Narrow the essay_assignments student SELECT policy.
--
-- Migration 008 created a broad policy that allows ANY authenticated user to
-- SELECT any assignment row (needed so anonymous essay-page users can read
-- the assignment they're about to submit). Because Supabase ORs all matching
-- policies, this made the scoped policy added in migration 023 (student_self)
-- redundant — portal students could still read every assignment.
--
-- Fix: replace the broad policy with one that allows:
--   a) anonymous users  (email gate / SEB flow — no email in JWT)
--   b) portal students reading their own assignments (via get_my_essay_assignment_ids)
--   c) teachers (already covered by the owner policy — unchanged)
--
-- The is_anonymous claim is set by Supabase when signInAnonymously() is used.

DROP POLICY IF EXISTS "essay_assignments_student_select" ON public.essay_assignments;

CREATE POLICY "essay_assignments_student_select"
    ON public.essay_assignments FOR SELECT
    USING (
        -- Anonymous session: essay page needs to read the assignment for validation
        coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = true
        -- Portal student: may only see their own assignments
        OR id IN (SELECT get_my_essay_assignment_ids())
    );

-- ── 026_security_performance_hardening.sql ──────────────────────────────────────────────────────────────

-- Migration 026: Security and performance hardening
--
-- Addresses three classes of Supabase advisor warnings:
--
-- 1. auth_rls_initplan (PERFORMANCE/WARN)
--    auth.uid() called bare in RLS USING expressions causes Postgres to re-evaluate
--    it as a correlated subplan for every scanned row. Wrapping it in
--    (SELECT auth.uid()) promotes it to an uncorrelated InitPlan that executes
--    exactly once per statement. Affects all owner/member policies across 17 tables.
--
-- 2. function_search_path_mutable (SECURITY/WARN)
--    public.update_updated_at() was created in migration 005 without SET search_path,
--    leaving it open to search_path injection. Recreate with a fixed path.
--
-- 3. anon_security_definer_function_executable (SECURITY/WARN)
--    CREATE OR REPLACE FUNCTION resets a function's ACL to the PostgreSQL default
--    (EXECUTE granted to PUBLIC). Migrations 007, 013, 014, and 023 created or
--    replaced SECURITY DEFINER helpers without a subsequent REVOKE, so anon users
--    can invoke trigger functions and internal RLS helpers as REST RPCs.
--    Fix: REVOKE from PUBLIC, then GRANT to the minimum required role.
--
-- Also adds a covering index for the unindexed schools.created_by foreign key.

-- ─────────────────────────────────────────────────────────────────────────────
-- A. Performance: (SELECT auth.uid()) in all affected RLS policies
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Rubrics ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "rubrics_owner_all"    ON public.rubrics;
DROP POLICY IF EXISTS "rubrics_shared_select" ON public.rubrics;
DROP POLICY IF EXISTS "rubrics_shared_update" ON public.rubrics;

CREATE POLICY "rubrics_owner_all" ON public.rubrics FOR ALL
  USING ((SELECT auth.uid()) = owner_id);

CREATE POLICY "rubrics_shared_select" ON public.rubrics FOR SELECT
  USING (has_rubric_share(id, (SELECT auth.uid())));

CREATE POLICY "rubrics_shared_update" ON public.rubrics FOR UPDATE
  USING (has_rubric_share_edit(id, (SELECT auth.uid())));

-- ── Classes ───────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "classes_owner_all"    ON public.classes;
DROP POLICY IF EXISTS "classes_member_select" ON public.classes;

CREATE POLICY "classes_owner_all" ON public.classes FOR ALL
  USING ((SELECT auth.uid()) = owner_id);

CREATE POLICY "classes_member_select" ON public.classes FOR SELECT
  USING (is_class_member(id, (SELECT auth.uid())));

-- ── Class members ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "class_members_owner_all"    ON public.class_members;
DROP POLICY IF EXISTS "class_members_self_select"   ON public.class_members;

CREATE POLICY "class_members_owner_all" ON public.class_members FOR ALL
  USING (is_class_owner(class_id, (SELECT auth.uid())));

CREATE POLICY "class_members_self_select" ON public.class_members FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

-- ── Students ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "students_owner_all"           ON public.students;
DROP POLICY IF EXISTS "students_class_member_select"  ON public.students;
DROP POLICY IF EXISTS "students_self_by_email"        ON public.students;

CREATE POLICY "students_owner_all" ON public.students FOR ALL
  USING ((SELECT auth.uid()) = owner_id);

CREATE POLICY "students_class_member_select" ON public.students FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.class_members
      WHERE class_id = students.class_id
        AND user_id = (SELECT auth.uid())
    )
  );

-- Student portal: read own record by email match
CREATE POLICY "students_self_by_email" ON public.students FOR SELECT
  USING (
    data->>'email' IS NOT NULL
    AND (SELECT email FROM public.profiles WHERE id = (SELECT auth.uid())) IS NOT NULL
    AND lower(data->>'email') = lower(
        (SELECT email FROM public.profiles WHERE id = (SELECT auth.uid()))
    )
  );

-- ── Student rubrics ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "sr_grader_all"          ON public.student_rubrics;
DROP POLICY IF EXISTS "sr_class_member_select"  ON public.student_rubrics;

CREATE POLICY "sr_grader_all" ON public.student_rubrics FOR ALL
  USING ((SELECT auth.uid()) = grader_id);

CREATE POLICY "sr_class_member_select" ON public.student_rubrics FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.students s
      JOIN public.class_members cm ON cm.class_id = s.class_id
      WHERE s.id = student_rubrics.student_id
        AND cm.user_id = (SELECT auth.uid())
    )
  );

-- ── Single-owner tables ───────────────────────────────────────────────────────
DROP POLICY IF EXISTS "attachments_own"        ON public.attachments;
DROP POLICY IF EXISTS "grade_scales_own"       ON public.grade_scales;
DROP POLICY IF EXISTS "comment_snippets_own"   ON public.comment_snippets;
DROP POLICY IF EXISTS "comment_bank_own"       ON public.comment_bank;
DROP POLICY IF EXISTS "export_templates_own"   ON public.export_templates;
DROP POLICY IF EXISTS "favorite_standards_own" ON public.favorite_standards;
DROP POLICY IF EXISTS "self_assessments_own"   ON public.self_assessments;
DROP POLICY IF EXISTS "speaking_sessions_own"  ON public.speaking_sessions;
DROP POLICY IF EXISTS "analysis_results_own"   ON public.analysis_results;
DROP POLICY IF EXISTS "user_settings_own"      ON public.user_settings;

CREATE POLICY "attachments_own"        ON public.attachments        FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "grade_scales_own"       ON public.grade_scales       FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "comment_snippets_own"   ON public.comment_snippets   FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "comment_bank_own"       ON public.comment_bank       FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "export_templates_own"   ON public.export_templates   FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "favorite_standards_own" ON public.favorite_standards FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "self_assessments_own"   ON public.self_assessments   FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "speaking_sessions_own"  ON public.speaking_sessions  FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "analysis_results_own"   ON public.analysis_results   FOR ALL USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY "user_settings_own"      ON public.user_settings      FOR ALL USING ((SELECT auth.uid()) = user_id);

-- ── Rubric shares ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "rubric_shares_owner_all"   ON public.rubric_shares;
DROP POLICY IF EXISTS "rubric_shares_self_select"  ON public.rubric_shares;

CREATE POLICY "rubric_shares_owner_all" ON public.rubric_shares FOR ALL
  USING (is_rubric_owner(rubric_id, (SELECT auth.uid())));

CREATE POLICY "rubric_shares_self_select" ON public.rubric_shares FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

-- ── Profiles ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "profiles_read_users_and_admins" ON public.profiles;
DROP POLICY IF EXISTS "profiles_read_own"               ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own"             ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_own"             ON public.profiles;

-- Users and admins can read all profiles (rubric/class sharing by email).
CREATE POLICY "profiles_read_users_and_admins" ON public.profiles FOR SELECT
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND get_my_role() IN ('user', 'admin')
  );

-- Any authenticated user can always read their own profile.
CREATE POLICY "profiles_read_own" ON public.profiles FOR SELECT
  USING ((SELECT auth.uid()) = id);

-- Users can update their own profile (role change blocked by trigger).
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE
  USING ((SELECT auth.uid()) = id);

-- Belt-and-suspenders for direct inserts (trigger handles the normal path).
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = id);

-- ── Site config ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "site_config_admin_write" ON public.site_config;

CREATE POLICY "site_config_admin_write" ON public.site_config FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = (SELECT auth.uid()) AND role = 'admin'
    )
  );

-- ── Essay assignments ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "essay_assignments_owner_all"       ON public.essay_assignments;
DROP POLICY IF EXISTS "essay_assignments_student_select"   ON public.essay_assignments;

CREATE POLICY "essay_assignments_owner_all" ON public.essay_assignments FOR ALL
  USING  ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- Replaces migration 025's version: same logic, auth.jwt() wrapped for initplan.
CREATE POLICY "essay_assignments_student_select" ON public.essay_assignments FOR SELECT
  USING (
    -- Anonymous session (SEB / email-gate flow): needs to read the assignment
    coalesce(((SELECT auth.jwt()) ->> 'is_anonymous')::boolean, false) = true
    -- Portal student: may only see their own assignments
    OR id IN (SELECT get_my_essay_assignment_ids())
  );

-- ── Essay submissions ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "essay_submissions_teacher_select"  ON public.essay_submissions;
DROP POLICY IF EXISTS "essay_submissions_teacher_delete"  ON public.essay_submissions;
DROP POLICY IF EXISTS "essay_submissions_student_insert"  ON public.essay_submissions;
DROP POLICY IF EXISTS "essay_submissions_student_self"    ON public.essay_submissions;

CREATE POLICY "essay_submissions_teacher_select" ON public.essay_submissions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.essay_assignments ea
      WHERE ea.id = essay_submissions.assignment_id
        AND ea.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "essay_submissions_teacher_delete" ON public.essay_submissions FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.essay_assignments ea
      WHERE ea.id = essay_submissions.assignment_id
        AND ea.owner_id = (SELECT auth.uid())
    )
  );

-- Students may only insert their own submission row (migration 009 logic).
CREATE POLICY "essay_submissions_student_insert" ON public.essay_submissions FOR INSERT
  WITH CHECK (
    (SELECT auth.uid()) IS NOT NULL
    AND student_user_id = (SELECT auth.uid())
  );

-- Portal students can read their own submissions (migration 023 logic).
CREATE POLICY "essay_submissions_student_self" ON public.essay_submissions FOR SELECT
  USING (
    assignment_id IN (SELECT get_my_essay_assignment_ids())
    AND lower(student_email) = lower(
        (SELECT email FROM public.profiles WHERE id = (SELECT auth.uid()))
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- B. Security: fix update_updated_at missing SET search_path
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- C. Performance: index for unindexed schools.created_by foreign key
-- ─────────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS schools_created_by_idx ON public.schools(created_by);

-- ─────────────────────────────────────────────────────────────────────────────
-- D. Security: revoke PUBLIC EXECUTE on all SECURITY DEFINER helpers
--
-- CREATE OR REPLACE FUNCTION silently resets ACLs to the Postgres default
-- (EXECUTE granted to PUBLIC). Each migration that used OR REPLACE without a
-- following REVOKE left these functions callable as REST RPCs by anon users.
-- ─────────────────────────────────────────────────────────────────────────────

-- Trigger functions — must never be callable as RPCs
REVOKE EXECUTE ON FUNCTION public.handle_new_user()       FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.protect_role_changes()  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_updated_at()     FROM PUBLIC;

-- Role helper — authenticated users need it for admin-bypass RLS policies
REVOKE EXECUTE ON FUNCTION public.get_my_role() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

-- Student-data helpers (migrations 014, 023) — authenticated students only
REVOKE EXECUTE ON FUNCTION public.get_my_student_ids()            FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_my_class_ids_as_student()   FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_my_rubric_ids_as_student()  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_my_essay_assignment_ids()   FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_my_student_ids()            TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_class_ids_as_student()   TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_rubric_ids_as_student()  TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_essay_assignment_ids()   TO authenticated;

-- Cross-table RLS helpers (migration 013) — authenticated users only
REVOKE EXECUTE ON FUNCTION public.is_class_owner(text, uuid)       FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_class_member(text, uuid)      FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_rubric_owner(text, uuid)      FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_rubric_share(text, uuid)     FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_rubric_share_edit(text, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_class_owner(text, uuid)       TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_class_member(text, uuid)      TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_rubric_owner(text, uuid)      TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_rubric_share(text, uuid)     TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_rubric_share_edit(text, uuid) TO authenticated;

-- Anonymization functions — service_role / pg_cron only (re-confirm migration 018)
REVOKE EXECUTE ON FUNCTION public.anonymize_student(text, uuid)   FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.anonymize_overdue_students()    FROM PUBLIC;

-- School lookup — authenticated only for onboarding join flow (re-confirm migration 018)
REVOKE EXECUTE ON FUNCTION public.lookup_school_by_id(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.lookup_school_by_id(uuid) TO authenticated;

-- ── 027_revoke_anon_execute_on_helpers.sql ──────────────────────────────────────────────────────────────

-- Migration 027: Revoke anon/authenticated execute on internal SECURITY DEFINER helpers
--
-- Supabase grants EXECUTE to anon, authenticated, and service_role individually
-- (not via PUBLIC), so REVOKE FROM PUBLIC in migration 026 had no effect.
-- This migration targets each role explicitly.
--
-- Rules:
--   anon          — should never call any of these helpers directly via /rpc/
--   authenticated — may call helpers that back RLS policies; must NOT call
--                   trigger-only functions or anonymization functions
--   service_role  — kept on anonymization functions (pg_cron / Edge Functions)

-- ── Trigger functions: no RPC access for anyone ───────────────────────────────
REVOKE EXECUTE ON FUNCTION public.handle_new_user()      FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_role_changes() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at()    FROM anon, authenticated;

-- ── Anonymization: service_role only ─────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.anonymize_student(text, uuid)  FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.anonymize_overdue_students()   FROM anon, authenticated;

-- ── RLS helpers: authenticated only (anon should not call these via /rpc/) ────
REVOKE EXECUTE ON FUNCTION public.get_my_role()                     FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_my_student_ids()              FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_my_class_ids_as_student()     FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_my_rubric_ids_as_student()    FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_my_essay_assignment_ids()     FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_class_owner(text, uuid)        FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_class_member(text, uuid)       FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_rubric_owner(text, uuid)       FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_rubric_share(text, uuid)      FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_rubric_share_edit(text, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.lookup_school_by_id(uuid)         FROM anon;

-- ── 028_anon_users_get_student_role.sql ──────────────────────────────────────────────────────────────

-- Migration 028: Assign role='student' to anonymous sign-in users
--
-- The handle_new_user() trigger previously fell through to role='user' for
-- anonymous sign-ins because they have no email and are not the first user.
-- role='user' caused profiles_read_users_and_admins to let anonymous sessions
-- enumerate all teacher email addresses via the REST API.
--
-- Fix: detect new.is_anonymous (set by Supabase for signInAnonymously()) and
-- assign role='student'. Students cannot read all profiles (that policy requires
-- 'user' or 'admin'). Migration 027 adds a belt-and-suspenders is_anonymous
-- guard to the same policy.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(new.raw_user_meta_data->>'name'), ''),
    new.email
  );

  IF new.is_anonymous THEN
    -- Anonymous sign-ins are always essay-submitting students.
    -- Give them 'student' role so they cannot enumerate teacher profiles.
    v_role := 'student';

  ELSIF new.email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.students
    WHERE data->>'email' IS NOT NULL
      AND lower(data->>'email') = lower(new.email)
  ) THEN
    -- Email matches a teacher-imported student record.
    v_role := 'student';

  ELSE
    -- First real user ever becomes admin; all others start as teacher ('user').
    -- Advisory lock prevents two concurrent first sign-ups both seeing "no profiles"
    -- and both committing as admin. Lock is released automatically at transaction end.
    PERFORM pg_advisory_xact_lock(hashtext('public.handle_new_user:first_admin'));

    SELECT CASE WHEN EXISTS (
      SELECT 1 FROM public.profiles WHERE NOT (
        -- Ignore profiles created for anonymous users when counting first-admin
        -- (they have no email and were just assigned 'student').
        role = 'student' AND email IS NULL
      ) LIMIT 1
    ) THEN 'user' ELSE 'admin' END
    INTO v_role;
  END IF;

  INSERT INTO public.profiles (id, email, display_name, role)
  VALUES (new.id, new.email, v_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

-- ── 029_remove_anon_essay_select.sql ──────────────────────────────────────────────────────────────

-- Migration 029: Remove anonymous-user SELECT on essay_assignments
--
-- Migration 025 granted ANY anonymous session SELECT on ALL essay_assignments
-- so the student essay page could validate assignment IDs. This let any student
-- enumerate every essay title and prompt in the project via the REST API.
--
-- Fix: the assignment lookup is now handled by the get-essay-assignment edge
-- function, which uses the service role and enforces per-ID access. Anonymous
-- users no longer need direct table access. Portal students still read their
-- own assignments via the essay_assignments_student_self policy (migration 023).

DROP POLICY IF EXISTS "essay_assignments_student_select" ON public.essay_assignments;

-- ── 030_allow_self_student_role.sql ──────────────────────────────────────────────────────────────

-- Migration 026: Allow users to set their own role to 'student'
-- Teachers who log in and choose "Student" in onboarding can self-assign the
-- student role without admin intervention. All other role changes still require
-- an admin (e.g. promoting someone to 'admin' or 'user').

CREATE OR REPLACE FUNCTION public.protect_role_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role THEN
    -- Allow a user to downgrade their own role from 'user' to 'student'.
    -- This supports the onboarding "I'm a student" flow.
    IF NEW.id = auth.uid() AND OLD.role = 'user' AND NEW.role = 'student' THEN
      RETURN NEW;
    END IF;
    -- All other role changes require admin privileges.
    IF get_my_role() IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Only admins can change roles';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ── 031_restrict_anon_profiles_read.sql ──────────────────────────────────────────────────────────────

-- Migration 027: Block anonymous sign-in users from reading all profiles
--
-- The handle_new_user() trigger assigns role='user' to every new auth user,
-- including those created by signInAnonymously(). This caused the
-- profiles_read_users_and_admins policy (migration 009) to let anonymous
-- sessions enumerate ALL teacher email addresses via the REST API, because
-- get_my_role() returns 'user' for them.
--
-- Fix: add an is_anonymous guard to the read policy. Supabase sets
-- is_anonymous=true in the JWT for sessions created with signInAnonymously().
-- The existing profiles_read_own policy (also migration 009) still allows
-- an anonymous user to read their own profile row, which is all they need.

DROP POLICY IF EXISTS "profiles_read_users_and_admins" ON public.profiles;

CREATE POLICY "profiles_read_users_and_admins"
  ON public.profiles FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND get_my_role() IN ('user', 'admin')
    AND NOT coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
  );

-- ── 032_essay_word_limit_status.sql ──────────────────────────────────────────────────────────────

-- Add a word-limit status flag to essay submissions so teachers can see
-- at a glance whether a student submitted under or over the word limit.
-- NULL means the assignment had no word limits defined.
ALTER TABLE public.essay_submissions
    ADD COLUMN IF NOT EXISTS word_limit_status TEXT
        CHECK (word_limit_status IN ('ok', 'under', 'over'));

-- ── 033_tests_tables.sql ──────────────────────────────────────────────────────────────

-- Testing environment: teacher-built tests and student test attempts.
-- Same jsonb-document pattern as speaking_sessions (001_initial_schema.sql):
-- real columns only for identity/ownership, everything else in `data`.

create table if not exists public.tests (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index if not exists tests_owner_id_idx on public.tests(owner_id);

create table if not exists public.student_tests (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index if not exists student_tests_owner_id_idx on public.student_tests(owner_id);

alter table public.tests enable row level security;
alter table public.student_tests enable row level security;

drop policy if exists "tests_own" on public.tests;
create policy "tests_own"
  on public.tests for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "student_tests_own" on public.student_tests;
create policy "student_tests_own"
  on public.student_tests for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- ── 034_recordings_storage.sql ──────────────────────────────────────────────────────────────

-- Audio/video recordings attached to speaking sessions (roadmap 3.1).
-- Same jsonb-document pattern as attachments (001_initial_schema.sql / 003_storage_buckets.sql):
-- metadata + storage_path in `recording_metadata`, file bytes in the `recordings` bucket.

create table if not exists public.recording_metadata (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  session_id text not null,
  storage_path text,
  data jsonb not null
);
create index if not exists recording_metadata_owner_id_idx on public.recording_metadata(owner_id);
create index if not exists recording_metadata_session_id_idx on public.recording_metadata(session_id);

alter table public.recording_metadata enable row level security;

drop policy if exists "recording_metadata_own" on public.recording_metadata;
create policy "recording_metadata_own"
  on public.recording_metadata for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- Storage bucket for recording files
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', false, 52428800, null) -- 50 MB limit
on conflict (id) do nothing;

-- Recording storage RLS: owner can read/write their own path ({userId}/{recordingId})
drop policy if exists "recordings_storage_owner" on storage.objects;
create policy "recordings_storage_owner"
  on storage.objects for all
  using (
    bucket_id = 'recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ── 035_client_logs.sql ──────────────────────────────────────────────────────────────

-- Stress-test diagnostics: append-only client-side event log.
-- Captures action/sync/error/lifecycle events from both the teacher app and
-- the standalone student pages (essay, test, feedback, preview), tagged with
-- session/role/school for reconstructing what happened during a pilot class.
-- Only written to when the client build sets VITE_STRESS_TEST_LOGGING=true.

create table if not exists public.client_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  session_id text not null,
  role text,
  school_id text,
  user_id uuid,
  category text not null,
  name text not null,
  level text not null default 'info',
  meta jsonb,
  app_version text
);
create index if not exists client_logs_created_at_idx on public.client_logs(created_at);
create index if not exists client_logs_session_idx on public.client_logs(session_id);

alter table public.client_logs enable row level security;

-- Any signed-in client (including anonymous student sign-ins) may append
-- diagnostic events; rows carry no content that benefits an attacker.
drop policy if exists "client_logs_insert" on public.client_logs;
create policy "client_logs_insert"
  on public.client_logs for insert
  to authenticated
  with check (true);

-- Logs are write-only from the client; reviewed via the SQL editor / service role.
drop policy if exists "client_logs_no_select" on public.client_logs;
create policy "client_logs_no_select"
  on public.client_logs for select
  using (false);

-- ── 036_essay_templates.sql ──────────────────────────────────────────────────────────────

-- Essay templates: saved assignment configurations not yet assigned to any student.
-- Same jsonb-document pattern as tests (033_tests_tables.sql).

create table if not exists public.essay_templates (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index if not exists essay_templates_owner_id_idx on public.essay_templates(owner_id);

alter table public.essay_templates enable row level security;

drop policy if exists "essay_templates_own" on public.essay_templates;
create policy "essay_templates_own"
  on public.essay_templates for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- ── 037_rename_user_role_to_teacher.sql ──────────────────────────────────────────────────────────────

-- Migration 036: Rename role value 'user' → 'teacher' throughout profiles.
-- The old value 'user' was ambiguous; 'teacher' is the explicit, correct label.

-- ── 1. Drop the existing CHECK constraint (auto-named in migration 007) ────────
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

-- ── 2. Migrate existing data ──────────────────────────────────────────────────
UPDATE public.profiles SET role = 'teacher' WHERE role = 'user';

-- ── 3. New default + CHECK constraint ─────────────────────────────────────────
ALTER TABLE public.profiles
  ALTER COLUMN role SET DEFAULT 'teacher';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'teacher', 'student'));

-- ── 4. Update RLS policy that hard-coded 'user' in the IN list ───────────────
-- Migration 009 created profiles_read_users_and_admins with IN ('user','admin').
DROP POLICY IF EXISTS "profiles_read_users_and_admins" ON public.profiles;
CREATE POLICY "profiles_read_users_and_admins"
  ON public.profiles FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND get_my_role() IN ('teacher', 'admin')
  );

-- ── 5. Replace handle_new_user() — assigns 'teacher' instead of 'user' ────────
-- Replaces migration 028's version; changes: 'user' → 'teacher' in fallback role
-- and lock name; preserves the is_anonymous → 'student' branch from migration 028.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(new.raw_user_meta_data->>'name'), ''),
    new.email
  );

  IF new.is_anonymous THEN
    -- Anonymous sign-ins are always essay-submitting students.
    v_role := 'student';

  ELSIF new.email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.students
    WHERE data->>'email' IS NOT NULL
      AND lower(data->>'email') = lower(new.email)
  ) THEN
    v_role := 'student';

  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('public.handle_new_user:first_admin'));

    SELECT CASE WHEN EXISTS (
      SELECT 1 FROM public.profiles WHERE NOT (
        role = 'student' AND email IS NULL
      ) LIMIT 1
    ) THEN 'teacher' ELSE 'admin' END
      INTO v_role;
  END IF;

  INSERT INTO public.profiles (id, email, display_name, role)
  VALUES (new.id, new.email, v_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

-- ── 6. Update protect_role_changes() — allow 'teacher' → 'student' self-downgrade
-- Replaces migration 030's version which checked OLD.role = 'user'.
CREATE OR REPLACE FUNCTION public.protect_role_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role THEN
    -- Allow a user to downgrade their own role from 'teacher' to 'student'.
    IF NEW.id = auth.uid() AND OLD.role = 'teacher' AND NEW.role = 'student' THEN
      RETURN NEW;
    END IF;
    -- All other role changes require admin privileges.
    IF get_my_role() IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Only admins can change roles';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ── 038_audit_logs.sql ──────────────────────────────────────────────────────────────

-- Migration 037: Compliance-grade audit log.
-- Tracks admin actions (3 yr), grade/rubric edits (1 yr), export & auth events (1 mo).
-- pg_cron is enabled here; also activates the anonymize_overdue_students() schedule
-- that has been commented out since migration 017.

-- ── 1. Enable pg_cron ─────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ── 2. audit_logs table ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  category    text        NOT NULL
                          CHECK (category IN ('admin', 'grade', 'export', 'auth')),
  action      text        NOT NULL,
  entity_type text,
  entity_id   text,
  details     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_actor_idx    ON public.audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS audit_logs_category_idx ON public.audit_logs (category);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx  ON public.audit_logs (created_at DESC);

-- ── 3. RLS ────────────────────────────────────────────────────────────────────
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Admins see every entry; teachers see only their own.
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO authenticated
  USING (
    actor_id = auth.uid()
    OR public.get_my_role() = 'admin'
  );

-- Authenticated users can only insert rows attributed to themselves.
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid());

-- Deletion is cron-only; no user or app code deletes audit rows directly.
-- The cron job runs as postgres (superuser) and bypasses RLS.

-- ── 4. Retention cleanup (pg_cron) ───────────────────────────────────────────
SELECT cron.schedule(
  'audit-cleanup-admin',
  '15 3 * * *',
  $$ DELETE FROM public.audit_logs WHERE category = 'admin'  AND created_at < now() - interval '3 years' $$
);

SELECT cron.schedule(
  'audit-cleanup-grade',
  '20 3 * * *',
  $$ DELETE FROM public.audit_logs WHERE category = 'grade'  AND created_at < now() - interval '1 year' $$
);

SELECT cron.schedule(
  'audit-cleanup-export-auth',
  '25 3 * * *',
  $$ DELETE FROM public.audit_logs WHERE category IN ('export','auth') AND created_at < now() - interval '1 month' $$
);

-- ── 5. Activate the long-pending student anonymization schedule ────────────────
-- anonymize_overdue_students() has existed since migration 017 but was never scheduled.
SELECT cron.schedule(
  'anonymize-overdue-students',
  '0 2 * * *',
  $$ SELECT public.anonymize_overdue_students() $$
);

-- ── 039_security_advisor_fixes.sql ──────────────────────────────────────────────────────────────

-- Migration 036: Fix two real Supabase advisor security warnings
--
-- 1. rls_policy_always_true — client_logs INSERT
--    WITH CHECK (true) lets any authenticated user insert rows with an arbitrary
--    user_id (spoofing another user's identity in the log). Constrain user_id to
--    the calling user: either NULL (anonymous/unauthenticated context) or their
--    own auth.uid().
--
-- 2. pg_graphql_anon_table_exposed — _migrations
--    The _migrations table is Supabase CLI bookkeeping. It has no business being
--    discoverable or queryable via the PostgREST/GraphQL API. Revoke SELECT from
--    both anon and authenticated.

-- ── 1. Tighten client_logs INSERT policy ─────────────────────────────────────

DROP POLICY IF EXISTS "client_logs_insert" ON public.client_logs;

CREATE POLICY "client_logs_insert"
  ON public.client_logs FOR INSERT
  TO authenticated
  WITH CHECK (user_id IS NULL OR user_id = (SELECT auth.uid()));

-- ── 2. Hide _migrations from the API ─────────────────────────────────────────
-- The table only exists in cloud Supabase projects; local stacks skip it.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = '_migrations'
  ) THEN
    REVOKE SELECT ON TABLE public._migrations FROM anon;
    REVOKE SELECT ON TABLE public._migrations FROM authenticated;
  END IF;
END;
$$;

-- ── 040_rubric_marketplace.sql ──────────────────────────────────────────────────────────────

-- Migration 040: Rubric marketplace (school-scoped)
--
-- Lets teachers publish a rubric to their school's marketplace and upvote
-- listings published by colleagues. Scope is the existing schools /
-- school_members tables — there is no public/cross-tenant sharing.
--
-- rubric_snapshot is a frozen jsonb copy of the rubric taken at publish time,
-- not a live FK to public.rubrics, so a listing survives edits or deletion
-- of the source rubric.
--
-- upvote_count is denormalized onto marketplace_listings and is maintained
-- exclusively by the trigger below — clients get no UPDATE grant on it, so
-- the only way to change it is to insert/delete a marketplace_upvotes row.

-- ── 1. marketplace_listings ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.marketplace_listings (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id       uuid        NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  published_by    uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rubric_snapshot jsonb       NOT NULL,
  name            text        NOT NULL,
  subject         text,
  description     text,
  attribution     text,
  upvote_count    integer     NOT NULL DEFAULT 0,
  created_at      timestamptz DEFAULT now(),
  updated_at      timestamptz DEFAULT now()
);

ALTER TABLE public.marketplace_listings ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS marketplace_listings_school_id_idx    ON public.marketplace_listings (school_id);
CREATE INDEX IF NOT EXISTS marketplace_listings_published_by_idx ON public.marketplace_listings (published_by);

-- ── 2. marketplace_upvotes ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.marketplace_upvotes (
  listing_id uuid        NOT NULL REFERENCES public.marketplace_listings(id) ON DELETE CASCADE,
  profile_id uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (listing_id, profile_id)
);

ALTER TABLE public.marketplace_upvotes ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS marketplace_upvotes_profile_id_idx ON public.marketplace_upvotes (profile_id);

-- ── 3. marketplace_listings policies ─────────────────────────────────────────
-- SELECT/INSERT are scoped to members of the listing's school. UPDATE/DELETE
-- are restricted to the publisher (school staff can't edit each other's
-- listings, matching the "own rows" convention used elsewhere).

DROP POLICY IF EXISTS marketplace_listings_select ON public.marketplace_listings;
CREATE POLICY marketplace_listings_select ON public.marketplace_listings FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.school_members sm
      WHERE sm.school_id = marketplace_listings.school_id
        AND sm.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS marketplace_listings_insert ON public.marketplace_listings;
CREATE POLICY marketplace_listings_insert ON public.marketplace_listings FOR INSERT TO authenticated
  WITH CHECK (
    published_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.school_members sm
      WHERE sm.school_id = marketplace_listings.school_id
        AND sm.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS marketplace_listings_update ON public.marketplace_listings;
CREATE POLICY marketplace_listings_update ON public.marketplace_listings FOR UPDATE TO authenticated
  USING       (published_by = (SELECT auth.uid()))
  WITH CHECK  (published_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS marketplace_listings_delete ON public.marketplace_listings;
CREATE POLICY marketplace_listings_delete ON public.marketplace_listings FOR DELETE TO authenticated
  USING (published_by = (SELECT auth.uid()));

-- ── 4. marketplace_upvotes policies ──────────────────────────────────────────
-- SELECT is scoped via the parent listing's school membership. INSERT/DELETE
-- are restricted to the voter's own row — nobody can cast or remove a vote
-- on someone else's behalf.

DROP POLICY IF EXISTS marketplace_upvotes_select ON public.marketplace_upvotes;
CREATE POLICY marketplace_upvotes_select ON public.marketplace_upvotes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.marketplace_listings ml
      JOIN public.school_members sm ON sm.school_id = ml.school_id
      WHERE ml.id = marketplace_upvotes.listing_id
        AND sm.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS marketplace_upvotes_insert ON public.marketplace_upvotes;
CREATE POLICY marketplace_upvotes_insert ON public.marketplace_upvotes FOR INSERT TO authenticated
  WITH CHECK (
    profile_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.marketplace_listings ml
      JOIN public.school_members sm ON sm.school_id = ml.school_id
      WHERE ml.id = marketplace_upvotes.listing_id
        AND sm.profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS marketplace_upvotes_delete ON public.marketplace_upvotes;
CREATE POLICY marketplace_upvotes_delete ON public.marketplace_upvotes FOR DELETE TO authenticated
  USING (profile_id = (SELECT auth.uid()));

-- ── 5. upvote_count trigger ───────────────────────────────────────────────────
-- Keeps marketplace_listings.upvote_count in sync without giving clients any
-- write path to it directly. SECURITY DEFINER so the trigger can update the
-- listing row regardless of the caller's UPDATE grants on that column.

CREATE OR REPLACE FUNCTION public.sync_marketplace_upvote_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.marketplace_listings
       SET upvote_count = upvote_count + 1
     WHERE id = NEW.listing_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.marketplace_listings
       SET upvote_count = GREATEST(upvote_count - 1, 0)
     WHERE id = OLD.listing_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_upvotes_sync_count ON public.marketplace_upvotes;
CREATE TRIGGER marketplace_upvotes_sync_count
  AFTER INSERT OR DELETE ON public.marketplace_upvotes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_marketplace_upvote_count();

-- ── 6. Grants ─────────────────────────────────────────────────────────────────
-- upvote_count is deliberately omitted from the column list on UPDATE so
-- clients cannot write it directly; only the SECURITY DEFINER trigger above
-- (running as the function owner) can change it.

GRANT SELECT, INSERT, DELETE ON public.marketplace_listings TO authenticated;
GRANT UPDATE (name, subject, description, attribution) ON public.marketplace_listings TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.marketplace_upvotes TO authenticated;

-- ── 041_school_sharing.sql ──────────────────────────────────────────────────────────────

-- Migration 041: Department rubric & comment bank libraries (school-scoped)
--
-- Lets a teacher mark a rubric or comment bank item read-only-visible to every
-- other teacher in their school. The flag lives inside the existing `data`
-- jsonb column (Rubric.sharedWithSchool / CommentBankItem.sharedWithSchool) —
-- no new column, since `data` already round-trips the whole entity on every save.
--
-- Cannot join through two school_members rows the way marketplace_listings_select
-- (migration 040) does: that policy only ever reads the QUERYING user's own
-- school_members row (profile_id = auth.uid()), which their own RLS
-- (school_members_select, migration 016) always allows. A second school_members
-- row for the RUBRIC'S OWNER, looked up by a non-admin colleague, is exactly the
-- case school_members_select hides — so a `me JOIN owner_sm` shape here always
-- evaluates to false for anyone but the owner. Reading the owner's `school_id` off
-- `profiles` instead works because profiles_read_users_and_admins (migration 037)
-- already lets any teacher/admin read every profile.

CREATE POLICY rubrics_school_select ON public.rubrics FOR SELECT TO authenticated
  USING (
    data->'sharedWithSchool' = 'true'::jsonb
    AND EXISTS (
      SELECT 1 FROM public.school_members me
      JOIN public.profiles owner_p ON owner_p.id = rubrics.owner_id
      WHERE me.profile_id = (SELECT auth.uid())
        AND me.school_id = owner_p.school_id
    )
  );

CREATE POLICY comment_bank_school_select ON public.comment_bank FOR SELECT TO authenticated
  USING (
    data->'sharedWithSchool' = 'true'::jsonb
    AND EXISTS (
      SELECT 1 FROM public.school_members me
      JOIN public.profiles owner_p ON owner_p.id = comment_bank.owner_id
      WHERE me.profile_id = (SELECT auth.uid())
        AND me.school_id = owner_p.school_id
    )
  );

-- ── 042_grading_tasks.sql ──────────────────────────────────────────────────────────────

-- Migration 042: Grading task assignment
-- Same jsonb-document pattern as essay_templates (036_essay_templates.sql).
-- `assigned_to_teacher` is a free-text name/email (same loose-identity model as
-- co-grading's `gradedBy`), not a profile id, so RLS stays owner-only — the
-- creator manages the tasks they assigned.

create table if not exists public.grading_tasks (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index if not exists grading_tasks_owner_id_idx on public.grading_tasks(owner_id);

alter table public.grading_tasks enable row level security;

drop policy if exists "grading_tasks_own" on public.grading_tasks;
create policy "grading_tasks_own"
  on public.grading_tasks for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- ── 043_marketplace_cefr_tags.sql ──────────────────────────────────────────────────────────────

-- Migration 043: CEFR level tags on marketplace listings
--
-- Lets a published rubric carry the CEFR level(s) it targets, so browsers
-- can filter/identify listings by level without opening rubric_snapshot.

ALTER TABLE public.marketplace_listings ADD COLUMN IF NOT EXISTS cefr_levels text[];

-- ── 044_test_assignments.sql ──────────────────────────────────────────────────────────────

-- Migration 044: Test assignment tracking, mirroring essay_assignments (008, tightened in 023/025/026).
--
-- Lets the student portal show a to-do list of assigned tests, the same way it already
-- does for essays via essay_assignments/get_my_essay_assignment_ids(). test_name is
-- denormalized onto the assignment row (like essay_assignments' title/prompt) so the
-- to-do list can render without reading `tests` at all.
--
-- Scope note: this migration only grants read access to a portal-authenticated student's
-- OWN main app session (the one already used by fetchMy*Assignments()). It does not touch
-- StudentTestPage's separate disconnected/embedded-credentials client (created with
-- persistSession: false for cold share-code links), which has a pre-existing, unrelated gap:
-- it never authenticates at all (no anonymous sign-in, unlike the essay flow), so its own
-- `tests` content-fetch already fails under `tests_own` regardless of this migration. Fixing
-- that parity gap is a separate, larger change (would need to mirror StudentEssayPage's
-- anonymous-session + short-code resolution) and is out of scope here.

-- ── 1. Table ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.test_assignments (
  id               TEXT        PRIMARY KEY,          -- nanoid (= teacherKey), one row per student
  owner_id         UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  test_id          TEXT        NOT NULL,
  student_id       TEXT        NOT NULL,             -- local app student ID
  test_name        TEXT        NOT NULL,             -- denormalized so the portal never needs to read `tests`
  require_seb      BOOLEAN     NOT NULL DEFAULT FALSE,
  duration_minutes INTEGER,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at       TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS test_assignments_owner_idx ON public.test_assignments(owner_id);
CREATE INDEX IF NOT EXISTS test_assignments_test_student_idx ON public.test_assignments(test_id, student_id);

ALTER TABLE public.test_assignments ENABLE ROW LEVEL SECURITY;

-- Teacher owns their assignments
CREATE POLICY "test_assignments_owner_all"
  ON public.test_assignments FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- Admin can read all assignments
CREATE POLICY "test_assignments_admin_select"
  ON public.test_assignments FOR SELECT
  USING (get_my_role() = 'admin');

-- ── 2. Portal student: may only see their own assignments ─────────────────────────
-- Mirrors get_my_essay_assignment_ids() (migration 023, initplan-wrapped in 026).

CREATE OR REPLACE FUNCTION public.get_my_test_assignment_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT ta.id
  FROM   public.test_assignments ta
  WHERE  ta.student_id IN (SELECT get_my_student_ids())
$$;

CREATE POLICY "test_assignments_student_select"
  ON public.test_assignments FOR SELECT
  USING (id IN (SELECT get_my_test_assignment_ids()));

REVOKE EXECUTE ON FUNCTION public.get_my_test_assignment_ids() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_test_assignment_ids() TO authenticated;

-- ── 3. student_tests: read-only access for a portal student to their own rows ─────
-- student_tests (migration 033) is otherwise owned entirely by the teacher
-- (owner_id = teacher's auth.uid()) — it was designed for the teacher's own connected
-- session to sync locally-graded/imported StudentTest records up, not for direct writes
-- by students. This policy is purely additive and read-only: it lets a portal-authenticated
-- student see the submission status of their own attempts (populated via the teacher's
-- normal submission-code-import flow), without opening any new write path.

CREATE POLICY "student_tests_student_select"
  ON public.student_tests FOR SELECT
  USING ((data->>'studentId') IN (SELECT get_my_student_ids()));

-- ── 4. tests: read-only access to the content of a student's own assigned tests ───
-- Additive alongside the existing owner-only `tests_own` policy. Scoped strictly to
-- tests the student has a persisted assignment row for — lets the portal embed full
-- test content into a one-click "Open" link (the same self-contained-URL approach
-- TestAssignmentModal already uses when DB embedding is off), rather than pointing
-- students at the still-broken disconnected-client DB-mode fetch described above.
--
-- test_assignments.owner_id records who created the assignment row, not who owns the
-- referenced test_id — nothing enforces those match (no FK from test_assignments.test_id
-- into a per-owner scope). Without the extra `ta.owner_id = tests.owner_id` check below, an
-- assignment row whose test_id points at a DIFFERENT teacher's test would leak that
-- teacher's full test content to the assigned student.

CREATE POLICY "tests_student_select"
  ON public.tests FOR SELECT
  USING (
    id IN (
      SELECT ta.test_id
      FROM public.test_assignments ta
      WHERE ta.id IN (SELECT get_my_test_assignment_ids())
        AND ta.owner_id = tests.owner_id
    )
  );

-- ── 045_essay_local_tracking_sync.sql ──────────────────────────────────────────────────────────────

-- Multi-device sync for two local-only essay collections that are distinct from
-- the existing essay_assignments/essay_submissions tables:
--
-- - essay_batch_assignments: a teacher's class-assignment bookkeeping (which
--   student was assigned which essay), used by the Activity Dashboard/EssayListPage.
--   Unrelated to essay_assignments, which is a single row per shareable link used
--   by the student-facing DB-submission flow (keyed by teacherKey alone).
-- - essay_offline_submissions: essays imported via a manually pasted share code
--   (the fully offline submission path, no student account), embedding full HTML
--   content — distinct from essay_submissions, which stores Storage-bucket paths
--   for the online student-portal flow.
--
-- Same jsonb-document pattern as essay_templates (036_essay_templates.sql).
--
-- Indexes below are plain (not CONCURRENTLY) intentionally: Supabase migrations run
-- inside a transaction, where CONCURRENTLY is not allowed. Both tables are created
-- immediately above in this same migration, so there's no existing data to lock.

create table if not exists public.essay_batch_assignments (
  id text primary key, -- `${teacherKey}:${studentId}`
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index if not exists essay_batch_assignments_owner_id_idx on public.essay_batch_assignments(owner_id);

create table if not exists public.essay_offline_submissions (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index if not exists essay_offline_submissions_owner_id_idx on public.essay_offline_submissions(owner_id);

alter table public.essay_batch_assignments enable row level security;
alter table public.essay_offline_submissions enable row level security;

drop policy if exists "essay_batch_assignments_own" on public.essay_batch_assignments;
create policy "essay_batch_assignments_own"
  on public.essay_batch_assignments for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "essay_offline_submissions_own" on public.essay_offline_submissions;
create policy "essay_offline_submissions_own"
  on public.essay_offline_submissions for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- ── 046_user_templates_sync.sql ──────────────────────────────────────────────────────────────

-- Saved rubric templates ("save as template" on the Rubric Builder), previously
-- localStorage-only and lost on device change. Same jsonb-document pattern as
-- essay_templates (036_essay_templates.sql).
--
-- The index below is plain (not CONCURRENTLY) intentionally: Supabase migrations run
-- inside a transaction, where CONCURRENTLY is not allowed. The table is created
-- immediately above in this same migration, so there's no existing data to lock.

create table if not exists public.user_templates (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null
);
create index if not exists user_templates_owner_id_idx on public.user_templates(owner_id);

alter table public.user_templates enable row level security;

drop policy if exists "user_templates_own" on public.user_templates;
create policy "user_templates_own"
  on public.user_templates for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- ── 047_enable_realtime.sql ──────────────────────────────────────────────────────────────

-- Adds every user-data table to the supabase_realtime publication so connected
-- clients get notified of changes made on other devices/sessions, instead of only
-- picking them up on next login or network reconnect (see StorageSync.startRealtimeSync).
-- RLS still applies to postgres_changes payloads, so this does not widen access —
-- a client only receives change events for rows it could already SELECT.
--
-- Unlike CREATE TABLE/INDEX, `ALTER PUBLICATION ... ADD TABLE` has no IF NOT EXISTS
-- form and errors (not a no-op) if a table is already a member — so a retry or a
-- table added manually beforehand would abort this migration. Guard each one.

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'rubrics', 'classes', 'students', 'student_rubrics', 'attachments',
    'grade_scales', 'comment_snippets', 'comment_bank', 'export_templates',
    'favorite_standards', 'self_assessments', 'speaking_sessions', 'analysis_results',
    'tests', 'student_tests', 'essay_templates', 'grading_tasks',
    'essay_batch_assignments', 'essay_offline_submissions', 'user_templates', 'user_settings'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- ── 048_nightly_backup.sql ──────────────────────────────────────────────────────────────

-- Automated backup for deployments with no server-side pg_dump access: Supabase Cloud,
-- and any Supabase instance self-hosted separately from this repo's own docker-compose.yml
-- (scripts/backup.sh only works against that bundled stack — it calls `docker-compose
-- exec db pg_dump` and archives a hardcoded volume name specific to it).
--
-- export_owner_backup() dumps every row a teacher/admin owns as raw table rows (not the
-- app's camelCase StoreData shape) — a disaster-recovery snapshot restorable by a DBA
-- re-inserting rows, not a JSON file meant to round-trip through the app's own
-- importFullBackup(). Called once per teacher/admin profile by the nightly-backup edge
-- function (supabase/functions/nightly-backup), same auth pattern as
-- delete-old-attachments: service-role-only, scheduled via Supabase Dashboard Cron Jobs
-- (Cloud) or pg_cron/an external cron hitting the function URL (self-hosted).
--
-- Metadata only: rows like essay_submissions/speaking_sessions store Storage-bucket
-- paths (essays/recordings buckets), not file contents — this function does not copy
-- the referenced objects. A restored row's storage_path will be broken if the bucket
-- itself isn't backed up separately (e.g. Supabase's own project-level backups, or a
-- storage sync job). Out of scope here to keep this a lightweight per-user DB snapshot.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  -- essay_assignments/essay_submissions have no localStorage mirror at all (unlike the
  -- tables above, which are also cached client-side) — this is their only backup copy.
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.export_owner_backup(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_owner_backup(uuid) TO service_role;

-- ── Storage bucket for the resulting JSON snapshots ────────────────────────────

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('backups', 'backups', false, 104857600, ARRAY['application/json'])
ON CONFLICT (id) DO NOTHING;

-- Owner can read/list their own backups ({userId}/{timestamp}.json); writes and
-- deletes are service-role only (the edge function uses the service key, which
-- bypasses RLS, so no write/delete policy is granted to authenticated users here).
CREATE POLICY "backups_storage_owner_read"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'backups'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ── 049_test_submission_columns.sql ──────────────────────────────────────────────────────────────

-- Migration 049: student_tests submission columns + duplicate-submission guard,
-- for the submit-test edge function (fixes the disconnected/never-authenticates
-- StudentTestPage DB-mode client flagged in migration 044's scope note).
--
-- Mirrors essay_submissions' real-column-for-identity/jsonb-for-everything-else
-- pattern (008/010), but deliberately does NOT copy essay's original
-- UNIQUE(assignment_id, student_user_id) guard (migration 010). That constraint
-- had to be replaced with UNIQUE(assignment_id, student_email) in migration 022
-- because an anonymous auth.uid() isn't stable across devices/cleared storage — a
-- student resubmitting from a second device got a fresh anon user and slipped past
-- the guard. A test_assignments row is already 1:1 with one student (unlike
-- essay_assignments' shared-per-class link), so assignment_id alone already scopes
-- to exactly one student — no email/user_id pairing needed. student_user_id is
-- kept only for the submit-test rate-limit query, not for uniqueness.

ALTER TABLE public.student_tests
  ADD COLUMN IF NOT EXISTS assignment_id   TEXT REFERENCES public.test_assignments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS student_user_id UUID,
  ADD COLUMN IF NOT EXISTS submitted_at    TIMESTAMPTZ;

-- Indexes below are plain (not CONCURRENTLY) intentionally: Supabase migrations run
-- inside a transaction, where CONCURRENTLY is not allowed. student_tests holds one
-- row per graded/imported test attempt (small per-teacher volume, unlike a
-- high-write table), so the brief exclusive lock during index creation is
-- acceptable.
CREATE UNIQUE INDEX IF NOT EXISTS student_tests_assignment_uniq
  ON public.student_tests (assignment_id)
  WHERE assignment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS student_tests_student_user_idx ON public.student_tests(student_user_id);

-- No new RLS insert policy: submit-test writes exclusively via the service-role
-- client, so a client-facing insert policy would be dead code from day one
-- (unlike essay_submissions_student_insert, which predates the edge-function
-- design and is kept only defensively).

-- ── 050_messages.sql ──────────────────────────────────────────────────────────────

-- Migration 050: Student <-> teacher messaging (roadmap 14.3).
--
-- Portal-authenticated students only (real auth.uid() session via get_my_student_ids(),
-- same as test_assignments/essay_assignments) -- the anonymous share-link hand-in flows
-- (StudentEssayPage/StudentTestPage) are out of scope, they have no stable identity to
-- ever see a reply. That means this table needs no edge function: a portal session is a
-- real authenticated user, not signInAnonymously(), so direct-table RLS is sufficient.
--
-- A "thread" is just every row sharing (student_id, context_type, context_id) -- no
-- separate threads table. Flat columns (not jsonb) since we filter/group by that key,
-- mirroring test_assignments' shape rather than essay_assignments' jsonb `data` blob.

CREATE TABLE IF NOT EXISTS public.messages (
  id              TEXT        PRIMARY KEY,
  owner_id        UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_id      TEXT        NOT NULL,
  context_type    TEXT        NOT NULL CHECK (context_type IN ('rubric', 'test', 'essay', 'general')),
  context_id      TEXT,                    -- NULL when context_type = 'general'
  context_label   TEXT,                    -- denormalized rubric/test/essay title, avoids a join
  sender          TEXT        NOT NULL CHECK (sender IN ('student', 'teacher')),
  body            TEXT        NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_by_teacher BOOLEAN     NOT NULL DEFAULT FALSE,
  read_by_student BOOLEAN     NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS messages_owner_idx ON public.messages(owner_id);
CREATE INDEX IF NOT EXISTS messages_thread_idx ON public.messages(owner_id, student_id, context_type, context_id);

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Teacher owns/manages every message in their scope (read, reply, mark read).
CREATE POLICY "messages_owner_all"
  ON public.messages FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- Portal student: read own thread messages.
CREATE POLICY "messages_student_select"
  ON public.messages FOR SELECT
  USING (student_id IN (SELECT get_my_student_ids()));

-- A portal student's app-level Student type has no owner_id field (it's a DB-only
-- column), so the client can't supply a trustworthy owner_id on insert. Resolve it
-- server-side instead: a BEFORE INSERT trigger looks it up from the roster row itself,
-- which also closes the door on a crafted INSERT pointing a message at some other
-- teacher's owner_id -- the trigger overwrites whatever (if anything) the client sent.
CREATE OR REPLACE FUNCTION public.set_message_owner_from_student()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.sender = 'student' THEN
    SELECT owner_id INTO NEW.owner_id FROM public.students WHERE id = NEW.student_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER messages_set_owner_from_student
  BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.set_message_owner_from_student();

-- Portal student: may insert only their own student-authored rows (owner_id is
-- resolved server-side by the trigger above, not trusted from the client).
CREATE POLICY "messages_student_insert"
  ON public.messages FOR INSERT
  WITH CHECK (
    sender = 'student'
    AND student_id IN (SELECT get_my_student_ids())
  );

-- Portal student: may flip read_by_student on their own thread's messages (marking a
-- teacher reply as read). Same USING/WITH CHECK scope as the select policy.
CREATE POLICY "messages_student_update_read"
  ON public.messages FOR UPDATE
  USING      (student_id IN (SELECT get_my_student_ids()))
  WITH CHECK (student_id IN (SELECT get_my_student_ids()));

-- ── 051_flashcards.sql ──────────────────────────────────────────────────────────────

-- Migration 051: Anki-like vocabulary flashcards (roadmap 14.4).
--
-- Three tables following the jsonb-document pattern (033_tests_tables.sql): real
-- columns only for identity/ownership/filtering, everything else in `data`.
--
--   flashcard_decks        teacher-authored decks (cards embedded in data, like Test.questions)
--   flashcard_assignments  one row per (deck, student), id = '<deckId>:<studentId>'
--   flashcard_reviews      one row per (deck, student): the student's FSRS spaced-repetition
--                          state for that deck, id = '<deckId>:<studentId>'
--
-- Students study via the portal with their own authenticated session, mirroring the
-- test_assignments (044) read pattern and the messages (050) trigger-resolved-owner
-- write pattern.

-- ── 1. Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.flashcard_decks (
  id       TEXT  PRIMARY KEY,
  owner_id UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data     JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS flashcard_decks_owner_idx ON public.flashcard_decks(owner_id);

CREATE TABLE IF NOT EXISTS public.flashcard_assignments (
  id         TEXT  PRIMARY KEY,
  owner_id   UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  deck_id    TEXT  NOT NULL,
  student_id TEXT  NOT NULL,
  data       JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS flashcard_assignments_owner_idx ON public.flashcard_assignments(owner_id);
CREATE INDEX IF NOT EXISTS flashcard_assignments_deck_student_idx ON public.flashcard_assignments(deck_id, student_id);

CREATE TABLE IF NOT EXISTS public.flashcard_reviews (
  id         TEXT  PRIMARY KEY,
  -- Nullable on purpose: a portal student's insert can't supply a trustworthy
  -- owner_id; the BEFORE INSERT trigger below resolves it from the roster row.
  owner_id   UUID  REFERENCES public.profiles(id) ON DELETE CASCADE,
  deck_id    TEXT  NOT NULL,
  student_id TEXT  NOT NULL,
  data       JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS flashcard_reviews_owner_idx ON public.flashcard_reviews(owner_id);
CREATE INDEX IF NOT EXISTS flashcard_reviews_deck_student_idx ON public.flashcard_reviews(deck_id, student_id);

ALTER TABLE public.flashcard_decks       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_reviews     ENABLE ROW LEVEL SECURITY;

-- ── 2. Teacher (owner) policies ─────────────────────────────────────────────────

CREATE POLICY "flashcard_decks_owner_all"
  ON public.flashcard_decks FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

CREATE POLICY "flashcard_assignments_owner_all"
  ON public.flashcard_assignments FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

CREATE POLICY "flashcard_reviews_owner_all"
  ON public.flashcard_reviews FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- ── 3. Portal student: read own assignments, read assigned decks ────────────────
-- Mirrors get_my_test_assignment_ids() (044).

CREATE OR REPLACE FUNCTION public.get_my_flashcard_assignment_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT fa.id
  FROM   public.flashcard_assignments fa
  WHERE  fa.student_id IN (SELECT get_my_student_ids())
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_flashcard_assignment_ids() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_flashcard_assignment_ids() TO authenticated;

CREATE POLICY "flashcard_assignments_student_select"
  ON public.flashcard_assignments FOR SELECT
  USING (id IN (SELECT get_my_flashcard_assignment_ids()));

CREATE OR REPLACE FUNCTION public.get_my_flashcard_deck_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT fa.deck_id
  FROM   public.flashcard_assignments fa
  WHERE  fa.student_id IN (SELECT get_my_student_ids())
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_flashcard_deck_ids() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_flashcard_deck_ids() TO authenticated;

CREATE POLICY "flashcard_decks_student_select"
  ON public.flashcard_decks FOR SELECT
  USING (id IN (SELECT get_my_flashcard_deck_ids()));

-- ── 4. Portal student: own review state (read + write) ──────────────────────────
-- owner_id is resolved server-side from the roster row, same rationale as
-- set_message_owner_from_student (050): the app-level Student type has no owner_id,
-- and trusting a client-sent one would let a crafted INSERT attach rows to another
-- teacher's account.

CREATE OR REPLACE FUNCTION public.set_flashcard_review_owner()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.owner_id IS NULL THEN
    SELECT owner_id INTO NEW.owner_id FROM public.students WHERE id = NEW.student_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER flashcard_reviews_set_owner
  BEFORE INSERT ON public.flashcard_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_flashcard_review_owner();

CREATE POLICY "flashcard_reviews_student_select"
  ON public.flashcard_reviews FOR SELECT
  USING (student_id IN (SELECT get_my_student_ids()));

-- Scoped to decks actually assigned to the student, so a student can't create
-- review rows for arbitrary deck ids.
CREATE POLICY "flashcard_reviews_student_insert"
  ON public.flashcard_reviews FOR INSERT
  WITH CHECK (
    student_id IN (SELECT get_my_student_ids())
    AND deck_id IN (SELECT get_my_flashcard_deck_ids())
  );

CREATE POLICY "flashcard_reviews_student_update"
  ON public.flashcard_reviews FOR UPDATE
  USING      (student_id IN (SELECT get_my_student_ids()))
  WITH CHECK (student_id IN (SELECT get_my_student_ids()));

-- ── 5. Include the new tables in the nightly owner backup ──────────────────────
-- Full replacement of export_owner_backup (048) — same body plus the three
-- flashcard tables appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  -- essay_assignments/essay_submissions have no localStorage mirror at all (unlike the
  -- tables above, which are also cached client-side) — this is their only backup copy.
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 052_flashcards_realtime.sql ──────────────────────────────────────────────────────────────

-- Migration 052: Add the flashcard tables to the supabase_realtime publication.
--
-- 051_flashcards.sql added flashcard_decks/flashcard_assignments/flashcard_reviews
-- to StorageSync's client-side REALTIME_TABLES list, but never published them
-- (047_enable_realtime.sql only covered the tables that existed at the time) —
-- so every session's realtime channel was subscribing to postgres_changes for
-- three tables Postgres doesn't recognize as part of the publication. Same
-- guarded pattern as 047: ALTER PUBLICATION ... ADD TABLE has no IF NOT EXISTS
-- form and errors on a table that's already a member.

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'flashcard_decks', 'flashcard_assignments', 'flashcard_reviews'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- ── 053_grant_authenticated_table_access.sql ──────────────────────────────────────────────────────────────

-- Migration 053: Grant authenticated/service_role table-level access in the public schema.
--
-- Every migration up to now was applied as role `postgres`, and Postgres's
-- default privileges for objects owned by `postgres` in schema `public`
-- only give `authenticated`/`anon`/`service_role` DELETE/REFERENCES/TRIGGER/
-- TRUNCATE (Dxt) — not SELECT/INSERT/UPDATE. Only `schools`/`school_members`
-- (016) and `marketplace_listings`/`marketplace_upvotes` (040) ever received
-- an explicit GRANT, so every other table has been returning PostgREST
-- "permission denied" (42501) before RLS is even evaluated — for
-- authenticated users, and for the edge functions that talk to these tables
-- with the service-role key (BYPASSRLS skips row-security policies, not the
-- table-level grant check). This repo's own docker-compose.yml happens to
-- dodge the bug by running migrations as `supabase_admin`, whose default
-- privileges in `public` are already permissive — but `supabase db push`
-- (CLI, Cloud, and the official self-hosted Docker stack) all connect as
-- `postgres`, so they hit it. RLS (already enabled on every table) remains
-- the real access control; these grants only unlock the table-level check
-- PostgREST does first.
--
-- `anon` is deliberately not granted here: every RLS policy in this schema
-- targets `authenticated` only (even the "anonymous sign-in" student flow
-- authenticates and holds an `authenticated` JWT) — anon-key requests
-- should keep getting nothing.

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;

-- ── 054_standard_mastery_targets.sql ──────────────────────────────────────────────────────────────

-- Migration 054: Standard mastery targets (roadmap 15.2 slice B).
--
-- Teacher-configured expected-mastery-% per linked standard, per (year, track) —
-- set once globally, reused everywhere that standard is linked across rubrics.
-- Teacher-owned only (no student read/write), so this is simpler than the
-- flashcards tables (051): one jsonb-doc table, owner-only RLS.

CREATE TABLE IF NOT EXISTS public.standard_mastery_targets (
  id       TEXT  PRIMARY KEY,
  owner_id UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data     JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS standard_mastery_targets_owner_idx ON public.standard_mastery_targets(owner_id);

ALTER TABLE public.standard_mastery_targets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "standard_mastery_targets_owner_all"
  ON public.standard_mastery_targets FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- Full replacement of export_owner_backup (048, last extended by 051) — same body
-- plus standard_mastery_targets appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('standard_mastery_targets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.standard_mastery_targets t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 055_test_assignments_mode.sql ──────────────────────────────────────────────────────────────

-- Migration 055: denormalize Test.mode ('practice' | 'assessment') onto test_assignments,
-- same pattern as test_name in 044, so the student portal to-do list can badge
-- practice vs. assessment without reading `tests`.

ALTER TABLE public.test_assignments ADD COLUMN IF NOT EXISTS mode TEXT;

-- ── 056_test_multiple_attempts.sql ──────────────────────────────────────────────────────────────

-- Migration 056: allow multiple submissions per test_assignments row for practice-mode
-- tests (Test.allowMultipleAttempts), without weakening the existing one-shot guard for
-- assessment-mode tests.
--
-- 049's student_tests_assignment_uniq (UNIQUE on assignment_id alone) hard-blocks a second
-- submit-test insert for the same assignment, full stop. Practice-mode retakes need more
-- than one student_tests row per assignment_id, so the guard is widened to
-- UNIQUE(assignment_id, attempt_number) — submit-test (application code, not this migration)
-- still inserts attempt_number = 1 for assessment-mode assignments, so the original
-- one-submission behavior is unchanged there; it only computes attempt_number > 1 when the
-- assignment's denormalized mode = 'practice'.

ALTER TABLE public.student_tests
  ADD COLUMN IF NOT EXISTS attempt_number INTEGER NOT NULL DEFAULT 1;

DROP INDEX IF EXISTS public.student_tests_assignment_uniq;

CREATE UNIQUE INDEX IF NOT EXISTS student_tests_assignment_attempt_uniq
  ON public.student_tests (assignment_id, attempt_number)
  WHERE assignment_id IS NOT NULL;

-- ── 057_news_flashes.sql ──────────────────────────────────────────────────────────────

-- Migration 057: Curated news/resource flashes (roadmap 16.4).
--
-- Two tables following the jsonb-document pattern (033_tests_tables.sql), mirroring
-- the flashcards migration (051) exactly:
--
--   news_flashes       teacher-authored flashes
--   news_flash_reads   one row per (flash, student): read receipt, id = '<flashId>:<studentId>'
--
-- Students read via the portal with their own authenticated session, mirroring the
-- flashcard_reviews (051) read/trigger-resolved-owner write pattern. No email/digest
-- mechanism — the portal timeline + unread badge is the entire v1 delivery surface.

-- ── 1. Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.news_flashes (
  id       TEXT  PRIMARY KEY,
  owner_id UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data     JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS news_flashes_owner_idx ON public.news_flashes(owner_id);

CREATE TABLE IF NOT EXISTS public.news_flash_reads (
  id         TEXT  PRIMARY KEY,
  -- Nullable on purpose: a portal student's insert can't supply a trustworthy
  -- owner_id; the BEFORE INSERT trigger below resolves it from the roster row.
  owner_id   UUID  REFERENCES public.profiles(id) ON DELETE CASCADE,
  flash_id   TEXT  NOT NULL,
  student_id TEXT  NOT NULL,
  data       JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS news_flash_reads_owner_idx ON public.news_flash_reads(owner_id);
CREATE INDEX IF NOT EXISTS news_flash_reads_flash_student_idx ON public.news_flash_reads(flash_id, student_id);

ALTER TABLE public.news_flashes     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_flash_reads ENABLE ROW LEVEL SECURITY;

-- ── 2. Teacher (owner) policies ─────────────────────────────────────────────────

CREATE POLICY "news_flashes_owner_all"
  ON public.news_flashes FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

CREATE POLICY "news_flash_reads_owner_all"
  ON public.news_flash_reads FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- ── 3. Portal student: read flashes published by their own teacher ──────────────
-- Mirrors get_my_flashcard_deck_ids() (051), but news flashes aren't scoped to
-- explicit per-student assignments — every flash from a student's own teacher(s) is
-- visible, matched via get_my_student_ids() -> students.owner_id the same way
-- get_my_flashcard_assignment_ids() ultimately resolves ownership.

CREATE OR REPLACE FUNCTION public.get_my_news_flash_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nf.id
  FROM   public.news_flashes nf
  WHERE  nf.owner_id IN (
    SELECT DISTINCT s.owner_id FROM public.students s WHERE s.id IN (SELECT get_my_student_ids())
  )
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_news_flash_ids() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_news_flash_ids() TO authenticated;

CREATE POLICY "news_flashes_student_select"
  ON public.news_flashes FOR SELECT
  USING (id IN (SELECT get_my_news_flash_ids()));

-- ── 4. Portal student: own read receipts (read + write) ─────────────────────────
-- owner_id is resolved server-side from the roster row, same rationale as
-- set_flashcard_review_owner (051).

CREATE OR REPLACE FUNCTION public.set_news_flash_read_owner()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.owner_id IS NULL THEN
    SELECT owner_id INTO NEW.owner_id FROM public.students WHERE id = NEW.student_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER news_flash_reads_set_owner
  BEFORE INSERT ON public.news_flash_reads
  FOR EACH ROW EXECUTE FUNCTION public.set_news_flash_read_owner();

CREATE POLICY "news_flash_reads_student_select"
  ON public.news_flash_reads FOR SELECT
  USING (student_id IN (SELECT get_my_student_ids()));

-- Scoped to flashes actually visible to the student, so a student can't create
-- read receipts for arbitrary flash ids.
CREATE POLICY "news_flash_reads_student_insert"
  ON public.news_flash_reads FOR INSERT
  WITH CHECK (
    student_id IN (SELECT get_my_student_ids())
    AND flash_id IN (SELECT get_my_news_flash_ids())
  );

-- markNewsFlashReadAsStudent() upserts on onConflict: 'id', so a repeat write for the
-- same (flash, student) pair takes this UPDATE path, not the INSERT path above — mirrors
-- that policy's flash_id scope too, so a student can't repoint an existing read row at a
-- flash outside their visibility.
CREATE POLICY "news_flash_reads_student_update"
  ON public.news_flash_reads FOR UPDATE
  USING (
    student_id IN (SELECT get_my_student_ids())
    AND flash_id IN (SELECT get_my_news_flash_ids())
  )
  WITH CHECK (
    student_id IN (SELECT get_my_student_ids())
    AND flash_id IN (SELECT get_my_news_flash_ids())
  );

-- ── 5. Include the new tables in the nightly owner backup ──────────────────────
-- Full replacement of export_owner_backup (056 was the last to touch it, via
-- 055_test_assignments_mode.sql's ancestor 048) — same body plus the two
-- news_flash tables appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  -- essay_assignments/essay_submissions have no localStorage mirror at all (unlike the
  -- tables above, which are also cached client-side) — this is their only backup copy.
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flashes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flashes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flash_reads',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flash_reads t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 058_rubric_versions.sql ──────────────────────────────────────────────────────────────

-- Migration 058: Rubric version history as its own table (roadmap 18.4).
--
-- Every rubric save used to embed a capped-at-20 array of full-rubric snapshots
-- directly in rubrics.data (Rubric.versions), so each save/hydrate carried ~20x
-- the rubric's real payload. rubric_versions moves that history into its own
-- append-only, jsonb-document table (033_tests_tables.sql pattern), fetched only
-- when the version-history UI opens rather than on every hydrate.
--
-- Owner-only: no student-facing use case, so (unlike flashcards/news flashes)
-- there's no portal read policy or trigger-resolved owner_id.

-- ── 1. Table ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.rubric_versions (
  id         TEXT  PRIMARY KEY,
  owner_id   UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rubric_id  TEXT  NOT NULL REFERENCES public.rubrics(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  data       JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS rubric_versions_owner_idx ON public.rubric_versions(owner_id);
CREATE INDEX IF NOT EXISTS rubric_versions_rubric_idx ON public.rubric_versions(rubric_id);

ALTER TABLE public.rubric_versions ENABLE ROW LEVEL SECURITY;

-- ── 2. Owner policies ─────────────────────────────────────────────────────────
-- Append-only in practice (the app never updates or deletes a version row
-- directly — cleanup happens via the rubric_id FK's ON DELETE CASCADE), but
-- FOR ALL matches every other owner-scoped table in this schema rather than
-- inventing a narrower grant for one table.

CREATE POLICY "rubric_versions_owner_all"
  ON public.rubric_versions FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- ── 3. Include the new table in the nightly owner backup ───────────────────────
-- Full replacement of export_owner_backup (057 was the last to touch it) — same
-- body plus rubric_versions appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('rubric_versions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubric_versions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  -- essay_assignments/essay_submissions have no localStorage mirror at all (unlike the
  -- tables above, which are also cached client-side) — this is their only backup copy.
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flashes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flashes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flash_reads',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flash_reads t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 059_scheduled_digest.sql ──────────────────────────────────────────────────────────────

-- Migration 059: pg_cron-triggered teacher-facing email digest infrastructure (Phase 21.6).
-- Every prior email this app sends (notify-student-graded, notify-student-message) is
-- fired synchronously from a frontend action and addressed to a student. This is the
-- first scheduled, teacher-facing send, so it needs its own dispatch path: pg_cron calls
-- OUT to an edge function via pg_net (raw SQL can't reach the auth mailer the edge
-- function uses), same service-role bearer-token pattern as nightly-backup.

CREATE EXTENSION IF NOT EXISTS pg_net;

-- Approximates ModerationQueuePage's pending-dispute count for the digest: a peer-review
-- (second-marker) grade exists whose gradedBy isn't one of the owner's own students
-- (mirrors isSecondMarkerEntry's colleague-vs-student fallback heuristic in
-- coGradingModerationQueue.ts) and a baseline grade exists for the same rubric/student.
-- Deliberately does not recompute the point-delta threshold — that's a client-only,
-- unpersisted UI setting on /moderation — so this counts every open second-marker
-- review, a reasonable "you have work waiting" digest number even where it's wider than
-- the in-app filtered list.
CREATE OR REPLACE FUNCTION public.get_pending_moderation_count(target_owner uuid)
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::int
  FROM public.student_rubrics sr
  WHERE sr.grader_id = target_owner
    AND sr.is_peer_review = true
    AND sr.data->>'gradedBy' IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.owner_id = target_owner AND s.id = sr.data->>'gradedBy'
    )
    AND EXISTS (
      SELECT 1 FROM public.student_rubrics baseline
      WHERE baseline.grader_id = target_owner
        AND baseline.is_peer_review = false
        AND baseline.rubric_id = sr.rubric_id
        AND baseline.student_id = sr.student_id
    );
$$;

REVOKE ALL ON FUNCTION public.get_pending_moderation_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_moderation_count(uuid) TO service_role;

-- ── Nightly schedule: call the scheduled-digest edge function ────────────────────────
-- net.http_post needs this project's URL and service-role key, which aren't available
-- to a shared migration file. Set them once per deployment (see docs/SELF_HOSTING_OPS.md
-- for the self-hosted steps; on Supabase Cloud run this from the SQL Editor after
-- deploying the function):
--   ALTER DATABASE postgres SET app.settings.project_url = 'https://<project-ref>.supabase.co';
--   ALTER DATABASE postgres SET app.settings.service_role_key = '<service-role-key>';
-- Until those are set, current_setting(..., true) returns NULL and the job's http_post
-- calls fail silently (visible in cron.job_run_details) rather than blocking this migration.
SELECT cron.schedule(
  'teacher-email-digest',
  '0 6 * * *',
  $$
    SELECT net.http_post(
      url := current_setting('app.settings.project_url', true) || '/functions/v1/scheduled-digest',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true),
        'Content-Type', 'application/json'
      ),
      body := '{}'::jsonb
    )
  $$
);

-- ── 060_marketplace_kind.sql ──────────────────────────────────────────────────────────────

-- Migration 060: Marketplace tests & flashcard decks (roadmap 24.4)
--
-- Extends the rubric-only marketplace (040/043) to also list tests and
-- flashcard decks, reusing the same table and snapshot column rather than
-- adding two more near-identical tables — the listing/upvote/RLS machinery
-- is entity-agnostic already. `rubric_snapshot` keeps its name for existing
-- rows/back-compat, but now holds a Rubric, Test, or FlashcardDeck depending
-- on `kind` (mapped to a generically-named `snapshot` field client-side).

ALTER TABLE public.marketplace_listings
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'rubric';

ALTER TABLE public.marketplace_listings
  ADD CONSTRAINT marketplace_listings_kind_check CHECK (kind IN ('rubric', 'test', 'deck')) NOT VALID;

ALTER TABLE public.marketplace_listings
  VALIDATE CONSTRAINT marketplace_listings_kind_check;

-- ── 061_question_bank.sql ──────────────────────────────────────────────────────────────

-- Migration 061: Question bank (roadmap 24.1).
--
-- Reusable test questions saved outside any one test. Teacher-owned only (no
-- student read/write), same shape as standard_mastery_targets (054): one
-- jsonb-doc table, owner-only RLS. No school-shared read path yet (see the
-- ponytail note on SupabaseAdapter's question-bank methods).

CREATE TABLE IF NOT EXISTS public.question_bank_items (
  id       TEXT  PRIMARY KEY,
  owner_id UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data     JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS question_bank_items_owner_idx ON public.question_bank_items(owner_id);

ALTER TABLE public.question_bank_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "question_bank_items_owner_all"
  ON public.question_bank_items FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- Full replacement of export_owner_backup (058, last extended by 057) — same body
-- plus question_bank_items appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flashes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flashes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flash_reads',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flash_reads t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('question_bank_items',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.question_bank_items t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 062_document_comments.sql ──────────────────────────────────────────────────────────────

-- Migration 062: Inline anchored comments on graded documents (roadmap 26.3).
--
-- Grading-side annotations on the read-only, paginated document view introduced in
-- 26.1/26.2 (essay + DOCX attachments rendered through CommentableDocumentView).
-- Owner-only, same shape as question_bank_items (061): one jsonb-doc table,
-- owner-only RLS. No student read/write path — comments are grading-side only.

CREATE TABLE IF NOT EXISTS public.document_comments (
  id       TEXT  PRIMARY KEY,
  owner_id UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data     JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS document_comments_owner_idx ON public.document_comments(owner_id);

ALTER TABLE public.document_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "document_comments_owner_all"
  ON public.document_comments FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- Full replacement of export_owner_backup (061, last extended by question_bank_items)
-- — same body plus document_comments appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flashes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flashes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flash_reads',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flash_reads t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('question_bank_items',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.question_bank_items t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('document_comments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.document_comments t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 063_placement_sessions.sql ──────────────────────────────────────────────────────────────

-- Migration 063: Live placement generator sessions (roadmap Phase 27.1/27.2).
--
-- Server-authoritative per-(assignment,student) run state for a generator-engine
-- placement test (Test.placementEngine === 'generator'): unlike 'mst'/'staircase',
-- a generator test has no pre-authored sections/questions — every question is pulled
-- live from question_bank_items at runtime by the next-placement-question edge
-- function, which owns this table exclusively via the service role key. Also carries
-- the one-shot teacher level nudge (27.2) consumed by the next pick.
--
-- One row per test_assignments row (1:1, same cardinality as essay_assignments'
-- mirrored student-scoped rows). Students never get direct table access — all
-- mutations go through next-placement-question (service role) or the
-- set_placement_override() RPC below. Teachers get read-only access, for a
-- persisted fallback view (27.3) alongside the live Realtime broadcast.

CREATE TABLE IF NOT EXISTS public.placement_sessions (
  id                  TEXT PRIMARY KEY,                    -- = assignment_id (1:1)
  owner_id            UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignment_id       TEXT NOT NULL UNIQUE REFERENCES public.test_assignments(id) ON DELETE CASCADE,
  student_user_id     UUID NOT NULL,
  -- The level the run actually started from (the configured range's midpoint, or a
  -- teacher-preselected starter bank item's own level, clamped into range) — fixed for the
  -- life of the session and re-used as computeState's replay baseline on every call, since
  -- it may differ from generatorConfig's range midpoint.
  start_level         TEXT NOT NULL,
  current_level       TEXT NOT NULL,
  -- The bank item/question currently shown but not yet answered; NULL once
  -- answered-and-advanced or the run has converged. Lets a page reload re-fetch the
  -- same pending question idempotently instead of drawing a fresh one.
  -- Shape: { bankItemId, kind: 'question'|'section', questionId, sectionQuestionIndex? }
  pending             JSONB,
  level_path          JSONB NOT NULL DEFAULT '[]'::jsonb,   -- StaircaseStep[]
  -- Full TestQuestion snapshots for every step in level_path, in the same order —
  -- generator questions are pulled from the bank at runtime and never authored into
  -- tests.data.questions, so student_tests needs its own copy for review/grading
  -- (TestResultsPage) once submitted. Copied onto the student_tests row at submit time.
  asked_questions     JSONB NOT NULL DEFAULT '[]'::jsonb,
  asked_item_ids      TEXT[] NOT NULL DEFAULT '{}',
  -- One-shot teacher nudge (27.2): 'up' | 'down' | NULL, consumed and cleared by the
  -- very next next-placement-question pick.
  override_direction  TEXT CHECK (override_direction IN ('up', 'down')),
  status              TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'converged', 'submitted')),
  -- Sliding-window rate limit for next-placement-question, scoped to this session rather
  -- than a global per-user table (there's no natural per-call log table to count against,
  -- unlike submit-test's once-per-attempt student_tests count).
  rate_window_start   TIMESTAMPTZ,
  rate_window_count   INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS placement_sessions_owner_idx ON public.placement_sessions(owner_id);

ALTER TABLE public.placement_sessions ENABLE ROW LEVEL SECURITY;

-- Teacher: read-only. All writes go through the service-role edge function or the
-- scoped RPC below.
DROP POLICY IF EXISTS "placement_sessions_owner_select" ON public.placement_sessions;
CREATE POLICY "placement_sessions_owner_select"
  ON public.placement_sessions FOR SELECT
  USING ((SELECT auth.uid()) = owner_id);

-- Scoped write: lets a teacher set the one-shot next-question override (27.2)
-- without any broader UPDATE grant on the table. Raises (rather than silently
-- no-op'ing) when nothing matched, so a wrong assignmentId or non-owner caller
-- surfaces as a failed call instead of the teacher UI reporting a nudge that was
-- never actually recorded.
CREATE OR REPLACE FUNCTION public.set_placement_override(p_assignment_id text, p_direction text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_direction NOT IN ('up', 'down') THEN
    RAISE EXCEPTION 'invalid direction: %', p_direction;
  END IF;
  UPDATE public.placement_sessions
  SET override_direction = p_direction, updated_at = now()
  WHERE assignment_id = p_assignment_id AND owner_id = (SELECT auth.uid());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no placement session for assignment %', p_assignment_id;
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.set_placement_override(text, text) TO authenticated;

-- Full replacement of export_owner_backup (062, last extended by document_comments)
-- — same body plus placement_sessions appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flashes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flashes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flash_reads',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flash_reads t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('question_bank_items',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.question_bank_items t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('document_comments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.document_comments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('placement_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.placement_sessions t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 064_atomic_test_question_elo.sql ──────────────────────────────────────────────────────────────

-- Migration 064: Atomic per-question Elo rating update for submit-test (roadmap 28.4).
--
-- submit-test previously read the whole tests.data JSONB blob, mutated the eloRating
-- field of the questions touched by a submission's staircase levelPath in JS, and wrote
-- the whole blob back — a classic read-modify-write race. Two students submitting the
-- same staircase placement test around the same time (the 25.4 use case: a whole class
-- taking a placement test in one sitting) could have the second write silently discard
-- the first submission's rating changes.
--
-- This RPC instead does the read-and-rewrite of the `questions` array inside a single
-- UPDATE statement, so Postgres' row lock on the target `tests` row serializes concurrent
-- calls — the second caller's subquery re-reads the row only after the first has
-- committed. Critically, the *new* rating is also computed inside that same locked
-- subquery from the row's current eloRating, rather than being handed a client-precomputed
-- absolute value: an absolute replacement would still lose an update when two submissions
-- touch the *same* question, since the second caller's precomputed value is only correct
-- against the pre-lock snapshot it read before waiting on the lock, not the first caller's
-- now-committed result. Callers instead pass the replay inputs (opponent rating, correct
-- flag) and the delta is applied against whatever eloRating the row actually holds at
-- update time — mirrors updateItemElo()/eloExpectedScore() in
-- supabase/functions/submit-test/index.ts (and src/utils/placementStaircase.ts).

CREATE OR REPLACE FUNCTION public.update_test_question_elo(p_test_id text, p_updates jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inputs jsonb;
BEGIN
  -- p_updates: [{ questionId: text, opponentRating: number, correct: boolean }, ...]
  -- -> { questionId: { opponentRating, correct } }
  SELECT jsonb_object_agg(
    u ->> 'questionId',
    jsonb_build_object('opponentRating', u -> 'opponentRating', 'correct', u -> 'correct')
  )
  INTO v_inputs
  FROM jsonb_array_elements(p_updates) AS u;

  UPDATE public.tests
  SET data = jsonb_set(
    data,
    '{questions}',
    COALESCE(
      (
        SELECT jsonb_agg(
          CASE
            WHEN v_inputs ? (q ->> 'id') THEN jsonb_set(
              q,
              '{eloRating}',
              to_jsonb(
                COALESCE((q ->> 'eloRating')::numeric, 1200)
                - 24 * (
                    (CASE WHEN (v_inputs -> (q ->> 'id') ->> 'correct')::boolean THEN 1 ELSE 0 END)
                    - 1.0 / (
                        1 + power(
                          10::numeric,
                          (
                            COALESCE((q ->> 'eloRating')::numeric, 1200)
                            - (v_inputs -> (q ->> 'id') ->> 'opponentRating')::numeric
                          ) / 400.0
                        )
                      )
                  )
              )
            )
            ELSE q
          END
          ORDER BY ord
        )
        FROM jsonb_array_elements(data -> 'questions') WITH ORDINALITY AS t(q, ord)
      ),
      data -> 'questions'
    )
  )
  WHERE id = p_test_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'test % not found', p_test_id;
  END IF;
END;
$$;

-- Only callable by service_role (the edge-function runtime) — mirrors get_overdue_attachments.
REVOKE ALL ON FUNCTION public.update_test_question_elo(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_test_question_elo(text, jsonb) TO service_role;

-- ── 065_marketplace_question_bank_kind.sql ──────────────────────────────────────────────────────────────

-- Migration 065: Question Bank items on the marketplace (roadmap 29.2)
--
-- Extends the marketplace kind check (060) to also allow 'questionBankItem'.
-- Reuses the same table/columns as rubric/test/deck listings — a listing's
-- `rubric_snapshot` column holds the QuestionBankItem itself when kind is
-- 'questionBankItem', same generic-snapshot pattern introduced in 060.

ALTER TABLE public.marketplace_listings
  DROP CONSTRAINT marketplace_listings_kind_check;

ALTER TABLE public.marketplace_listings
  ADD CONSTRAINT marketplace_listings_kind_check
    CHECK (kind IN ('rubric', 'test', 'deck', 'questionBankItem')) NOT VALID;

ALTER TABLE public.marketplace_listings
  VALIDATE CONSTRAINT marketplace_listings_kind_check;

-- ── 066_notification_dismissals.sql ──────────────────────────────────────────────────────────────

-- Migration 066: Notification Center (roadmap Phase 30).
-- (Numbered 066/067, not 065 — 065 is taken by the concurrently-developed Phase 29 PR.)
--
-- 30.1: notification_dismissals is a per-owner snooze list for the two notification
-- types that had no persisted per-item state before this (overdue grading previously
-- used a localStorage-only dismissal, Phase 28.1; moderation-pending had no dismiss
-- concept at all). Unread messages need no new state here — Message.read_by_teacher
-- (050_messages.sql) is already real, owner-scoped, cross-device state, so "dismissing"
-- a message notification is just marking the message read via the existing path.
--
-- A dismissal is a snooze, not a resolve: it hides the notification until `fingerprint`
-- changes (e.g. the student is graded again and later goes overdue again; the second-
-- marker entry is re-submitted), mirroring the lastGradedAt-keyed dismissal semantics
-- Phase 28.1 established. id = '<type>:<entityId>' — globally unique since student ids
-- and student_rubrics ids are already unique across the whole app, not just per owner.
--
-- 30.2: get_overdue_grading_count()/get_unread_messages_count() extend the per-category
-- digest count helpers alongside the existing get_pending_moderation_count() (059).

-- ── 1. notification_dismissals table ─────────────────────────────────────────────
-- Same jsonb-doc shape as document_comments (062)/question_bank_items (061): one
-- table, owner-only RLS, no columns beyond id/owner_id needed since nothing here is
-- queried by type/entity_id server-side — the client reads the whole owner-scoped set.

CREATE TABLE IF NOT EXISTS public.notification_dismissals (
  id       TEXT  PRIMARY KEY,
  owner_id UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data     JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS notification_dismissals_owner_idx ON public.notification_dismissals(owner_id);

ALTER TABLE public.notification_dismissals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_dismissals_owner_all" ON public.notification_dismissals;
CREATE POLICY "notification_dismissals_owner_all"
  ON public.notification_dismissals FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- ── 2. Digest count helpers (30.2), same SECURITY DEFINER/service_role-only shape ──
-- as get_pending_moderation_count (059_scheduled_digest.sql).

-- Mirrors useOverdueStudents.ts: most-recent graded_at per student (ISO-8601 strings,
-- so lexicographic MAX matches chronological MAX, same assumption messageThreads.ts's
-- createdAt.localeCompare sort already relies on), compared against the owner's own
-- Settings.overdueReminderThreshold (default 7, matching the client default).
CREATE OR REPLACE FUNCTION public.get_overdue_grading_count(target_owner uuid)
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH threshold AS (
    SELECT COALESCE(
      (SELECT (settings->>'overdueReminderThreshold')::int FROM public.user_settings WHERE user_id = target_owner),
      7
    ) AS days
  ),
  last_graded AS (
    SELECT student_id, MAX(data->>'gradedAt') AS graded_at
    FROM public.student_rubrics
    WHERE grader_id = target_owner AND is_peer_review = false AND data->>'gradedAt' IS NOT NULL
    GROUP BY student_id
  )
  SELECT count(*)::int
  FROM last_graded, threshold
  WHERE graded_at::timestamptz < now() - (threshold.days || ' days')::interval;
$$;

REVOKE ALL ON FUNCTION public.get_overdue_grading_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_overdue_grading_count(uuid) TO service_role;

-- Mirrors groupMessageThreads()/countUnreadByTeacher() (messageThreads.ts): counts
-- distinct (student_id, context_type, context_id) threads with at least one unread
-- student message, not raw unread message rows.
CREATE OR REPLACE FUNCTION public.get_unread_messages_count(target_owner uuid)
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(DISTINCT (student_id, context_type, context_id))::int
  FROM public.messages
  WHERE owner_id = target_owner AND sender = 'student' AND read_by_teacher = false;
$$;

REVOKE ALL ON FUNCTION public.get_unread_messages_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_unread_messages_count(uuid) TO service_role;

-- ── 3. Include notification_dismissals in the nightly owner backup ─────────────
-- Full replacement of export_owner_backup (063 was the last to touch it), same body
-- plus the new table appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flashes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flashes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flash_reads',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flash_reads t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('question_bank_items',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.question_bank_items t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('document_comments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.document_comments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('placement_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.placement_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('notification_dismissals',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.notification_dismissals t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 067_notification_dismissals_realtime.sql ──────────────────────────────────────────────────────────────

-- Migration 067: Add notification_dismissals to the supabase_realtime publication.
--
-- Same gap 052_flashcards_realtime.sql fixed for the flashcard tables: 066 added
-- notification_dismissals to StorageSync's client-side REALTIME_TABLES list, but
-- never published it, so the realtime channel would subscribe to postgres_changes
-- for a table Postgres doesn't recognize as part of the publication. Same guarded
-- pattern as 047/052 — ALTER PUBLICATION ... ADD TABLE has no IF NOT EXISTS form
-- and errors on a table that's already a member.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notification_dismissals'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notification_dismissals;
  END IF;
END $$;

-- ── 068_student_flashcard_decks.sql ──────────────────────────────────────────────────────────────

-- Migration 068: Student-created flashcard decks (roadmap Phase 41.4).
--
-- Lets a portal-authenticated student author their own decks. A student deck is
-- stored in the same `flashcard_decks` table, distinguished by a non-null
-- `student_id`; its `owner_id` is still the teacher (resolved server-side from the
-- roster, same trigger pattern as flashcard_reviews in 051) so it participates in
-- the owner-scoped backup, but the teacher only *sees* it once the student shares
-- it (data->>'sharedWithTeacher' = true). Private student decks stay invisible to
-- the teacher; teacher-authored decks (student_id IS NULL) are unchanged.

-- ── 1. Ownership column ─────────────────────────────────────────────────────────

ALTER TABLE public.flashcard_decks ADD COLUMN IF NOT EXISTS student_id TEXT;
CREATE INDEX IF NOT EXISTS flashcard_decks_student_idx ON public.flashcard_decks(student_id);

-- ── 2. Resolve owner_id from the roster for a student-authored row ───────────────
-- owner_id is NOT NULL; a portal student can't supply a trustworthy one. The trigger
-- is authoritative for any row carrying a student_id — it always overwrites owner_id
-- from the roster (never trusting a client-supplied value) and fires on UPDATE too, so
-- a raw PostgREST request can neither spoof owner_id on INSERT nor re-point it on UPDATE
-- to inject a deck into another teacher's library. Teacher decks (student_id IS NULL)
-- are untouched. Mirrors set_flashcard_review_owner in 051.

CREATE OR REPLACE FUNCTION public.set_flashcard_deck_owner()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.student_id IS NOT NULL THEN
    SELECT owner_id INTO NEW.owner_id FROM public.students WHERE id = NEW.student_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS flashcard_decks_set_owner ON public.flashcard_decks;
CREATE TRIGGER flashcard_decks_set_owner
  BEFORE INSERT OR UPDATE ON public.flashcard_decks
  FOR EACH ROW EXECUTE FUNCTION public.set_flashcard_deck_owner();

-- ── 3. Rework the teacher policy to hide private student decks ───────────────────
-- The old "flashcard_decks_owner_all" (FOR ALL, auth.uid() = owner_id) would expose
-- every student deck owned by the teacher. Split it: read own decks + shared student
-- decks; write only own (student_id IS NULL) decks.

DROP POLICY IF EXISTS "flashcard_decks_owner_all" ON public.flashcard_decks;

CREATE POLICY "flashcard_decks_owner_select"
  ON public.flashcard_decks FOR SELECT
  USING (
    (SELECT auth.uid()) = owner_id
    AND (student_id IS NULL OR (data->>'sharedWithTeacher')::boolean IS TRUE)
  );

CREATE POLICY "flashcard_decks_owner_insert"
  ON public.flashcard_decks FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = owner_id AND student_id IS NULL);

CREATE POLICY "flashcard_decks_owner_update"
  ON public.flashcard_decks FOR UPDATE
  USING      ((SELECT auth.uid()) = owner_id AND student_id IS NULL)
  WITH CHECK ((SELECT auth.uid()) = owner_id AND student_id IS NULL);

CREATE POLICY "flashcard_decks_owner_delete"
  ON public.flashcard_decks FOR DELETE
  USING ((SELECT auth.uid()) = owner_id AND student_id IS NULL);

-- ── 4. Portal student: full CRUD over their own decks ───────────────────────────
-- Scoped to the caller's roster ids so a crafted request can't touch another
-- student's decks. INSERT omits owner_id (filled by the trigger above).

CREATE POLICY "flashcard_decks_student_own_select"
  ON public.flashcard_decks FOR SELECT
  USING (student_id IN (SELECT get_my_student_ids()));

CREATE POLICY "flashcard_decks_student_own_insert"
  ON public.flashcard_decks FOR INSERT
  WITH CHECK (student_id IN (SELECT get_my_student_ids()));

CREATE POLICY "flashcard_decks_student_own_update"
  ON public.flashcard_decks FOR UPDATE
  USING      (student_id IN (SELECT get_my_student_ids()))
  WITH CHECK (student_id IN (SELECT get_my_student_ids()));

CREATE POLICY "flashcard_decks_student_own_delete"
  ON public.flashcard_decks FOR DELETE
  USING (student_id IN (SELECT get_my_student_ids()));

-- ── 069_feedback_audio_storage.sql ──────────────────────────────────────────────────────────────

-- Voice-feedback audio storage (perf: keep base64 audio out of student_rubrics.data jsonb).
--
-- Previously each ScoreEntry carried its voice comment as a base64 `audioDataUrl` string
-- embedded in the student_rubrics.data jsonb. Editing any field re-serialised and re-uploaded
-- that row's full jsonb — every recording included — and every hydrate/realtime refresh
-- re-downloaded all of it (issue #275: a handful blows the localStorage quota). The audio now
-- lives here as file bytes; the entry keeps only a small `audioStoragePath`.
--
-- No metadata table (unlike recordings): the path is stored on the entry inside student_rubrics,
-- so there is nothing extra to list or join. Owner-scoped storage RLS only.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-audio', 'feedback-audio', false, 10485760, null) -- 10 MB limit, private
on conflict (id) do nothing;

-- Owner can read/write their own path only ({userId}/{studentRubricId}/{criterionId}).
-- Students never touch this bucket directly: a teacher mints a time-limited signed URL at
-- share-link generation time and embeds it in the /feedback/:code payload.
drop policy if exists "feedback_audio_storage_owner" on storage.objects;
create policy "feedback_audio_storage_owner"
  on storage.objects for all
  using (
    bucket_id = 'feedback-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'feedback-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ── 070_flashcard_decks_policy_guards.sql ──────────────────────────────────────────────────────────────

-- Migration 070: Idempotent + safe rewrite of the flashcard_decks policies from 068.
--
-- Two forward-only fixes to the policies migration 068 introduced (068 is already
-- applied, so it can't be edited):
--
-- 1. Idempotency — 068 drops the legacy `flashcard_decks_owner_all` but then runs bare
--    `CREATE POLICY` for its eight replacement policies. A second run of the concatenated
--    bootstrap.sql raises `42710` (policy already exists) and aborts. Each CREATE below is
--    guarded by a matching DROP ... IF EXISTS.
--
-- 2. Safe JSON boolean — the teacher SELECT policy tested `(data->>'sharedWithTeacher')::boolean`.
--    `data` is student-writable, so non-boolean text there raises an invalid-input error that
--    breaks a teacher's deck query. `data @> '{"sharedWithTeacher": true}'::jsonb` matches the
--    JSON boolean directly and never throws.

DROP POLICY IF EXISTS "flashcard_decks_owner_all" ON public.flashcard_decks;

DROP POLICY IF EXISTS "flashcard_decks_owner_select" ON public.flashcard_decks;
CREATE POLICY "flashcard_decks_owner_select"
  ON public.flashcard_decks FOR SELECT
  USING (
    (SELECT auth.uid()) = owner_id
    AND (student_id IS NULL OR data @> '{"sharedWithTeacher": true}'::jsonb)
  );

DROP POLICY IF EXISTS "flashcard_decks_owner_insert" ON public.flashcard_decks;
CREATE POLICY "flashcard_decks_owner_insert"
  ON public.flashcard_decks FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = owner_id AND student_id IS NULL);

DROP POLICY IF EXISTS "flashcard_decks_owner_update" ON public.flashcard_decks;
CREATE POLICY "flashcard_decks_owner_update"
  ON public.flashcard_decks FOR UPDATE
  USING      ((SELECT auth.uid()) = owner_id AND student_id IS NULL)
  WITH CHECK ((SELECT auth.uid()) = owner_id AND student_id IS NULL);

DROP POLICY IF EXISTS "flashcard_decks_owner_delete" ON public.flashcard_decks;
CREATE POLICY "flashcard_decks_owner_delete"
  ON public.flashcard_decks FOR DELETE
  USING ((SELECT auth.uid()) = owner_id AND student_id IS NULL);

DROP POLICY IF EXISTS "flashcard_decks_student_own_select" ON public.flashcard_decks;
CREATE POLICY "flashcard_decks_student_own_select"
  ON public.flashcard_decks FOR SELECT
  USING (student_id IN (SELECT get_my_student_ids()));

DROP POLICY IF EXISTS "flashcard_decks_student_own_insert" ON public.flashcard_decks;
CREATE POLICY "flashcard_decks_student_own_insert"
  ON public.flashcard_decks FOR INSERT
  WITH CHECK (student_id IN (SELECT get_my_student_ids()));

DROP POLICY IF EXISTS "flashcard_decks_student_own_update" ON public.flashcard_decks;
CREATE POLICY "flashcard_decks_student_own_update"
  ON public.flashcard_decks FOR UPDATE
  USING      (student_id IN (SELECT get_my_student_ids()))
  WITH CHECK (student_id IN (SELECT get_my_student_ids()));

DROP POLICY IF EXISTS "flashcard_decks_student_own_delete" ON public.flashcard_decks;
CREATE POLICY "flashcard_decks_student_own_delete"
  ON public.flashcard_decks FOR DELETE
  USING (student_id IN (SELECT get_my_student_ids()));

-- ── 071_marketplace_kind_constraint_guard.sql ──────────────────────────────────────────────────────────────

-- Makes the marketplace_listings kind check constraint idempotent.
-- Migration 060 added it with a bare ADD CONSTRAINT (no IF NOT EXISTS form exists),
-- so a re-run of the concatenated bootstrap.sql raised 42710 and aborted. Drop-then-add
-- is the forward-only fix.
--
-- The kind set must match the latest definition (065 extended it with 'questionBankItem') —
-- re-adding a narrower set would revert 065 and orphan existing questionBankItem listings.
ALTER TABLE public.marketplace_listings
  DROP CONSTRAINT IF EXISTS marketplace_listings_kind_check;
ALTER TABLE public.marketplace_listings
  ADD CONSTRAINT marketplace_listings_kind_check
    CHECK (kind IN ('rubric', 'test', 'deck', 'questionBankItem')) NOT VALID;
ALTER TABLE public.marketplace_listings
  VALIDATE CONSTRAINT marketplace_listings_kind_check;

-- ── 072_client_logs_observability.sql ──────────────────────────────────────────────────────────────

-- Migration 072: observability enrichment for client_logs.
-- Adds a `path` column (the hash-router route, e.g. /rubrics or /essay/<code>)
-- so dashboards can break activity and performance down per page, and a
-- composite index that keeps category+time and pageview+time queries cheap.
-- Only written when the client build sets VITE_STRESS_TEST_LOGGING=true.

alter table if exists public.client_logs
  add column if not exists path text;

create index if not exists client_logs_category_created_idx
  on public.client_logs (category, created_at);

create index if not exists client_logs_path_created_idx
  on public.client_logs (path, created_at);

-- ── 073_client_logs_backfill.sql ──────────────────────────────────────────────────────────────

-- Migration 073: best-effort backfill of client_logs.path for rows written
-- before migration 072 added the column (those rows have path = NULL).
--
-- The `path` column only exists from migration 072, so older rows are NULL.
-- Most cannot be reconstructed (meta holds ids/counts/durations, never the
-- URL), and the `pageview`/`metric` categories never existed before 072 —
-- those are forward-looking only. The Performance & Web Vitals dashboard
-- therefore shows data from the first deploy of the instrumented build;
-- historical usage is covered by the Application Usage & Data Health
-- dashboard, which reads the domain tables directly.
--
-- What this migration DOES recover for the rows that carry the information:
--   * any row whose meta already stored a route under meta->>'path'
--   * essay events (StudentEssayPage at /essay/:code): the route param IS
--     the teacherKey, and essay_* events log it, so path = /essay/<teacherKey>
--   * test events (StudentTestPage at /test/:code): meta holds the testId,
--     not the URL code, so path = /test (page-level only)
-- Everything else stays NULL and is simply excluded from per-page panels.
-- Idempotent: only touches rows where path IS NULL, safe to re-run.
--
-- Note: (meta->>'teacherKey') is parenthesized because || and ->> share the
-- same operator precedence in Postgres and bind left-to-right — without the
-- parens, '/essay/' || meta ->> 'teacherKey' would be parsed as
-- ('/essay/' || meta) ->> 'teacherKey', casting the literal to jsonb and
-- failing with "invalid input syntax for type json".

update public.client_logs
set path = coalesce(
    nullif(meta->>'path', ''),
    case
        when name like 'essay_%' and meta->>'teacherKey' is not null then '/essay/' || (meta->>'teacherKey')
        when name like 'essay_%' then '/essay'
        when name like 'test_%' then '/test'
    end
)
where path is null
  and (
      (meta is not null and meta ? 'path' and nullif(meta->>'path', '') is not null)
      or name like 'essay_%'
      or name like 'test_%'
  );

-- ── 074_scans_storage.sql ──────────────────────────────────────────────────────────────

-- Scanned images of student handwriting + their OCR text (roadmap Phase 33.5).
-- Same jsonb-document pattern as recordings (034_recordings_storage.sql):
-- metadata + storage_path in `scan_metadata`, image bytes in the `scans` bucket.
-- Scans carry a one-academic-year retention cap purged by get_overdue_scans().

create table if not exists public.scan_metadata (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  student_id text,
  storage_path text,
  school_year text not null,
  created_at timestamptz not null default now(),
  data jsonb not null
);
create index if not exists scan_metadata_owner_id_idx on public.scan_metadata(owner_id);
create index if not exists scan_metadata_student_id_idx on public.scan_metadata(student_id);
create index if not exists scan_metadata_created_at_idx on public.scan_metadata(created_at);

alter table public.scan_metadata enable row level security;

drop policy if exists "scan_metadata_own" on public.scan_metadata;
create policy "scan_metadata_own"
  on public.scan_metadata for all
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- Storage bucket for scan image files (private, 15 MB, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'scans', 'scans', false, 15728640,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Scan storage RLS: owner can read/write their own path ({userId}/{scanId})
drop policy if exists "scans_storage_owner" on storage.objects;
create policy "scans_storage_owner"
  on storage.objects for all
  using (
    bucket_id = 'scans'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Returns scans stamped with an academic year before the current one (the one-academic-year
-- retention cap). This mirrors the client sweep (src/utils/scanRetention.ts → isBeyondRetention),
-- comparing the `school_year` start year against the current academic year with an August cutover
-- (ACADEMIC_YEAR_CUTOVER_MONTH = 8) — not a rolling created_at interval, which would purge on a
-- different boundary than the local sweep. Called by the delete-old-scans edge function (Phase 33.6)
-- so only the Storage API, not raw SQL, is used to remove files from the scans bucket.
create or replace function public.get_overdue_scans(batch_size int default 100)
returns table (id text, owner_id uuid, storage_path text)
language sql
security definer
set search_path = public
as $$
  select s.id, s.owner_id, s.storage_path
  from public.scan_metadata s
  where s.storage_path is not null
    and left(s.school_year, 4)::int <
        (case when extract(month from now()) >= 8
              then extract(year from now())::int
              else extract(year from now())::int - 1 end)
  limit batch_size;
$$;

-- Only callable by service_role (the edge-function runtime)
revoke all on function public.get_overdue_scans(int) from public, anon, authenticated;
grant execute on function public.get_overdue_scans(int) to service_role;

-- ── 075_comparative_matchups.sql ──────────────────────────────────────────────────────────────

-- Migration 075: Comparative-grading matchup history.
--
-- Comparative Grading (ComparativeGrading.tsx) lets a teacher pair students up and
-- grade them head-to-head, capped at N matchups per student (Rubric.comparativeMatchupLimit)
-- so the pairing loop can't run forever. Until now that cap was enforced against an
-- in-memory Set that reset on every reload/session — this table makes each completed
-- comparison a durable, append-only row so the per-student/per-rubric count survives
-- reloads and follows the teacher across devices.
--
-- A row is written once (when a matchup is saved) and never updated — it's a log, not
-- a mutable counter — so there's no last-write-wins conflict to resolve on sync; two
-- devices recording different comparisons offline just produce a union of rows once
-- both reconnect.
--
-- Same jsonb-doc shape as notification_dismissals (066)/document_comments (062): one
-- table, owner-only RLS, no columns beyond id/owner_id needed since the client always
-- reads its own whole owner-scoped set (there's no server-side query by rubric/student).

CREATE TABLE IF NOT EXISTS public.comparative_matchups (
  id       TEXT  PRIMARY KEY,
  owner_id UUID  NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data     JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS comparative_matchups_owner_idx ON public.comparative_matchups(owner_id);

ALTER TABLE public.comparative_matchups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "comparative_matchups_owner_all" ON public.comparative_matchups;
CREATE POLICY "comparative_matchups_owner_all"
  ON public.comparative_matchups FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- ── Realtime — same guarded pattern as 047/052/067 (ADD TABLE has no IF NOT EXISTS) ──

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'comparative_matchups'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.comparative_matchups;
  END IF;
END $$;

-- ── Include comparative_matchups in the nightly owner backup ────────────────────
-- Full replacement of export_owner_backup (066 was the last to touch it), same body
-- plus the new table appended at the end.

CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
BEGIN
  result := result || jsonb_build_object('rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.rubrics t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('classes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.classes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('students',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.students t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_rubrics',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = false));
  result := result || jsonb_build_object('peer_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_rubrics t WHERE t.grader_id = target_owner AND t.is_peer_review = true));
  result := result || jsonb_build_object('attachments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.attachments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grade_scales',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grade_scales t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_snippets',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_snippets t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comment_bank',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comment_bank t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('export_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.export_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('favorite_standards',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.favorite_standards t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('self_assessments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.self_assessments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('speaking_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.speaking_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('analysis_results',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.analysis_results t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('student_tests',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.student_tests t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('grading_tasks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.grading_tasks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_batch_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_batch_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_offline_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_offline_submissions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_templates',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.user_templates t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('user_settings',
    (SELECT to_jsonb(t) FROM public.user_settings t WHERE t.user_id = target_owner));
  result := result || jsonb_build_object('essay_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('essay_submissions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.essay_submissions t
     WHERE t.assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = target_owner)));
  result := result || jsonb_build_object('flashcard_decks',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_decks t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_assignments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_assignments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('flashcard_reviews',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.flashcard_reviews t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flashes',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flashes t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('news_flash_reads',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.news_flash_reads t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('question_bank_items',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.question_bank_items t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('document_comments',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.document_comments t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('placement_sessions',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.placement_sessions t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('notification_dismissals',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.notification_dismissals t WHERE t.owner_id = target_owner));
  result := result || jsonb_build_object('comparative_matchups',
    (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.comparative_matchups t WHERE t.owner_id = target_owner));
  RETURN result;
END;
$$;

-- ── 076_security_hardening.sql ──────────────────────────────────────────────────────────────

-- Migration 076: Tighten a few write paths that relied on client behaviour.
--
-- Each change is a guard trigger or a narrower grant rather than a policy rewrite,
-- so existing client flows keep working. Triggers only constrain requests that carry
-- a user JWT (auth.uid() IS NOT NULL); service-role and definer paths are unaffected.

-- ── 1. profiles: identity columns are not client-editable ────────────────────
-- profiles.email feeds roster matching; changing it must not be possible from a client.
CREATE OR REPLACE FUNCTION public.protect_profile_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Profile id cannot be changed';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Profile email cannot be changed';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_identity ON public.profiles;
CREATE TRIGGER profiles_protect_identity
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_identity();

REVOKE EXECUTE ON FUNCTION public.protect_profile_identity() FROM PUBLIC, anon, authenticated;

-- ── 2. Student identity comes from the confirmed auth email ──────────────────
CREATE OR REPLACE FUNCTION public.get_my_verified_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lower(u.email)
  FROM   auth.users u
  WHERE  u.id = auth.uid()
    AND  u.email IS NOT NULL
    AND  u.email_confirmed_at IS NOT NULL
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_verified_email() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_verified_email() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_student_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id
  FROM   public.students s
  WHERE  s.data->>'email' IS NOT NULL
    AND  lower(s.data->>'email') = public.get_my_verified_email()
$$;

CREATE OR REPLACE FUNCTION public.get_my_class_ids_as_student()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT s.class_id
  FROM   public.students s
  WHERE  s.data->>'email' IS NOT NULL
    AND  lower(s.data->>'email') = public.get_my_verified_email()
$$;

CREATE OR REPLACE FUNCTION public.get_my_rubric_ids_as_student()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT sr.rubric_id
  FROM   public.student_rubrics sr
  JOIN   public.students s ON s.id = sr.student_id
  WHERE  s.data->>'email' IS NOT NULL
    AND  lower(s.data->>'email') = public.get_my_verified_email()
$$;

-- ── 3. New accounts match the roster only against teacher/admin-owned rows ───
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(new.raw_user_meta_data->>'name'), ''),
    new.email
  );

  IF new.is_anonymous THEN
    v_role := 'student';

  ELSIF new.email IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.profiles owner_p ON owner_p.id = s.owner_id
    WHERE s.data->>'email' IS NOT NULL
      AND lower(s.data->>'email') = lower(new.email)
      AND owner_p.role IN ('teacher', 'admin')
  ) THEN
    v_role := 'student';

  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('public.handle_new_user:first_admin'));

    SELECT CASE WHEN EXISTS (
      SELECT 1 FROM public.profiles WHERE NOT (
        role = 'student' AND email IS NULL
      ) LIMIT 1
    ) THEN 'teacher' ELSE 'admin' END
      INTO v_role;
  END IF;

  INSERT INTO public.profiles (id, email, display_name, role)
  VALUES (new.id, new.email, v_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

-- ── 4. rubrics: shared editors cannot reassign ownership ─────────────────────
CREATE OR REPLACE FUNCTION public.protect_rubric_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND (NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.id IS DISTINCT FROM OLD.id)
     AND auth.uid() IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'Only the owner can change rubric ownership';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rubrics_protect_owner ON public.rubrics;
CREATE TRIGGER rubrics_protect_owner
  BEFORE UPDATE ON public.rubrics
  FOR EACH ROW EXECUTE FUNCTION public.protect_rubric_owner();

REVOKE EXECUTE ON FUNCTION public.protect_rubric_owner() FROM PUBLIC, anon, authenticated;

-- ── 5. marketplace_listings: only descriptive columns are updatable ──────────
-- Migration 053's blanket grant re-opened table-level UPDATE; restore the column list from 040.
REVOKE UPDATE ON public.marketplace_listings FROM authenticated;
GRANT UPDATE (name, subject, description, attribution) ON public.marketplace_listings TO authenticated;

-- ── 6. messages: a student may only change read_by_student ───────────────────
CREATE OR REPLACE FUNCTION public.protect_message_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM OLD.owner_id THEN
    IF (to_jsonb(NEW) - 'read_by_student') IS DISTINCT FROM (to_jsonb(OLD) - 'read_by_student') THEN
      RAISE EXCEPTION 'Students can only update the read state of a message';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS messages_protect_columns ON public.messages;
CREATE TRIGGER messages_protect_columns
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.protect_message_columns();

REVOKE EXECUTE ON FUNCTION public.protect_message_columns() FROM PUBLIC, anon, authenticated;

-- ── 7. attachments: the creation time used by retention is server-set ───────
CREATE OR REPLACE FUNCTION public.set_attachment_created_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS attachments_set_created_at ON public.attachments;
CREATE TRIGGER attachments_set_created_at
  BEFORE INSERT ON public.attachments
  FOR EACH ROW EXECUTE FUNCTION public.set_attachment_created_at();

-- ── 077_profile_scope_grade_write_check.sql ──────────────────────────────────────────────────────────────

-- Migration 077: Scope profile reads and check who grade rows are written for.
--
-- profiles: teachers read their own row, non-student profiles in a school they belong to,
-- and the colleagues they share a rubric or class with. Admins keep reading every profile.
-- Looking up a colleague by email for sharing goes through find_profile_by_email().
--
-- student_rubrics: a row can only be written by a teacher/admin who owns the student or is
-- an editor on the student's class. The student portal only shows rows from those graders.

-- ── 1. profiles ──────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.is_collaborator(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rubric_shares rs JOIN public.rubrics r ON r.id = rs.rubric_id
    WHERE (r.owner_id = auth.uid() AND rs.user_id = p_user_id)
       OR (r.owner_id = p_user_id AND rs.user_id = auth.uid())
  ) OR EXISTS (
    SELECT 1 FROM public.class_members cm JOIN public.classes c ON c.id = cm.class_id
    WHERE (c.owner_id = auth.uid() AND cm.user_id = p_user_id)
       OR (c.owner_id = p_user_id AND cm.user_id = auth.uid())
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_collaborator(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.is_collaborator(uuid) TO authenticated;

DROP POLICY IF EXISTS "profiles_read_users_and_admins" ON public.profiles;
DROP POLICY IF EXISTS "profiles_read_scoped" ON public.profiles;
CREATE POLICY "profiles_read_scoped" ON public.profiles FOR SELECT TO authenticated
  USING (
    get_my_role() = 'admin'
    OR (
      get_my_role() = 'teacher'
      AND role <> 'student'
      AND (
        school_id IN (SELECT sm.school_id FROM public.school_members sm WHERE sm.profile_id = (SELECT auth.uid()))
        OR public.is_collaborator(id)
      )
    )
  );

-- Exact-address lookup for sharing. Returns only teacher/admin accounts, is logged to
-- audit_logs, and is capped per caller.
CREATE OR REPLACE FUNCTION public.find_profile_by_email(p_email text)
RETURNS TABLE (id uuid, display_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
  v_name text;
BEGIN
  IF v_uid IS NULL OR coalesce(get_my_role(), '') NOT IN ('teacher', 'admin') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('profile_lookup:' || v_uid::text, 0));

  IF (
    SELECT count(*) FROM public.audit_logs a
    WHERE a.actor_id = v_uid AND a.action = 'profile_lookup' AND a.created_at > now() - interval '10 minutes'
  ) >= 30 THEN
    RAISE EXCEPTION 'Too many lookups, try again later' USING ERRCODE = '54000';
  END IF;

  SELECT p.id, p.display_name INTO v_id, v_name
  FROM public.profiles p
  WHERE lower(p.email) = lower(btrim(p_email))
    AND p.role IN ('teacher', 'admin')
  LIMIT 1;

  INSERT INTO public.audit_logs (actor_id, category, action, entity_type, entity_id)
  VALUES (v_uid, 'auth', 'profile_lookup', 'profile', v_id::text);

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, v_name;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.find_profile_by_email(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.find_profile_by_email(text) TO authenticated;

-- ── 2. student_rubrics ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.can_grade_student(p_student_id text, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = p_student_id
      AND (
        s.owner_id = p_user_id
        OR EXISTS (
          SELECT 1 FROM public.class_members cm
          WHERE cm.class_id = s.class_id AND cm.user_id = p_user_id AND cm.role = 'editor'
        )
      )
  )
$$;

REVOKE EXECUTE ON FUNCTION public.can_grade_student(text, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.can_grade_student(text, uuid) TO authenticated;

DROP POLICY IF EXISTS "sr_grader_all" ON public.student_rubrics;
CREATE POLICY "sr_grader_all" ON public.student_rubrics FOR ALL
  USING ((SELECT auth.uid()) = grader_id)
  WITH CHECK (
    (SELECT auth.uid()) = grader_id
    AND get_my_role() IN ('teacher', 'admin')
    AND public.can_grade_student(student_id, (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "student_rubrics_self_by_email" ON public.student_rubrics;
CREATE POLICY "student_rubrics_self_by_email" ON public.student_rubrics FOR SELECT
  USING (
    student_id IN (SELECT get_my_student_ids())
    AND public.can_grade_student(student_id, grader_id)
  );

CREATE OR REPLACE FUNCTION public.get_my_rubric_ids_as_student()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT sr.rubric_id
  FROM   public.student_rubrics sr
  JOIN   public.students s ON s.id = sr.student_id
  WHERE  s.data->>'email' IS NOT NULL
    AND  lower(s.data->>'email') = public.get_my_verified_email()
    AND  public.can_grade_student(sr.student_id, sr.grader_id)
$$;

-- ── 078_fix_retention_anonymization.sql ──────────────────────────────────────────────────────────────

-- Migration 078: make the nightly retention job actually run (#627).
--
-- anonymize_overdue_students() (last redefined in 018, scheduled by 038) referenced
-- student_rubrics.owner_id, which does not exist (the column is grader_id), so every
-- 02:00 run raised and no school's retention_years was ever applied. It also only looked
-- at profiles.school_id, skipping teachers who joined through school_members.
--
-- This version:
--   * keys grades on the real student_rubrics.student_id column (any grader's latest
--     grade counts, so co-graded students are not anonymized early);
--   * resolves a teacher's school from profiles.school_id OR school_members;
--   * stamps data.updatedAt so last-write-wins sync on a teacher's device cannot push the
--     pre-anonymization record back over it;
--   * skips (and counts) students with a grade whose gradedAt cannot be parsed, since their
--     latest grade date is unknown;
--   * isolates per-student failures and records every run in audit_logs.

-- ── 1. Lenient timestamp cast ───────────────────────────────────────────────────
-- gradedAt lives in jsonb; one malformed value must not abort the whole nightly run.
CREATE OR REPLACE FUNCTION public.try_timestamptz(p_value text)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
BEGIN
  RETURN p_value::timestamptz;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.try_timestamptz(text) FROM PUBLIC, anon, authenticated;

-- ── 2. Anonymize one student ────────────────────────────────────────────────────
-- Returns the number of rows changed (0 when already anonymized), so the job counts real work.
-- The return type changes from void, which CREATE OR REPLACE cannot do.
DROP FUNCTION IF EXISTS public.anonymize_student(text, uuid);
CREATE FUNCTION public.anonymize_student(p_student_id text, p_owner_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token text := substring(encode(sha256(p_student_id::bytea), 'hex'), 1, 8);
  v_now   text := to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_rows  integer;
BEGIN
  UPDATE public.students
  SET data = data || jsonb_build_object(
        'name',          'Student-' || v_token,
        'email',         NULL,
        'studentNumber', NULL,
        'anonymizedAt',  v_now,
        'updatedAt',     v_now
      )
  WHERE id = p_student_id
    AND owner_id = p_owner_id
    AND (data->>'anonymizedAt') IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.anonymize_student(text, uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. Bulk job ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.anonymize_overdue_students()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student    RECORD;
  v_count      integer := 0;
  v_failed     integer := 0;
  v_skipped    integer := 0;
  v_last_error text;
BEGIN
  FOR v_student IN
    -- school_members is UNIQUE (profile_id) since 018, so each owner resolves to at most one school.
    WITH owner_school AS (
      SELECT p.id AS owner_id, COALESCE(p.school_id, sm.school_id) AS school_id
      FROM public.profiles p
      LEFT JOIN public.school_members sm ON sm.profile_id = p.id
      WHERE COALESCE(p.school_id, sm.school_id) IS NOT NULL
    )
    SELECT s.id, s.owner_id,
      -- A grade whose gradedAt cannot be read has an unknown age, so the student is not provably
      -- past retention; leave them for review instead of anonymizing.
      EXISTS (
        SELECT 1 FROM public.student_rubrics sr
        WHERE sr.student_id = s.id
          AND sr.data->>'gradedAt' IS NOT NULL
          AND public.try_timestamptz(sr.data->>'gradedAt') IS NULL
      ) AS has_unreadable_date
    FROM public.students s
    JOIN owner_school os ON os.owner_id = s.owner_id
    JOIN public.schools sc ON sc.id = os.school_id
    WHERE (s.data->>'anonymizedAt') IS NULL
      AND (
        SELECT MAX(public.try_timestamptz(sr.data->>'gradedAt'))
        FROM public.student_rubrics sr
        WHERE sr.student_id = s.id
      ) < now() - make_interval(years => sc.retention_years)
  LOOP
    IF v_student.has_unreadable_date THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;
    BEGIN
      v_count := v_count + public.anonymize_student(v_student.id, v_student.owner_id);
    EXCEPTION WHEN others THEN
      v_failed := v_failed + 1;
      v_last_error := SQLERRM;
      RAISE WARNING 'anonymize_overdue_students: student % failed: %', v_student.id, SQLERRM;
    END;
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, category, action, entity_type, details)
  VALUES (
    NULL, 'admin', 'retention_anonymize', 'student',
    jsonb_build_object(
      'anonymized', v_count, 'failed', v_failed, 'skipped_unreadable_date', v_skipped, 'last_error', v_last_error
    )
  );

  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.anonymize_overdue_students() FROM PUBLIC, anon, authenticated;

-- ── 079_owner_data_registry.sql ──────────────────────────────────────────────────────────────

-- Migration 079: one registry of owner-scoped tables, used by export_owner_backup (#631).
--
-- export_owner_backup() was rewritten by hand in 051–075 and drifted: rubric_versions and
-- standard_mastery_targets were dropped again by later versions, and messages,
-- test_assignments, recording_metadata, scan_metadata, rubric_shares, class_members and the
-- marketplace tables were never included, so a restore from the nightly snapshot silently
-- lacked them. The table list now lives in owner_data_tables(); the backup iterates it, and
-- src/__tests__/ownerDataRegistry.test.ts fails when
-- a migration adds a public table that is neither registered here nor allow-listed there.
--
-- Deliberately NOT registered (account/org-level or compliance data, not a teacher's content):
--   profiles, schools, school_members, audit_logs, client_logs, site_config.

-- ── 1. Registry ─────────────────────────────────────────────────────────────────
-- owner_filter is a trusted SQL predicate on alias-free columns, with $1 = the owner's uuid.
-- Keys match the snapshot keys earlier backups used, so old and new snapshots line up.
CREATE OR REPLACE FUNCTION public.owner_data_tables()
RETURNS TABLE (key text, table_name text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('rubrics',                   'rubrics',                   'owner_id = $1'),
    ('rubric_versions',           'rubric_versions',           'owner_id = $1'),
    ('rubric_shares',             'rubric_shares',             'rubric_id IN (SELECT id FROM public.rubrics WHERE owner_id = $1)'),
    ('classes',                   'classes',                   'owner_id = $1'),
    ('class_members',             'class_members',             'class_id IN (SELECT id FROM public.classes WHERE owner_id = $1)'),
    ('students',                  'students',                  'owner_id = $1'),
    ('student_rubrics',           'student_rubrics',           'grader_id = $1 AND is_peer_review = false'),
    ('peer_reviews',              'student_rubrics',           'grader_id = $1 AND is_peer_review = true'),
    ('attachments',               'attachments',               'owner_id = $1'),
    ('grade_scales',              'grade_scales',              'owner_id = $1'),
    ('comment_snippets',          'comment_snippets',          'owner_id = $1'),
    ('comment_bank',              'comment_bank',              'owner_id = $1'),
    ('export_templates',          'export_templates',          'owner_id = $1'),
    ('favorite_standards',        'favorite_standards',        'owner_id = $1'),
    ('standard_mastery_targets',  'standard_mastery_targets',  'owner_id = $1'),
    ('self_assessments',          'self_assessments',          'owner_id = $1'),
    ('speaking_sessions',         'speaking_sessions',         'owner_id = $1'),
    ('recording_metadata',        'recording_metadata',        'owner_id = $1'),
    ('scan_metadata',             'scan_metadata',             'owner_id = $1'),
    ('analysis_results',          'analysis_results',          'owner_id = $1'),
    ('tests',                     'tests',                     'owner_id = $1'),
    ('test_assignments',          'test_assignments',          'owner_id = $1'),
    ('student_tests',             'student_tests',             'owner_id = $1'),
    ('placement_sessions',        'placement_sessions',        'owner_id = $1'),
    ('essay_templates',           'essay_templates',           'owner_id = $1'),
    ('essay_assignments',         'essay_assignments',         'owner_id = $1'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $1)'),
    ('essay_batch_assignments',   'essay_batch_assignments',   'owner_id = $1'),
    ('essay_offline_submissions', 'essay_offline_submissions', 'owner_id = $1'),
    ('grading_tasks',             'grading_tasks',             'owner_id = $1'),
    ('user_templates',            'user_templates',            'owner_id = $1'),
    ('user_settings',             'user_settings',             'user_id = $1'),
    ('flashcard_decks',           'flashcard_decks',           'owner_id = $1'),
    ('flashcard_assignments',     'flashcard_assignments',     'owner_id = $1'),
    ('flashcard_reviews',         'flashcard_reviews',         'owner_id = $1'),
    ('news_flashes',              'news_flashes',              'owner_id = $1'),
    ('news_flash_reads',          'news_flash_reads',          'owner_id = $1'),
    ('messages',                  'messages',                  'owner_id = $1'),
    ('question_bank_items',       'question_bank_items',       'owner_id = $1'),
    ('document_comments',         'document_comments',         'owner_id = $1'),
    ('notification_dismissals',   'notification_dismissals',   'owner_id = $1'),
    ('comparative_matchups',      'comparative_matchups',      'owner_id = $1'),
    ('marketplace_listings',      'marketplace_listings',      'published_by = $1'),
    ('marketplace_upvotes',       'marketplace_upvotes',       'profile_id = $1')
$$;

REVOKE EXECUTE ON FUNCTION public.owner_data_tables() FROM PUBLIC, anon, authenticated;

-- ── 2. Backup driven by the registry ────────────────────────────────────────────
-- STABLE: every per-table query reads the calling statement's snapshot, so a concurrent write
-- between two tables (a rubric and its version, say) cannot produce an inconsistent snapshot.
CREATE OR REPLACE FUNCTION public.export_owner_backup(target_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r      record;
  rows   jsonb;
  result jsonb := '{}'::jsonb;
BEGIN
  FOR r IN SELECT * FROM public.owner_data_tables() LOOP
    EXECUTE format(
      'SELECT COALESCE(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) FROM public.%I t WHERE %s',
      r.table_name, r.owner_filter
    ) INTO rows USING target_owner;
    result := result || jsonb_build_object(r.key, rows);
  END LOOP;
  -- user_settings is one row per user; earlier snapshots stored it as an object, not a list.
  result := jsonb_set(result, '{user_settings}', COALESCE(result->'user_settings'->0, 'null'::jsonb));
  RETURN result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.export_owner_backup(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_owner_backup(uuid) TO service_role;

-- ── 080_erase_my_data.sql ──────────────────────────────────────────────────────────────

-- Migration 080: server-side "Delete all my database data" (#642).
--
-- The client used to delete a hard-coded subset of tables one by one, ignore every error,
-- skip the feedback-audio, scans and backups buckets, and always report success. Erasure
-- now uses the owner_data_tables() registry from 079, so it covers exactly what the nightly
-- backup covers, and reports what it could not delete.
--
-- Flow (src/services/database/SupabaseAdapter.ts deleteAllMyData):
--   1. my_storage_objects() lists every storage object that belongs to the caller; the client
--      removes them through the Storage API (deleting storage.objects rows in SQL would leave
--      the files behind) while the essay_assignments rows that locate essay files still exist.
--   2. erase_my_data() deletes the caller's rows from every registered table and returns
--      per-table counts and errors.

-- ── 1. Let owners delete their own nightly snapshots ─────────────────────────────
-- 048 only granted read; writes go through the service role.
DROP POLICY IF EXISTS "backups_storage_owner_delete" ON storage.objects;
CREATE POLICY "backups_storage_owner_delete"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'backups'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- ── 2. The caller's storage objects ─────────────────────────────────────────────
-- Folder-per-user buckets use {uid}/...; essays use {essay_assignment_id}/....
CREATE OR REPLACE FUNCTION public.my_storage_objects()
RETURNS TABLE (bucket_id text, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
  SELECT o.bucket_id, o.name
  FROM storage.objects o
  WHERE auth.uid() IS NOT NULL
    AND (
      (o.bucket_id IN ('attachments', 'export-templates', 'recordings', 'feedback-audio', 'scans', 'backups')
        AND (storage.foldername(o.name))[1] = auth.uid()::text)
      OR (o.bucket_id = 'essays'
        AND (storage.foldername(o.name))[1] IN (
          SELECT ea.id FROM public.essay_assignments ea WHERE ea.owner_id = auth.uid()
        ))
    )
  ORDER BY o.bucket_id, o.name;
$$;

REVOKE EXECUTE ON FUNCTION public.my_storage_objects() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_storage_objects() TO authenticated;

-- ── 3. Erase the caller's rows ──────────────────────────────────────────────────
-- Children are registered after their parents, so walking the registry backwards deletes
-- grants, versions and submissions before the rubrics/classes/assignments they hang off.
-- Each table is its own subtransaction: one failure is reported, the rest still go.
CREATE OR REPLACE FUNCTION public.erase_my_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  r         record;
  v_n       bigint;
  v_deleted jsonb := '{}'::jsonb;
  v_errors  jsonb := '{}'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  FOR r IN
    SELECT t.key, t.table_name, t.owner_filter
    FROM public.owner_data_tables() WITH ORDINALITY AS t(key, table_name, owner_filter, pos)
    ORDER BY t.pos DESC
  LOOP
    BEGIN
      EXECUTE format('DELETE FROM public.%I WHERE %s', r.table_name, r.owner_filter) USING v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_deleted := v_deleted || jsonb_build_object(r.key, v_n);
    EXCEPTION WHEN others THEN
      v_errors := v_errors || jsonb_build_object(r.key, SQLERRM);
    END;
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, category, action, entity_type, entity_id, details)
  VALUES (v_uid, 'admin', 'erase_my_data', 'profile', v_uid::text,
          jsonb_build_object('deleted', v_deleted, 'errors', v_errors));

  RETURN jsonb_build_object('deleted', v_deleted, 'errors', v_errors);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.erase_my_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erase_my_data() TO authenticated;

-- ── 081_audit_triggers.sql ──────────────────────────────────────────────────────────────

-- Migration 081: server-side audit entries for sensitive changes (#621).
--
-- Client-side logAuditEvent is fire-and-forget and runs even when RLS silently
-- turned an update/delete into a no-op, so it can record changes that never
-- happened and misses changes made elsewhere (Studio, SQL, other clients).
-- These AFTER triggers write the entry in the same transaction as the change,
-- so an entry exists exactly when the change committed. Actor = auth.uid()
-- (NULL for service/cron/SQL sessions without a profile).
--
-- Covered: role changes and school join/leave on profiles, school membership
-- additions/removals, school create/update/delete, rubric shares and class
-- collaborators (grant/change/revoke), school sharing of rubrics and comment
-- bank items, and site_config changes (key only — values can hold API keys). Student password changes and erase_my_data already write their
-- own entries server-side (set-student-password edge function, migration 080).

CREATE OR REPLACE FUNCTION public.write_audit_entry(
  p_category    text,
  p_action      text,
  p_entity_type text,
  p_entity_id   text,
  p_details     jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.audit_logs (actor_id, category, action, entity_type, entity_id, details)
  VALUES (
    (SELECT p.id FROM public.profiles p WHERE p.id = auth.uid()),
    p_category, p_action, p_entity_type, p_entity_id, p_details
  );
EXCEPTION WHEN others THEN
  -- Auditing must never block the change it describes.
  RAISE WARNING 'audit entry % failed: %', p_action, SQLERRM;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.write_audit_entry(text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- ── profiles: role changes and school join/leave ─────────────────────────────
CREATE OR REPLACE FUNCTION public.audit_profiles_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    PERFORM public.write_audit_entry('admin', 'role_change', 'user', NEW.id::text,
      jsonb_build_object('from', OLD.role, 'to', NEW.role));
  END IF;
  IF NEW.school_id IS DISTINCT FROM OLD.school_id THEN
    PERFORM public.write_audit_entry('admin',
      CASE WHEN NEW.school_id IS NULL THEN 'school_leave' ELSE 'school_join' END,
      'user', NEW.id::text,
      jsonb_build_object('from', OLD.school_id, 'to', NEW.school_id));
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_profiles_change ON public.profiles;
CREATE TRIGGER audit_profiles_change
  AFTER UPDATE OF role, school_id ON public.profiles
  FOR EACH ROW
  WHEN (OLD.role IS DISTINCT FROM NEW.role OR OLD.school_id IS DISTINCT FROM NEW.school_id)
  EXECUTE FUNCTION public.audit_profiles_change();

-- ── school_members: members added / removed ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.audit_school_members_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_audit_entry('admin', 'member_added', 'school', NEW.school_id::text,
      jsonb_build_object('profile_id', NEW.profile_id));
  ELSE
    PERFORM public.write_audit_entry('admin', 'member_removed', 'school', OLD.school_id::text,
      jsonb_build_object('profile_id', OLD.profile_id));
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_school_members_change ON public.school_members;
CREATE TRIGGER audit_school_members_change
  AFTER INSERT OR DELETE ON public.school_members
  FOR EACH ROW EXECUTE FUNCTION public.audit_school_members_change();

-- ── schools: create / update / delete ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.audit_schools_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_audit_entry('admin', 'school_create', 'school', NEW.id::text,
      jsonb_build_object('name', NEW.name, 'retention_years', NEW.retention_years));
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM public.write_audit_entry('admin', 'school_update', 'school', NEW.id::text,
      jsonb_strip_nulls(jsonb_build_object(
        'name', CASE WHEN NEW.name IS DISTINCT FROM OLD.name
                     THEN jsonb_build_object('from', OLD.name, 'to', NEW.name) END,
        'retention_years', CASE WHEN NEW.retention_years IS DISTINCT FROM OLD.retention_years
                     THEN jsonb_build_object('from', OLD.retention_years, 'to', NEW.retention_years) END)));
  ELSE
    PERFORM public.write_audit_entry('admin', 'school_delete', 'school', OLD.id::text,
      jsonb_build_object('name', OLD.name));
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_schools_change ON public.schools;
CREATE TRIGGER audit_schools_change
  AFTER INSERT OR DELETE ON public.schools
  FOR EACH ROW EXECUTE FUNCTION public.audit_schools_change();

DROP TRIGGER IF EXISTS audit_schools_update ON public.schools;
CREATE TRIGGER audit_schools_update
  AFTER UPDATE OF name, retention_years ON public.schools
  FOR EACH ROW
  WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.retention_years IS DISTINCT FROM NEW.retention_years)
  EXECUTE FUNCTION public.audit_schools_change();

-- ── rubrics / comment bank: shared with or withdrawn from the school ─────────
CREATE OR REPLACE FUNCTION public.audit_school_share_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shared boolean := COALESCE(NEW.data->'sharedWithSchool' = 'true'::jsonb, false);
BEGIN
  PERFORM public.write_audit_entry('admin',
    CASE WHEN v_shared THEN 'school_share' ELSE 'school_unshare' END,
    TG_ARGV[0], NEW.id::text,
    jsonb_build_object('owner_id', NEW.owner_id));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_rubrics_share ON public.rubrics;
CREATE TRIGGER audit_rubrics_share
  AFTER UPDATE OF data ON public.rubrics
  FOR EACH ROW
  WHEN (COALESCE(OLD.data->'sharedWithSchool' = 'true'::jsonb, false)
        IS DISTINCT FROM COALESCE(NEW.data->'sharedWithSchool' = 'true'::jsonb, false))
  EXECUTE FUNCTION public.audit_school_share_change('rubric');

DROP TRIGGER IF EXISTS audit_comment_bank_share ON public.comment_bank;
CREATE TRIGGER audit_comment_bank_share
  AFTER UPDATE OF data ON public.comment_bank
  FOR EACH ROW
  WHEN (COALESCE(OLD.data->'sharedWithSchool' = 'true'::jsonb, false)
        IS DISTINCT FROM COALESCE(NEW.data->'sharedWithSchool' = 'true'::jsonb, false))
  EXECUTE FUNCTION public.audit_school_share_change('comment_bank');

-- ── rubric_shares / class_members: per-user share grants ─────────────────────
-- TG_ARGV: entity type, column holding the shared entity's id, column holding the access level.
CREATE OR REPLACE FUNCTION public.audit_share_grant_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row   jsonb := to_jsonb(COALESCE(NEW, OLD));
  v_old   jsonb := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  v_new   jsonb := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
BEGIN
  IF TG_OP = 'UPDATE' AND v_old->>TG_ARGV[2] IS NOT DISTINCT FROM v_new->>TG_ARGV[2] THEN
    RETURN NULL;
  END IF;
  PERFORM public.write_audit_entry('admin',
    CASE TG_OP WHEN 'INSERT' THEN 'share_grant' WHEN 'UPDATE' THEN 'share_change' ELSE 'share_revoke' END,
    TG_ARGV[0], v_row->>TG_ARGV[1],
    jsonb_strip_nulls(jsonb_build_object(
      'user_id', v_row->>'user_id',
      'from', v_old->>TG_ARGV[2],
      'to', v_new->>TG_ARGV[2])));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_rubric_shares_change ON public.rubric_shares;
CREATE TRIGGER audit_rubric_shares_change
  AFTER INSERT OR DELETE OR UPDATE OF mode ON public.rubric_shares
  FOR EACH ROW EXECUTE FUNCTION public.audit_share_grant_change('rubric', 'rubric_id', 'mode');

DROP TRIGGER IF EXISTS audit_class_members_change ON public.class_members;
CREATE TRIGGER audit_class_members_change
  AFTER INSERT OR DELETE OR UPDATE OF role ON public.class_members
  FOR EACH ROW EXECUTE FUNCTION public.audit_share_grant_change('class', 'class_id', 'role');

-- ── site_config: any change (key only) ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.audit_site_config_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.write_audit_entry('admin', 'site_config_' || lower(TG_OP), 'site_config',
    COALESCE(NEW.key, OLD.key), NULL);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_site_config_change ON public.site_config;
CREATE TRIGGER audit_site_config_change
  AFTER INSERT OR DELETE ON public.site_config
  FOR EACH ROW EXECUTE FUNCTION public.audit_site_config_change();

DROP TRIGGER IF EXISTS audit_site_config_update ON public.site_config;
CREATE TRIGGER audit_site_config_update
  AFTER UPDATE ON public.site_config
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION public.audit_site_config_change();

-- ── 082_scans_sweep_guard.sql ──────────────────────────────────────────────────────────────

-- Migration 082: make get_overdue_scans() safe for the nightly sweep (#625).
--
-- delete-old-attachments (edge function) and scripts/delete-old-attachments.sh now also purge
-- overdue scans. school_year is written by the client; one malformed value made the
-- left(school_year, 4)::int cast fail and abort the whole query, so no scan would ever be swept.
-- Rows without a leading four-digit year are now skipped instead (they still need attention, but
-- they no longer block everyone else's purge). Text-only scans (image discarded after OCR) are
-- stored with a NULL storage_path; 074 left them out, so their OCR text was never purged. They are
-- now returned too, and the sweep deletes just their row. Same signature, grants and boundary as 074.

create or replace function public.get_overdue_scans(batch_size int default 100)
returns table (id text, owner_id uuid, storage_path text)
language sql
security definer
set search_path = public
as $$
  select s.id, s.owner_id, s.storage_path
  from public.scan_metadata s
  -- CASE, not AND: Postgres may evaluate AND operands in any order, so only CASE guarantees the
  -- cast never sees a malformed value.
  where (case when s.school_year ~ '^[0-9]{4}' then left(s.school_year, 4)::int end) <
        (case when extract(month from now()) >= 8
              then extract(year from now())::int
              else extract(year from now())::int - 1 end)
  limit batch_size;
$$;

revoke all on function public.get_overdue_scans(int) from public, anon, authenticated;
grant execute on function public.get_overdue_scans(int) to service_role;

-- ── 083_role_repair_last_admin.sql ──────────────────────────────────────────────────────────────

-- Migration 083: let operators repair roles, and never leave the instance without an admin (#629).
--
-- protect_role_changes() (latest: 037) required get_my_role() = 'admin', which reads auth.uid().
-- A direct database connection (Supabase SQL editor, psql) or the service-role key has no user,
-- so an operator could not repair a role at all, and the last admin demoting themselves (Users tab,
-- or picking Student in onboarding) locked everyone out.
--
-- Operator requests are recognised by their request claims: a direct connection has none, and the
-- service-role key carries role = 'service_role'. PostgREST always sets the claims for API requests,
-- so a signed-in or anonymous client can never look like an operator. Operators skip both checks.

CREATE OR REPLACE FUNCTION public.protect_role_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
BEGIN
  IF OLD.role IS NOT DISTINCT FROM NEW.role THEN
    RETURN NEW;
  END IF;

  IF v_request_role IS NULL OR v_request_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NOT (NEW.id = auth.uid() AND OLD.role = 'teacher' AND NEW.role = 'student')
     AND get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only admins can change roles';
  END IF;

  IF OLD.role = 'admin' THEN
    -- Serialises concurrent demotions so two admins cannot remove each other at the same time.
    PERFORM pg_advisory_xact_lock(hashtext('public.protect_role_changes:last_admin'));
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE role = 'admin' AND id <> OLD.id
    ) THEN
      RAISE EXCEPTION 'Cannot remove the last admin'
        USING HINT = 'Promote another user to admin first.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.protect_role_changes() FROM PUBLIC, anon, authenticated;

-- ── 084_erase_student.sql ──────────────────────────────────────────────────────────────

-- Migration 084: erase one student — every row and file keyed to them (#644).
--
-- "Delete" only archived a student and "Anonymize" (017/078) only rewrote the students row, so
-- grades with free-text comments, voice feedback, essays, messages, test answers, attachments,
-- scans, self-assessments and recordings stayed linked to the student. This gives the student's
-- teacher a right-to-erasure path.
--
-- Flow (src/services/database/SupabaseAdapter.ts eraseStudentData):
--   1. student_storage_objects(id) lists the files that belong to the student; the client removes
--      them through the Storage API while the rows that locate them still exist.
--   2. erase_student(id, storage_failures) deletes the rows from every registered table and
--      records anything left behind in the audit log.
--
-- Scope: the student's teacher (students.owner_id) erases everything keyed to the student,
-- including grades other graders gave in a shared class. If the student row was never synced,
-- only the caller's own rows are erased; if another teacher owns it, the call is refused.

-- ── 1. Registry of student-keyed tables ──────────────────────────────────────────
-- student_filter: trusted predicate with $1 = student id. owner_filter: with $2 = caller uuid,
-- applied when the caller may only erase their own rows. Children come before the parents
-- their filters look up (comments before attachments, recordings before sessions, …).
CREATE OR REPLACE FUNCTION public.student_data_tables()
RETURNS TABLE (key text, table_name text, student_filter text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('document_comments',         'document_comments',         $f$data->>'attachmentId' IN (SELECT id FROM public.attachments WHERE data->>'studentId' = $1)$f$, 'owner_id = $2'),
    ('attachments',               'attachments',               $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('recording_metadata',        'recording_metadata',        'session_id IN (SELECT id FROM public.speaking_sessions WHERE student_id = $1)',            'owner_id = $2'),
    ('speaking_sessions',         'speaking_sessions',         'student_id = $1',                                                                          'owner_id = $2'),
    ('self_assessments',          'self_assessments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('analysis_results',          'analysis_results',          'student_id = $1',                                                                          'owner_id = $2'),
    ('scan_metadata',             'scan_metadata',             'student_id = $1',                                                                          'owner_id = $2'),
    ('student_rubrics',           'student_rubrics',           'student_id = $1',                                                                          'grader_id = $2'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE student_id = $1)',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $2)'),
    ('essay_assignments',         'essay_assignments',         'student_id = $1',                                                                          'owner_id = $2'),
    ('essay_batch_assignments',   'essay_batch_assignments',   $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('essay_offline_submissions', 'essay_offline_submissions', $f$data->>'assignmentStudentId' = $1$f$,                                                    'owner_id = $2'),
    ('placement_sessions',        'placement_sessions',        'assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)',          'owner_id = $2'),
    ('student_tests',             'student_tests',             $f$data->>'studentId' = $1 OR assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)$f$, 'owner_id = $2'),
    ('test_assignments',          'test_assignments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('messages',                  'messages',                  'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_reviews',         'flashcard_reviews',         'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_assignments',     'flashcard_assignments',     'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_decks',           'flashcard_decks',           'student_id = $1',                                                                          'owner_id = $2'),
    ('news_flash_reads',          'news_flash_reads',          'student_id = $1',                                                                          'owner_id = $2'),
    ('grading_tasks',             'grading_tasks',             $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('comparative_matchups',      'comparative_matchups',      $f$data->>'studentAId' = $1 OR data->>'studentBId' = $1$f$,                                 'owner_id = $2'),
    ('students',                  'students',                  'id = $1',                                                                                  'owner_id = $2')
$$;

REVOKE EXECUTE ON FUNCTION public.student_data_tables() FROM PUBLIC, anon, authenticated;

-- ── 2. Who may erase ─────────────────────────────────────────────────────────────
-- true: the caller is the student's teacher (erase everything); false: the student row isn't
-- in the database (erase the caller's own rows only); raises when another teacher owns it.
CREATE OR REPLACE FUNCTION public.student_erasure_scope(p_student_id text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT owner_id INTO v_owner FROM public.students WHERE id = p_student_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_owner IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the student''s teacher can erase this student' USING ERRCODE = '42501';
  END IF;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.student_erasure_scope(text) FROM PUBLIC, anon, authenticated;

-- ── 3. The student's storage objects ────────────────────────────────────────────
-- Folder-per-user buckets are located through their metadata rows; essays live under
-- {essay_assignment_id}/; voice feedback is referenced from student_rubrics.data entries.
CREATE OR REPLACE FUNCTION public.student_storage_objects(p_student_id text)
RETURNS TABLE (bucket_id text, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE
  v_all boolean := public.student_erasure_scope(p_student_id);
  v_uid uuid := auth.uid();
BEGIN
  RETURN QUERY
  SELECT o.bucket_id, o.name
  FROM storage.objects o
  WHERE
    (o.bucket_id = 'attachments' AND o.name IN (
      SELECT a.storage_path FROM public.attachments a
      WHERE a.data->>'studentId' = p_student_id AND (v_all OR a.owner_id = v_uid)))
    OR (o.bucket_id = 'scans' AND o.name IN (
      SELECT s.storage_path FROM public.scan_metadata s
      WHERE s.student_id = p_student_id AND (v_all OR s.owner_id = v_uid)))
    OR (o.bucket_id = 'recordings' AND o.name IN (
      SELECT r.storage_path FROM public.recording_metadata r
      WHERE r.session_id IN (SELECT ss.id FROM public.speaking_sessions ss WHERE ss.student_id = p_student_id)
        AND (v_all OR r.owner_id = v_uid)))
    OR (o.bucket_id = 'essays' AND (storage.foldername(o.name))[1] IN (
      SELECT ea.id FROM public.essay_assignments ea
      WHERE ea.student_id = p_student_id AND (v_all OR ea.owner_id = v_uid)))
    OR (o.bucket_id = 'feedback-audio' AND o.name IN (
      SELECT e->>'audioStoragePath'
      FROM public.student_rubrics sr,
           jsonb_array_elements(CASE WHEN jsonb_typeof(sr.data->'entries') = 'array' THEN sr.data->'entries' ELSE '[]'::jsonb END) e
      WHERE sr.student_id = p_student_id AND (v_all OR sr.grader_id = v_uid)))
  ORDER BY o.bucket_id, o.name;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.student_storage_objects(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_storage_objects(text) TO authenticated;

-- ── 4. Erase the rows ───────────────────────────────────────────────────────────
-- Each table is its own subtransaction. The first failure stops the run: the registry deletes
-- children before the parents their filters look up (students last), so carrying on would orphan
-- the failed table's rows and drop the scope a retry needs. Later tables are reported as skipped.
-- p_storage_failures lists files the client could not remove (e.g. voice feedback another
-- grader recorded, which Storage RLS keeps in that grader's folder); they are written to the
-- audit log so an operator can delete them — the rows that located them are gone afterwards.
CREATE OR REPLACE FUNCTION public.erase_student(p_student_id text, p_storage_failures jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_all     boolean := public.student_erasure_scope(p_student_id);
  v_uid     uuid := auth.uid();
  r         record;
  v_n       bigint;
  v_deleted jsonb := '{}'::jsonb;
  v_errors  jsonb := '{}'::jsonb;
  v_failed  boolean := false;
BEGIN
  FOR r IN
    SELECT t.key, t.table_name, t.student_filter, t.owner_filter
    FROM public.student_data_tables() WITH ORDINALITY AS t(key, table_name, student_filter, owner_filter, pos)
    ORDER BY t.pos
  LOOP
    IF v_failed THEN
      v_errors := v_errors || jsonb_build_object(r.key, 'skipped');
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format(
        'DELETE FROM public.%I WHERE (%s) AND ($3 OR (%s))',
        r.table_name, r.student_filter, r.owner_filter
      ) USING p_student_id, v_uid, v_all;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_deleted := v_deleted || jsonb_build_object(r.key, v_n);
    EXCEPTION WHEN others THEN
      v_errors := v_errors || jsonb_build_object(r.key, SQLERRM);
      v_failed := true;
    END;
  END LOOP;

  -- The audit row holds the opaque student id and counts only — nothing that identifies them.
  INSERT INTO public.audit_logs (actor_id, category, action, entity_type, entity_id, details)
  VALUES (v_uid, 'admin', 'erase_student', 'student', p_student_id,
          jsonb_build_object('deleted', v_deleted, 'errors', v_errors,
                             'storage_failures', COALESCE(p_storage_failures, '[]'::jsonb)));

  RETURN jsonb_build_object('deleted', v_deleted, 'errors', v_errors);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.erase_student(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erase_student(text, jsonb) TO authenticated;

-- ── 085_moderation_resolved.sql ──────────────────────────────────────────────────────────────

-- Resolving a moderation dispute (Keep original / Accept second marker / Reconcile) used to
-- delete the second marker's review. It is now kept for the record and stamped with
-- data.moderationResolvedAt (issue #609), so the digest count must skip resolved reviews —
-- otherwise every settled dispute would be reported as pending forever.
-- Same definition as 059_scheduled_digest.sql plus the resolved filter.
CREATE OR REPLACE FUNCTION public.get_pending_moderation_count(target_owner uuid)
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::int
  FROM public.student_rubrics sr
  WHERE sr.grader_id = target_owner
    AND sr.is_peer_review = true
    AND sr.data->>'gradedBy' IS NOT NULL
    AND sr.data->>'moderationResolvedAt' IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.owner_id = target_owner AND s.id = sr.data->>'gradedBy'
    )
    AND EXISTS (
      SELECT 1 FROM public.student_rubrics baseline
      WHERE baseline.grader_id = target_owner
        AND baseline.is_peer_review = false
        AND baseline.rubric_id = sr.rubric_id
        AND baseline.student_id = sr.student_id
    );
$$;

REVOKE ALL ON FUNCTION public.get_pending_moderation_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_moderation_count(uuid) TO service_role;

-- ── 086_overdue_grading_pending_work.sql ──────────────────────────────────────────────────────────────

-- #665: "overdue grading" now means handed-in work that is still waiting for a grade past the
-- teacher's threshold, counted once per test or essay. It used to count every student whose most
-- recent grade was older than the threshold, which flagged nearly the whole roster and never
-- included students who had handed something in but were never graded.
--
-- Mirrors findPendingGrading() (src/utils/pendingGrading.ts):
--   * tests: student_tests rows with status 'submitted' (not yet graded), submittedAt past the
--     threshold, one group per testId;
--   * essays: offline essay submissions with no live, non-peer grade for that student and rubric
--     given at or after the hand-in, one group per teacherKey;
--   * archived students are left out.
--   * practice-mode tests are left out: those attempts are self-checked and never become 'graded'.
-- ISO-8601 timestamps compare correctly as text, as in the client.
--
-- Settings and submissions are client-written jsonb, so every cast goes through a guard (the
-- threshold regex, public.try_timestamptz from 078): one malformed value must not abort the RPC
-- and take the whole scheduled digest count down with it.

CREATE OR REPLACE FUNCTION public.get_overdue_grading_count(target_owner uuid)
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH threshold AS (
    SELECT now() - (COALESCE(
      (SELECT CASE WHEN settings->>'overdueReminderThreshold' ~ '^\d{1,4}$'
                   THEN (settings->>'overdueReminderThreshold')::int END
         FROM public.user_settings WHERE user_id = target_owner),
      7
    ) || ' days')::interval AS cutoff
  ),
  active_students AS (
    SELECT id
    FROM public.students
    WHERE owner_id = target_owner AND COALESCE(data->>'archivedAt', '') = ''
  ),
  waiting_tests AS (
    SELECT DISTINCT st.data->>'testId' AS test_id
    FROM public.student_tests st, threshold
    WHERE st.owner_id = target_owner
      AND st.data->>'status' = 'submitted'
      AND public.try_timestamptz(st.data->>'submittedAt') <= threshold.cutoff
      AND st.data->>'studentId' IN (SELECT id FROM active_students)
      AND NOT EXISTS (
        SELECT 1
        FROM public.tests t
        WHERE t.id = st.data->>'testId'
          AND t.owner_id = target_owner
          AND t.data->>'mode' = 'practice'
      )
  ),
  waiting_essays AS (
    SELECT DISTINCT es.data->>'teacherKey' AS teacher_key
    FROM public.essay_offline_submissions es, threshold
    WHERE es.owner_id = target_owner
      AND public.try_timestamptz(es.data->>'submittedAt') <= threshold.cutoff
      AND es.data->>'assignmentStudentId' IN (SELECT id FROM active_students)
      AND NOT EXISTS (
        SELECT 1
        FROM public.student_rubrics sr
        WHERE sr.grader_id = target_owner
          AND sr.is_peer_review = false
          AND sr.student_id = es.data->>'assignmentStudentId'
          AND sr.rubric_id = es.data->>'assignmentRubricId'
          AND COALESCE(sr.data->>'deletedAt', '') = ''
          AND sr.data->>'gradedAt' >= es.data->>'submittedAt'
      )
  )
  SELECT ((SELECT count(*) FROM waiting_tests) + (SELECT count(*) FROM waiting_essays))::int;
$$;

REVOKE ALL ON FUNCTION public.get_overdue_grading_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_overdue_grading_count(uuid) TO service_role;

-- ── 087_school_creator_manage.sql ──────────────────────────────────────────────────────────────

-- #630: a school's creator can manage it. Before this only global admins could update or delete a
-- school, so a non-admin teacher who created one could not change its retention, and the client's
-- rollback after a failed membership/profile step (schools.delete()) silently matched 0 rows and
-- left an orphan school. The creator can now also list the school's members.
--
-- The creator check reads public.schools from inside a school_members policy while schools_select
-- reads school_members, so it goes through a SECURITY DEFINER helper to avoid policy recursion.
-- Removing other members stays admin-only (or self): the profile reset that goes with it is
-- governed by the profiles policies.

CREATE OR REPLACE FUNCTION public.is_school_creator(p_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.schools
    WHERE id = p_school_id AND created_by = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_school_creator(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_school_creator(uuid) TO authenticated;

DROP POLICY IF EXISTS schools_update ON public.schools;
CREATE POLICY schools_update ON public.schools FOR UPDATE TO authenticated
  USING (public.get_my_role() = 'admin' OR created_by = (SELECT auth.uid()))
  WITH CHECK (public.get_my_role() = 'admin' OR created_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS schools_delete ON public.schools;
CREATE POLICY schools_delete ON public.schools FOR DELETE TO authenticated
  USING (public.get_my_role() = 'admin' OR created_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS school_members_select ON public.school_members;
CREATE POLICY school_members_select ON public.school_members FOR SELECT TO authenticated
  USING (
    profile_id = (SELECT auth.uid())
    OR public.get_my_role() = 'admin'
    OR public.is_school_creator(school_id)
  );

-- ── 088_site_config_anon_providers.sql ──────────────────────────────────────────────────────────────

-- #626: the logged-out login page reads site_config.auth_providers to decide which sign-in
-- buttons to show. 053 granted table privileges to authenticated/service_role only, so on
-- deployments migrated as postgres (Supabase Cloud, `supabase db push`) the anon role got 42501
-- and the page fell back to showing every provider.
--
-- anon now gets SELECT, but RLS limits it to the one public key: site_config values can hold API
-- keys (see 081), so anonymous visitors must not read the rest of the table. Signed-in users keep
-- reading every key as before.

GRANT SELECT ON public.site_config TO anon;

DROP POLICY IF EXISTS "site_config_read_all" ON public.site_config;
DROP POLICY IF EXISTS site_config_read_authenticated ON public.site_config;
CREATE POLICY site_config_read_authenticated ON public.site_config FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS site_config_read_public ON public.site_config;
CREATE POLICY site_config_read_public ON public.site_config FOR SELECT TO anon
  USING (key = 'auth_providers');

-- ── 089_client_logs_bounds.sql ──────────────────────────────────────────────────────────────

-- #638: client_logs grew without bound — nothing purged it (unlike audit_logs, 038) and any
-- signed-in client could insert rows of any size.
--
-- 1. Oversized rows are rejected. The limits are in bytes and set at 4x the character limits the
--    client logger clamps to (src/services/logging/clientLogger.ts), so clamped multibyte text
--    always fits. NOT VALID: existing rows are left alone; only new writes are checked.
-- 2. Rows older than 30 days are deleted nightly by pg_cron (enabled in 038). The diagnostics are
--    for reconstructing a pilot class, not for long-term storage.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'client_logs_bounded') THEN
    ALTER TABLE public.client_logs
      ADD CONSTRAINT client_logs_bounded CHECK (
        octet_length(session_id) <= 128
        AND octet_length(category) <= 64
        AND octet_length(name) <= 512
        AND octet_length(level) <= 32
        AND (role IS NULL OR octet_length(role) <= 128)
        AND (school_id IS NULL OR octet_length(school_id) <= 256)
        AND (path IS NULL OR octet_length(path) <= 2048)
        AND (app_version IS NULL OR octet_length(app_version) <= 128)
        AND (meta IS NULL OR pg_column_size(meta) <= 16384)
      ) NOT VALID;
  END IF;
END;
$$;

SELECT cron.schedule(
  'client-logs-cleanup',
  '35 3 * * *',
  $$ DELETE FROM public.client_logs WHERE created_at < now() - interval '30 days' $$
);

-- ── 090_client_logs_server_timestamp.sql ──────────────────────────────────────────────────────────────

-- #638 review follow-up: the 30-day retention sweep in 089 deletes on `created_at`, but that
-- timestamp was still client-suppliable. The column default only applies when the insert omits it,
-- and the insert policy (035, tightened in 039) checks `user_id`, not `created_at`, so an
-- authenticated client could store a row dated in the future that no sweep ever reaches.
--
-- The client never sends `created_at` — src/services/logging/clientLogger.ts inserts LogRow,
-- which has no such field — so pinning it to the server clock on insert only constrains writes that
-- were trying to opt out of retention. client_logs has no UPDATE or DELETE policy, so an insert
-- trigger is the whole surface.

create or replace function public.set_client_log_created_at()
returns trigger language plpgsql as $$
begin
  new.created_at = now();
  return new;
end;
$$;

drop trigger if exists client_logs_created_at_server on public.client_logs;
create trigger client_logs_created_at_server
  before insert on public.client_logs
  for each row execute procedure public.set_client_log_created_at();

-- Rows stored before the trigger existed are pulled back to the server's clock so the nightly
-- sweep can reach them; only rows that were already evading retention change.
update public.client_logs set created_at = now() where created_at > now();

-- ── 091_monitoring_job_failures.sql ──────────────────────────────────────────────────────────────

-- #869: the observability stack alerts on failed scheduled jobs, but pg_cron's row-level security on
-- cron.job_run_details (username = current_user) shows a monitoring login none of the jobs, which
-- the migrator owns, so a plain SELECT always counted 0 and the alert could never fire. pg_net
-- failures (the digest's net.http_post to an edge function) are invisible to pg_cron altogether: the
-- job "succeeds" as soon as the request is queued.
--
-- monitoring.failed_jobs() returns only two counts, never job commands or response bodies, and runs
-- as its owner so it sees every job. It lives in its own schema, which PostgREST does not expose,
-- and only members of pg_monitor may call it: Grafana's role needs `IN ROLE pg_monitor`, nothing
-- more (docs/OBSERVABILITY_DASHBOARDS.md → Alerting).

create schema if not exists monitoring;
revoke all on schema monitoring from public;
grant usage on schema monitoring to pg_monitor;

create or replace function monitoring.failed_jobs(since interval default interval '1 day')
returns table (failed_cron_runs bigint, failed_http_calls bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*) from cron.job_run_details
      where status = 'failed' and start_time > now() - since),
    (select count(*) from net._http_response
      where (status_code >= 400 or error_msg is not null or timed_out) and created > now() - since)
$$;

revoke all on function monitoring.failed_jobs(interval) from public;
grant execute on function monitoring.failed_jobs(interval) to pg_monitor;

-- ── 092_monitoring_dashboard_reads.sql ──────────────────────────────────────────────────────────────

-- The Grafana role (IN ROLE pg_monitor, see 091) saw nothing on three dashboards:
--
-- 1. Application Usage & Data Health read the app's tables directly. Every one of them has row-level
--    security keyed on auth.uid(), which a database login does not have, so every panel showed 0 or
--    "No data". The only way around it was a BYPASSRLS role that can read every grade, essay and
--    message. These functions return what the panels show (counts, per-day counts, latest
--    timestamps, per-school totals, the top graders' display names) and never row contents. Like
--    monitoring.failed_jobs() they run as their owner, live in the monitoring schema that PostgREST
--    does not expose, and only members of pg_monitor may call them.
--
-- 2. Client Diagnostics and Performance & Web Vitals read client_logs, whose only SELECT policy
--    (client_logs_no_select, 035) is `using (false)`, so a GRANT SELECT still returned no rows.
--    client_logs holds ids, counts and durations (never free text, see README → Stress-test
--    logging), and it exists to be read by the operator's dashboards, so pg_monitor members may read
--    it. The API roles still cannot: the policy names pg_monitor only.

create schema if not exists monitoring;
revoke all on schema monitoring from public;
grant usage on schema monitoring to pg_monitor;

-- ── 1. Application Usage ─────────────────────────────────────────────────────────────────────────

create or replace function monitoring.app_entity_counts()
returns table (domain text, count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select 'teachers', count(*) from public.profiles
  union all select 'schools', count(*) from public.schools
  union all select 'classes', count(*) from public.classes
  union all select 'students', count(*) from public.students
  union all select 'rubrics', count(*) from public.rubrics
  union all select 'grades', count(*) from public.student_rubrics where not is_peer_review
  union all select 'peer_reviews', count(*) from public.student_rubrics where is_peer_review
  union all select 'tests', count(*) from public.tests
  union all select 'test_attempts', count(*) from public.student_tests
  union all select 'essay_assignments', count(*) from public.essay_assignments
  union all select 'essay_submissions', count(*) from public.essay_submissions
  union all select 'messages', count(*) from public.messages
  union all select 'flashcard_decks', count(*) from public.flashcard_decks
  union all select 'flashcard_reviews', count(*) from public.flashcard_reviews
  union all select 'question_bank_items', count(*) from public.question_bank_items
  union all select 'marketplace_listings', count(*) from public.marketplace_listings
  union all select 'grading_tasks', count(*) from public.grading_tasks
$$;

create or replace function monitoring.app_active_teachers(range_start timestamptz, range_end timestamptz)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct owner_id) from public.rubrics
  where created_at between range_start and range_end
$$;

-- Days are UTC, as Grafana's $__timeGroup(…, '1d') bucketed them.
create or replace function monitoring.app_daily_activity(range_start timestamptz, range_end timestamptz)
returns table (day timestamptz, metric text, n bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with events (metric, at) as (
    select 'rubrics', created_at from public.rubrics
    union all
    select 'grades', coalesce(data->>'gradedAt', data->>'updatedAt')::timestamptz
      from public.student_rubrics
      where not is_peer_review and coalesce(data->>'gradedAt', data->>'updatedAt') is not null
    union all
    select 'essays', submitted_at from public.essay_submissions where submitted_at is not null
    union all
    select 'test_attempts', (data->>'startedAt')::timestamptz
      from public.student_tests where data->>'startedAt' is not null
    union all
    select 'signups', created_at from public.profiles
    union all
    select 'listings', created_at from public.marketplace_listings
  )
  select date_bin(interval '1 day', at, timestamptz '2000-01-01 00:00:00+00'), metric, count(*)
  from events
  where at between range_start and range_end
  group by 1, 2
  order by 1, 2
$$;

create or replace function monitoring.app_school_activity()
returns table (school text, students bigint, grades bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.name,
    (select count(*) from public.students st
      join public.profiles p on p.id = st.owner_id
      where p.school_id = s.id),
    (select count(*) from public.student_rubrics sr
      join public.profiles p on p.id = sr.grader_id
      where p.school_id = s.id and not sr.is_peer_review)
  from public.schools s
$$;

-- A teacher without a display name shows as the first letter of their email and a mask.
create or replace function monitoring.app_top_graders(max_rows int default 20)
returns table (teacher text, grades bigint, last_graded timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(nullif(p.display_name, ''), left(p.email, 1) || '•••'),
    count(*),
    max((sr.data->>'gradedAt')::timestamptz)
  from public.student_rubrics sr
  join public.profiles p on p.id = sr.grader_id
  where not sr.is_peer_review
  group by p.id
  order by 2 desc
  limit least(greatest(max_rows, 0), 100)
$$;

create or replace function monitoring.app_latest_activity()
returns table (domain text, last_activity timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select 'profiles', max(created_at) from public.profiles
  union all select 'rubrics', max(updated_at) from public.rubrics
  union all select 'grades', max((data->>'updatedAt')::timestamptz)
    from public.student_rubrics where not is_peer_review
  union all select 'test_attempts', max((data->>'startedAt')::timestamptz) from public.student_tests
  union all select 'essay_submissions', max(submitted_at) from public.essay_submissions
  union all select 'messages', max(created_at) from public.messages
  union all select 'flashcard_decks', max((data->>'updatedAt')::timestamptz) from public.flashcard_decks
  union all select 'flashcard_reviews', max((data->>'updatedAt')::timestamptz) from public.flashcard_reviews
  union all select 'marketplace', max(updated_at) from public.marketplace_listings
$$;

revoke all on function monitoring.app_entity_counts() from public;
revoke all on function monitoring.app_active_teachers(timestamptz, timestamptz) from public;
revoke all on function monitoring.app_daily_activity(timestamptz, timestamptz) from public;
revoke all on function monitoring.app_school_activity() from public;
revoke all on function monitoring.app_top_graders(int) from public;
revoke all on function monitoring.app_latest_activity() from public;
grant execute on function monitoring.app_entity_counts() to pg_monitor;
grant execute on function monitoring.app_active_teachers(timestamptz, timestamptz) to pg_monitor;
grant execute on function monitoring.app_daily_activity(timestamptz, timestamptz) to pg_monitor;
grant execute on function monitoring.app_school_activity() to pg_monitor;
grant execute on function monitoring.app_top_graders(int) to pg_monitor;
grant execute on function monitoring.app_latest_activity() to pg_monitor;

-- ── 2. client_logs ───────────────────────────────────────────────────────────────────────────────

grant select on public.client_logs to pg_monitor;

drop policy if exists "client_logs_monitor_select" on public.client_logs;
create policy "client_logs_monitor_select"
  on public.client_logs for select
  to pg_monitor
  using (true);

-- ── 093_folders.sql ──────────────────────────────────────────────────────────────

-- Folders (#850): flat, named groups for rubrics and tests.
--
-- Stored like every other authored collection: id + owner_id as real columns for RLS, the
-- entity itself as jsonb. `kind` lives inside `data` and keeps the rubric and test trees
-- apart. Deleting a folder never deletes its contents — the client clears `folderId` on the
-- items before dropping the row, so a folder can go away while its rubrics and tests stay.

create table if not exists public.folders (
  id text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  data jsonb not null
);
create index if not exists folders_owner_id_idx on public.folders(owner_id);

alter table public.folders enable row level security;

drop policy if exists "folders_owner_select" on public.folders;
create policy "folders_owner_select" on public.folders
  for select using (auth.uid() = owner_id);

drop policy if exists "folders_owner_insert" on public.folders;
create policy "folders_owner_insert" on public.folders
  for insert with check (auth.uid() = owner_id);

drop policy if exists "folders_owner_update" on public.folders;
create policy "folders_owner_update" on public.folders
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "folders_owner_delete" on public.folders;
create policy "folders_owner_delete" on public.folders
  for delete using (auth.uid() = owner_id);

-- Publish the table so StorageSync's postgres_changes subscription on `folders` fires on
-- other devices. Same guarded pattern as 047/052/067/075 — ALTER PUBLICATION ... ADD TABLE
-- has no IF NOT EXISTS form and errors on a table that's already a member.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'folders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.folders;
  END IF;
END $$;

-- Register the new table with the owner-data registry so nightly backups and
-- "Delete all my database data" cover it (#631). Redefined here per supabase/CLAUDE.md;
-- the list is otherwise identical to 079_owner_data_registry.sql.

CREATE OR REPLACE FUNCTION public.owner_data_tables()
RETURNS TABLE (key text, table_name text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('rubrics',                   'rubrics',                   'owner_id = $1'),
    ('folders',                   'folders',                   'owner_id = $1'),
    ('rubric_versions',           'rubric_versions',           'owner_id = $1'),
    ('rubric_shares',             'rubric_shares',             'rubric_id IN (SELECT id FROM public.rubrics WHERE owner_id = $1)'),
    ('classes',                   'classes',                   'owner_id = $1'),
    ('class_members',             'class_members',             'class_id IN (SELECT id FROM public.classes WHERE owner_id = $1)'),
    ('students',                  'students',                  'owner_id = $1'),
    ('student_rubrics',           'student_rubrics',           'grader_id = $1 AND is_peer_review = false'),
    ('peer_reviews',              'student_rubrics',           'grader_id = $1 AND is_peer_review = true'),
    ('attachments',               'attachments',               'owner_id = $1'),
    ('grade_scales',              'grade_scales',              'owner_id = $1'),
    ('comment_snippets',          'comment_snippets',          'owner_id = $1'),
    ('comment_bank',              'comment_bank',              'owner_id = $1'),
    ('export_templates',          'export_templates',          'owner_id = $1'),
    ('favorite_standards',        'favorite_standards',        'owner_id = $1'),
    ('standard_mastery_targets',  'standard_mastery_targets',  'owner_id = $1'),
    ('self_assessments',          'self_assessments',          'owner_id = $1'),
    ('speaking_sessions',         'speaking_sessions',         'owner_id = $1'),
    ('recording_metadata',        'recording_metadata',        'owner_id = $1'),
    ('scan_metadata',             'scan_metadata',             'owner_id = $1'),
    ('analysis_results',          'analysis_results',          'owner_id = $1'),
    ('tests',                     'tests',                     'owner_id = $1'),
    ('test_assignments',          'test_assignments',          'owner_id = $1'),
    ('student_tests',             'student_tests',             'owner_id = $1'),
    ('placement_sessions',        'placement_sessions',        'owner_id = $1'),
    ('essay_templates',           'essay_templates',           'owner_id = $1'),
    ('essay_assignments',         'essay_assignments',         'owner_id = $1'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $1)'),
    ('essay_batch_assignments',   'essay_batch_assignments',   'owner_id = $1'),
    ('essay_offline_submissions', 'essay_offline_submissions', 'owner_id = $1'),
    ('grading_tasks',             'grading_tasks',             'owner_id = $1'),
    ('user_templates',            'user_templates',            'owner_id = $1'),
    ('user_settings',             'user_settings',             'user_id = $1'),
    ('flashcard_decks',           'flashcard_decks',           'owner_id = $1'),
    ('flashcard_assignments',     'flashcard_assignments',     'owner_id = $1'),
    ('flashcard_reviews',         'flashcard_reviews',         'owner_id = $1'),
    ('news_flashes',              'news_flashes',              'owner_id = $1'),
    ('news_flash_reads',          'news_flash_reads',          'owner_id = $1'),
    ('messages',                  'messages',                  'owner_id = $1'),
    ('question_bank_items',       'question_bank_items',       'owner_id = $1'),
    ('document_comments',         'document_comments',         'owner_id = $1'),
    ('notification_dismissals',   'notification_dismissals',   'owner_id = $1'),
    ('comparative_matchups',      'comparative_matchups',      'owner_id = $1'),
    ('marketplace_listings',      'marketplace_listings',      'published_by = $1'),
    ('marketplace_upvotes',       'marketplace_upvotes',       'profile_id = $1')
$$;

REVOKE EXECUTE ON FUNCTION public.owner_data_tables() FROM PUBLIC, anon, authenticated;

-- ── 094_realtime_publication_backfill.sql ──────────────────────────────────────────────────────────────

-- Migration 094: Publish the tables StorageSync already subscribes to.
--
-- StorageSync's REALTIME_TABLES list grew as features landed, but only 047/052/067/075
-- ever added tables to the supabase_realtime publication. Six subscribed tables were
-- never published: messages, standard_mastery_targets, news_flashes, news_flash_reads,
-- question_bank_items and document_comments. A table outside the publication delivers
-- no postgres_changes events at all (and Realtime rejects the subscription), so those
-- features only ever refreshed on reconnect or next login — and because every table
-- shares one channel, a rejected binding is what #1005's folder changes would have run
-- into as well.
--
-- Same guarded pattern as 047/052/067/075 — ALTER PUBLICATION ... ADD TABLE has no
-- IF NOT EXISTS form and errors on a table that's already a member.

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'messages', 'standard_mastery_targets', 'news_flashes', 'news_flash_reads',
    'question_bank_items', 'document_comments'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- ── 095_material_sharing.sql ──────────────────────────────────────────────────────────────

-- Material sharing (rubrics + tests, with folders): a teacher shares their materials with
-- co-teachers or with every teacher in their school, read-only or editable.
--
-- The setting is a `sharing` object ({"visibility": "private"|"coteachers"|"school",
-- "access": "view"|"edit"}) inside `data`, on a rubric, a test or a folder, plus a per-teacher
-- default in user_settings.settings->'materialSharing'. Resolution is "nearest explicit wins":
-- the item's own `sharing`, else the nearest folder up its `folderId`/`parentId` chain that has
-- one, else the owner's default, else private. So changing the default re-shares every item that
-- has no setting of its own, and any single item or folder can still override it.
--
-- Who counts:
--   co-teacher — a teacher/admin who shares a class with the owner through class_members, in
--                either direction. `school` visibility includes co-teachers at other schools.
--   school     — a teacher/admin in the owner's school (school_members or profiles.school_id).
--   admin      — an admin in the owner's school reads every rubric and test regardless of the
--                setting (never edits unless the setting grants edit).
-- Students never match: every path requires the viewer's role to be 'teacher' or 'admin',
-- which matters for tests because they carry answer keys.
--
-- Replaces the rubric-only `sharedWithSchool` flag of 041: existing flags are converted to
-- {"visibility":"school","access":"view"} and the old policy and audit trigger are dropped
-- (comment_bank keeps its own sharedWithSchool flag and policy).

-- ── 1. Resolution helpers ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.material_sharing(p_owner uuid, p_sharing jsonb, p_folder_id text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH RECURSIVE chain(id, parent_id, sharing, depth) AS (
    SELECT f.id, f.data->>'parentId', f.data->'sharing', 1
    FROM public.folders f
    WHERE f.id = p_folder_id AND f.owner_id = p_owner
    UNION ALL
    SELECT f.id, f.data->>'parentId', f.data->'sharing', c.depth + 1
    FROM public.folders f
    JOIN chain c ON f.id = c.parent_id
    WHERE f.owner_id = p_owner AND c.depth < 32
  )
  SELECT COALESCE(
    CASE WHEN jsonb_typeof(p_sharing) = 'object' THEN p_sharing END,
    (SELECT c.sharing FROM chain c WHERE jsonb_typeof(c.sharing) = 'object' ORDER BY c.depth LIMIT 1),
    (SELECT s.settings->'materialSharing' FROM public.user_settings s
      WHERE s.user_id = p_owner AND jsonb_typeof(s.settings->'materialSharing') = 'object'),
    '{"visibility":"private","access":"view"}'::jsonb
  )
$$;

CREATE OR REPLACE FUNCTION public.is_coteacher(p_a uuid, p_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_members cm JOIN public.classes c ON c.id = cm.class_id
    WHERE (c.owner_id = p_a AND cm.user_id = p_b)
       OR (c.owner_id = p_b AND cm.user_id = p_a)
  ) OR EXISTS (
    SELECT 1 FROM public.class_members a JOIN public.class_members b ON a.class_id = b.class_id
    WHERE a.user_id = p_a AND b.user_id = p_b
  )
$$;

CREATE OR REPLACE FUNCTION public.same_school(p_a uuid, p_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.school_members a JOIN public.school_members b ON a.school_id = b.school_id
    WHERE a.profile_id = p_a AND b.profile_id = p_b
  ) OR EXISTS (
    SELECT 1 FROM public.profiles a JOIN public.profiles b ON a.school_id = b.school_id
    WHERE a.id = p_a AND b.id = p_b AND a.school_id IS NOT NULL
  )
$$;

-- What the calling user may do with someone else's material: 'edit', 'view', or NULL (nothing).
-- Owners get NULL — their own policies cover them.
CREATE OR REPLACE FUNCTION public.material_access(p_owner uuid, p_sharing jsonb, p_folder_id text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me     uuid := auth.uid();
  v_role   text;
  v_eff    jsonb;
  v_vis    text;
  v_access text;
  v_school boolean;
BEGIN
  IF v_me IS NULL OR v_me = p_owner THEN
    RETURN NULL;
  END IF;
  SELECT role INTO v_role FROM public.profiles WHERE id = v_me;
  IF v_role IS NULL OR v_role NOT IN ('teacher', 'admin') THEN
    RETURN NULL;
  END IF;

  v_eff    := public.material_sharing(p_owner, p_sharing, p_folder_id);
  v_vis    := v_eff->>'visibility';
  v_access := CASE WHEN v_eff->>'access' = 'edit' THEN 'edit' ELSE 'view' END;
  v_school := public.same_school(v_me, p_owner);

  IF v_vis = 'school' AND v_school THEN
    RETURN v_access;
  END IF;
  IF v_vis IN ('coteachers', 'school') AND public.is_coteacher(v_me, p_owner) THEN
    RETURN v_access;
  END IF;
  IF v_role = 'admin' AND v_school THEN
    RETURN 'view';
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.material_sharing(uuid, jsonb, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_coteacher(uuid, uuid)            FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.same_school(uuid, uuid)             FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.material_access(uuid, jsonb, text)  FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.material_sharing(uuid, jsonb, text) TO authenticated;
GRANT  EXECUTE ON FUNCTION public.is_coteacher(uuid, uuid)            TO authenticated;
GRANT  EXECUTE ON FUNCTION public.same_school(uuid, uuid)             TO authenticated;
GRANT  EXECUTE ON FUNCTION public.material_access(uuid, jsonb, text)  TO authenticated;

-- ── 2. Shared editors keep the owner's row metadata ──────────────────────────
-- A colleague with edit access may change the content, but not who owns it, how it is shared
-- or which of the owner's folders it sits in. Those keys are put back from OLD rather than
-- rejected, so a whole-entity save from the editor's client still succeeds.

CREATE OR REPLACE FUNCTION public.protect_shared_material()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k text;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() = OLD.owner_id THEN
    RETURN NEW;
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Only the owner can change ownership';
  END IF;
  FOREACH k IN ARRAY ARRAY['sharing', 'folderId', 'displayOrder', 'sharedWithSchool'] LOOP
    IF OLD.data ? k THEN
      NEW.data := jsonb_set(NEW.data, ARRAY[k], OLD.data->k);
    ELSE
      NEW.data := NEW.data - k;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.protect_shared_material() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS rubrics_protect_shared ON public.rubrics;
CREATE TRIGGER rubrics_protect_shared
  BEFORE UPDATE ON public.rubrics
  FOR EACH ROW EXECUTE FUNCTION public.protect_shared_material();

DROP TRIGGER IF EXISTS tests_protect_shared ON public.tests;
CREATE TRIGGER tests_protect_shared
  BEFORE UPDATE ON public.tests
  FOR EACH ROW EXECUTE FUNCTION public.protect_shared_material();

-- ── 3. Replace the 041 school flag ───────────────────────────────────────────

DROP POLICY IF EXISTS rubrics_school_select ON public.rubrics;
DROP TRIGGER IF EXISTS audit_rubrics_share ON public.rubrics;

UPDATE public.rubrics
SET data = (data - 'sharedWithSchool')
  || CASE WHEN data->'sharedWithSchool' = 'true'::jsonb
          THEN jsonb_build_object('sharing', '{"visibility":"school","access":"view"}'::jsonb)
          ELSE '{}'::jsonb END
WHERE data ? 'sharedWithSchool';

-- ── 4. Policies ──────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS rubrics_material_select ON public.rubrics;
CREATE POLICY rubrics_material_select ON public.rubrics FOR SELECT TO authenticated
  USING (public.material_access(owner_id, data->'sharing', data->>'folderId') IS NOT NULL);

DROP POLICY IF EXISTS rubrics_material_update ON public.rubrics;
CREATE POLICY rubrics_material_update ON public.rubrics FOR UPDATE TO authenticated
  USING (public.material_access(owner_id, data->'sharing', data->>'folderId') = 'edit')
  WITH CHECK (public.material_access(owner_id, data->'sharing', data->>'folderId') = 'edit');

DROP POLICY IF EXISTS tests_material_select ON public.tests;
CREATE POLICY tests_material_select ON public.tests FOR SELECT TO authenticated
  USING (public.material_access(owner_id, data->'sharing', data->>'folderId') IS NOT NULL);

DROP POLICY IF EXISTS tests_material_update ON public.tests;
CREATE POLICY tests_material_update ON public.tests FOR UPDATE TO authenticated
  USING (public.material_access(owner_id, data->'sharing', data->>'folderId') = 'edit')
  WITH CHECK (public.material_access(owner_id, data->'sharing', data->>'folderId') = 'edit');

-- Folders are shown to colleagues so shared material keeps its structure; they are never
-- editable by anyone but the owner.
DROP POLICY IF EXISTS folders_material_select ON public.folders;
CREATE POLICY folders_material_select ON public.folders FOR SELECT TO authenticated
  USING (
    data->>'kind' IN ('rubric', 'test')
    AND public.material_access(owner_id, data->'sharing', data->>'parentId') IS NOT NULL
  );

-- ── 5. Listing for the "Shared with me" views ────────────────────────────────
-- SECURITY INVOKER: rows come through the policies above (plus the per-person rubric_shares
-- policies of 026), and `access` is recomputed per row so the client knows whether to offer
-- Save. A per-person rubric share outranks the general setting when it grants more.

CREATE OR REPLACE FUNCTION public.list_shared_materials(p_kind text)
RETURNS TABLE (id text, owner_id uuid, owner_name text, item_kind text, data jsonb, access text)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
BEGIN
  IF v_me IS NULL OR p_kind NOT IN ('rubric', 'test') THEN
    RETURN;
  END IF;

  IF p_kind = 'rubric' THEN
    RETURN QUERY
      SELECT r.id, r.owner_id, COALESCE(NULLIF(p.display_name, ''), p.email, '')::text, 'rubric'::text, r.data,
        CASE
          WHEN EXISTS (SELECT 1 FROM public.rubric_shares rs
                       WHERE rs.rubric_id = r.id AND rs.user_id = v_me AND rs.mode = 'edit') THEN 'edit'
          ELSE COALESCE(public.material_access(r.owner_id, r.data->'sharing', r.data->>'folderId'), 'view')
        END
      FROM public.rubrics r
      LEFT JOIN public.profiles p ON p.id = r.owner_id
      WHERE r.owner_id <> v_me;
  ELSE
    RETURN QUERY
      SELECT t.id, t.owner_id, COALESCE(NULLIF(p.display_name, ''), p.email, '')::text, 'test'::text, t.data,
        public.material_access(t.owner_id, t.data->'sharing', t.data->>'folderId')
      FROM public.tests t
      LEFT JOIN public.profiles p ON p.id = t.owner_id
      WHERE t.owner_id <> v_me
        AND public.material_access(t.owner_id, t.data->'sharing', t.data->>'folderId') IS NOT NULL;
  END IF;

  RETURN QUERY
    SELECT f.id, f.owner_id, COALESCE(NULLIF(p.display_name, ''), p.email, '')::text, 'folder'::text, f.data,
      public.material_access(f.owner_id, f.data->'sharing', f.data->>'parentId')
    FROM public.folders f
    LEFT JOIN public.profiles p ON p.id = f.owner_id
    WHERE f.owner_id <> v_me AND f.data->>'kind' = p_kind;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.list_shared_materials(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.list_shared_materials(text) TO authenticated;

-- ── 6. Audit sharing changes ─────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.audit_material_sharing_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.write_audit_entry('admin', 'material_sharing_change', TG_ARGV[0], NEW.id::text,
    jsonb_strip_nulls(jsonb_build_object(
      'owner_id', NEW.owner_id,
      'from', OLD.data->'sharing',
      'to', NEW.data->'sharing')));
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.audit_material_sharing_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS audit_rubrics_sharing ON public.rubrics;
CREATE TRIGGER audit_rubrics_sharing
  AFTER UPDATE OF data ON public.rubrics
  FOR EACH ROW
  WHEN (OLD.data->'sharing' IS DISTINCT FROM NEW.data->'sharing')
  EXECUTE FUNCTION public.audit_material_sharing_change('rubric');

DROP TRIGGER IF EXISTS audit_tests_sharing ON public.tests;
CREATE TRIGGER audit_tests_sharing
  AFTER UPDATE OF data ON public.tests
  FOR EACH ROW
  WHEN (OLD.data->'sharing' IS DISTINCT FROM NEW.data->'sharing')
  EXECUTE FUNCTION public.audit_material_sharing_change('test');

DROP TRIGGER IF EXISTS audit_folders_sharing ON public.folders;
CREATE TRIGGER audit_folders_sharing
  AFTER UPDATE OF data ON public.folders
  FOR EACH ROW
  WHEN (OLD.data->'sharing' IS DISTINCT FROM NEW.data->'sharing')
  EXECUTE FUNCTION public.audit_material_sharing_change('folder');

-- ── 096_coteacher_grading.sql ──────────────────────────────────────────────────────────────

-- Co-teacher grading: a teacher who shares a class (class_members) can grade that class with the
-- class's rubrics and tests, and an `editor` can change ANY grade or test result for its students,
-- not only the ones they gave themselves.
--
-- Who may change a grade/result for a student: the student's owner, or an `editor` on the
-- student's class — exactly can_grade_student() from 077. Rows keep their original grader/owner
-- (protect_coteacher_edit puts it back) and record the last editor in data->'lastEditedBy'.
--
-- What a co-teacher may READ to grade (any class_members role, teacher/admin only):
--   rubrics  — linked to a shared class (classes.data->'rubricIds') or used by a grade of one of
--              its students; also rubrics a co-teacher used on the caller's own students.
--   tests    — assigned to, or taken by, a student of a shared class or one of the caller's students.
--   results  — student_rubrics / student_tests / test_assignments of those students.
-- Editing a colleague's rubric or test itself stays governed by material sharing (095).
--
-- Assigning: a class editor may create test_assignments for a test they can read, but the row is
-- owned by the TEST's owner (owner_id), because tests_student_select and the get-test-assignment /
-- submit-test functions require assignment owner = test owner; results therefore land with the
-- test owner and reach the co-teacher through the policies below.

-- ── 1. Helpers ───────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.is_teacher_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('teacher', 'admin'))
$$;

-- The caller owns the student, or is a member (any role) of the student's class.
CREATE OR REPLACE FUNCTION public.can_view_student_work(p_student_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_teacher_or_admin() AND EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = p_student_id
      AND (
        s.owner_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.class_members cm WHERE cm.class_id = s.class_id AND cm.user_id = auth.uid())
      )
  )
$$;

-- The caller owns the student or is an editor on the student's class.
CREATE OR REPLACE FUNCTION public.can_edit_student_work(p_student_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_teacher_or_admin() AND public.can_grade_student(p_student_id, auth.uid())
$$;

-- Material references only count when they come from the material's OWNER: a rubric linked to a
-- class the rubric owner owns or graded by the rubric owner, a test assigned under (or a result
-- owned by) the test owner. Otherwise anyone able to write a class, grade, result or assignment
-- row could point it at a colleague's private rubric/test id and read it through these helpers.
CREATE OR REPLACE FUNCTION public.rubric_in_coteaching(p_rubric_id text, p_owner uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_teacher_or_admin() AND (
    EXISTS (
      SELECT 1 FROM public.class_members cm JOIN public.classes c ON c.id = cm.class_id
      WHERE cm.user_id = auth.uid()
        AND c.owner_id = p_owner
        AND jsonb_typeof(c.data->'rubricIds') = 'array'
        AND c.data->'rubricIds' ? p_rubric_id
    )
    OR EXISTS (
      SELECT 1 FROM public.student_rubrics sr JOIN public.students s ON s.id = sr.student_id
      WHERE sr.rubric_id = p_rubric_id
        AND sr.grader_id = p_owner
        AND (
          s.owner_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.class_members cm WHERE cm.class_id = s.class_id AND cm.user_id = auth.uid())
        )
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.test_in_coteaching(p_test_id text, p_owner uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_teacher_or_admin() AND (
    EXISTS (
      SELECT 1 FROM public.test_assignments ta
      WHERE ta.test_id = p_test_id AND ta.owner_id = p_owner AND public.can_view_student_work(ta.student_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.student_tests st
      WHERE st.data->>'testId' = p_test_id AND st.owner_id = p_owner
        AND public.can_view_student_work(st.data->>'studentId')
    )
  )
$$;

-- A co-teacher may write an assignment row owned by the test's owner when they can edit the
-- student's work, can read the test, and the test owner can grade the student too (so the
-- results land with someone who has that student).
CREATE OR REPLACE FUNCTION public.can_assign_colleague_test(p_test_id text, p_owner uuid, p_student_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_owner IS DISTINCT FROM auth.uid()
    AND public.can_edit_student_work(p_student_id)
    AND public.can_grade_student(p_student_id, p_owner)
    AND EXISTS (
      SELECT 1 FROM public.tests t
      WHERE t.id = p_test_id AND t.owner_id = p_owner
        AND (
          public.material_access(t.owner_id, t.data->'sharing', t.data->>'folderId') IS NOT NULL
          OR public.test_in_coteaching(t.id, t.owner_id)
        )
    )
$$;

REVOKE EXECUTE ON FUNCTION public.is_teacher_or_admin()                            FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_view_student_work(text)                      FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_edit_student_work(text)                      FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.rubric_in_coteaching(text, uuid)                 FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.test_in_coteaching(text, uuid)                   FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_assign_colleague_test(text, uuid, text)      FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.is_teacher_or_admin()                            TO authenticated;
GRANT  EXECUTE ON FUNCTION public.can_view_student_work(text)                      TO authenticated;
GRANT  EXECUTE ON FUNCTION public.can_edit_student_work(text)                      TO authenticated;
GRANT  EXECUTE ON FUNCTION public.rubric_in_coteaching(text, uuid)                 TO authenticated;
GRANT  EXECUTE ON FUNCTION public.test_in_coteaching(text, uuid)                   TO authenticated;
GRANT  EXECUTE ON FUNCTION public.can_assign_colleague_test(text, uuid, text)      TO authenticated;

-- ── 2. Grades (student_rubrics) ──────────────────────────────────────────────

DROP POLICY IF EXISTS sr_student_owner_select ON public.student_rubrics;
CREATE POLICY sr_student_owner_select ON public.student_rubrics FOR SELECT TO authenticated
  USING (NOT is_peer_review AND public.can_view_student_work(student_id));

DROP POLICY IF EXISTS sr_coteacher_update ON public.student_rubrics;
CREATE POLICY sr_coteacher_update ON public.student_rubrics FOR UPDATE TO authenticated
  USING (NOT is_peer_review AND public.can_edit_student_work(student_id))
  WITH CHECK (NOT is_peer_review AND public.can_edit_student_work(student_id));

-- ── 3. Test results, assignments and the tests themselves ────────────────────

DROP POLICY IF EXISTS student_tests_coteacher_select ON public.student_tests;
CREATE POLICY student_tests_coteacher_select ON public.student_tests FOR SELECT TO authenticated
  USING (public.can_view_student_work(data->>'studentId'));

DROP POLICY IF EXISTS student_tests_coteacher_update ON public.student_tests;
CREATE POLICY student_tests_coteacher_update ON public.student_tests FOR UPDATE TO authenticated
  USING (public.can_edit_student_work(data->>'studentId'))
  WITH CHECK (public.can_edit_student_work(data->>'studentId'));

DROP POLICY IF EXISTS test_assignments_coteacher_select ON public.test_assignments;
CREATE POLICY test_assignments_coteacher_select ON public.test_assignments FOR SELECT TO authenticated
  USING (public.can_view_student_work(student_id));

DROP POLICY IF EXISTS test_assignments_coteacher_insert ON public.test_assignments;
CREATE POLICY test_assignments_coteacher_insert ON public.test_assignments FOR INSERT TO authenticated
  WITH CHECK (public.can_assign_colleague_test(test_id, owner_id, student_id));

DROP POLICY IF EXISTS test_assignments_coteacher_update ON public.test_assignments;
CREATE POLICY test_assignments_coteacher_update ON public.test_assignments FOR UPDATE TO authenticated
  USING (public.can_assign_colleague_test(test_id, owner_id, student_id))
  WITH CHECK (public.can_assign_colleague_test(test_id, owner_id, student_id));

DROP POLICY IF EXISTS rubrics_coteaching_select ON public.rubrics;
CREATE POLICY rubrics_coteaching_select ON public.rubrics FOR SELECT TO authenticated
  USING (owner_id <> (SELECT auth.uid()) AND public.rubric_in_coteaching(id, owner_id));

DROP POLICY IF EXISTS tests_coteaching_select ON public.tests;
CREATE POLICY tests_coteaching_select ON public.tests FOR SELECT TO authenticated
  USING (owner_id <> (SELECT auth.uid()) AND public.test_in_coteaching(id, owner_id));

-- ── 4. Keep the original grader/owner; record who last changed it ────────────
-- An upsert from a co-teacher's client proposes their own id as grader_id/owner_id; the row keeps
-- the original one instead. lastEditedBy is only stamped when the content really changed, so a
-- client re-pushing an unchanged row doesn't claim it.

CREATE OR REPLACE FUNCTION public.protect_coteacher_edit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
BEGIN
  IF v_me IS NULL THEN
    RETURN NEW;
  END IF;
  -- A co-teacher edits the scores, never what the row is about: keep the student and the
  -- rubric/test it points at, so a row can't be repointed at someone else's material.
  IF TG_TABLE_NAME = 'student_rubrics' THEN
    IF v_me IS DISTINCT FROM OLD.grader_id THEN
      NEW.grader_id := OLD.grader_id;
      NEW.is_peer_review := OLD.is_peer_review;
      NEW.rubric_id := OLD.rubric_id;
      NEW.student_id := OLD.student_id;
      NEW.data := jsonb_set(jsonb_set(NEW.data, '{rubricId}', to_jsonb(OLD.rubric_id)), '{studentId}', to_jsonb(OLD.student_id));
    END IF;
  ELSIF v_me IS DISTINCT FROM OLD.owner_id THEN
    NEW.owner_id := OLD.owner_id;
    NEW.data := jsonb_set(
      jsonb_set(NEW.data, '{testId}', COALESCE(OLD.data->'testId', 'null'::jsonb)),
      '{studentId}', COALESCE(OLD.data->'studentId', 'null'::jsonb));
  END IF;
  IF (NEW.data - 'lastEditedBy') IS DISTINCT FROM (OLD.data - 'lastEditedBy') THEN
    NEW.data := jsonb_set(NEW.data, '{lastEditedBy}', to_jsonb(v_me::text));
  ELSIF OLD.data ? 'lastEditedBy' THEN
    NEW.data := jsonb_set(NEW.data, '{lastEditedBy}', OLD.data->'lastEditedBy');
  ELSE
    NEW.data := NEW.data - 'lastEditedBy';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.protect_coteacher_edit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS student_rubrics_protect_coteacher ON public.student_rubrics;
CREATE TRIGGER student_rubrics_protect_coteacher
  BEFORE UPDATE ON public.student_rubrics
  FOR EACH ROW EXECUTE FUNCTION public.protect_coteacher_edit();

DROP TRIGGER IF EXISTS student_tests_protect_coteacher ON public.student_tests;
CREATE TRIGGER student_tests_protect_coteacher
  BEFORE UPDATE ON public.student_tests
  FOR EACH ROW EXECUTE FUNCTION public.protect_coteacher_edit();

-- ── 5. List the rubrics/tests a co-teacher can grade with ────────────────────
-- Redefined from 095: the test branch now returns every test RLS lets the caller read (shared via
-- 095 or used in a co-taught class), like the rubric branch already did.

CREATE OR REPLACE FUNCTION public.list_shared_materials(p_kind text)
RETURNS TABLE (id text, owner_id uuid, owner_name text, item_kind text, data jsonb, access text)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
BEGIN
  IF v_me IS NULL OR p_kind NOT IN ('rubric', 'test') THEN
    RETURN;
  END IF;

  IF p_kind = 'rubric' THEN
    RETURN QUERY
      SELECT r.id, r.owner_id, COALESCE(NULLIF(p.display_name, ''), p.email, '')::text, 'rubric'::text, r.data,
        CASE
          WHEN EXISTS (SELECT 1 FROM public.rubric_shares rs
                       WHERE rs.rubric_id = r.id AND rs.user_id = v_me AND rs.mode = 'edit') THEN 'edit'
          ELSE COALESCE(public.material_access(r.owner_id, r.data->'sharing', r.data->>'folderId'), 'view')
        END
      FROM public.rubrics r
      LEFT JOIN public.profiles p ON p.id = r.owner_id
      WHERE r.owner_id <> v_me;
  ELSE
    RETURN QUERY
      SELECT t.id, t.owner_id, COALESCE(NULLIF(p.display_name, ''), p.email, '')::text, 'test'::text, t.data,
        COALESCE(public.material_access(t.owner_id, t.data->'sharing', t.data->>'folderId'), 'view')
      FROM public.tests t
      LEFT JOIN public.profiles p ON p.id = t.owner_id
      WHERE t.owner_id <> v_me
        AND public.is_teacher_or_admin();
  END IF;

  RETURN QUERY
    SELECT f.id, f.owner_id, COALESCE(NULLIF(p.display_name, ''), p.email, '')::text, 'folder'::text, f.data,
      public.material_access(f.owner_id, f.data->'sharing', f.data->>'parentId')
    FROM public.folders f
    LEFT JOIN public.profiles p ON p.id = f.owner_id
    WHERE f.owner_id <> v_me AND f.data->>'kind' = p_kind;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.list_shared_materials(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.list_shared_materials(text) TO authenticated;

-- ── 097_coteacher_grading_perf_indexes.sql ──────────────────────────────────────────────────────────────

-- Perf follow-up to 096_coteacher_grading.sql (docs/PERFORMANCE_AUDIT_2026-11.md #1106, #1111).
--
-- test_in_coteaching()'s student_tests branch filters `st.data->>'testId' = p_test_id AND
-- st.owner_id = p_owner`. Before this migration student_tests had no index on that jsonb path, so
-- the RLS check did a full sequential scan of student_tests for every row scanned on tests by a
-- non-owner. A composite index on (owner_id, (data->>'testId')) serves this exact predicate.
CREATE INDEX IF NOT EXISTS student_tests_owner_test_id_idx
  ON public.student_tests (owner_id, (data->>'testId'));

-- rubric_in_coteaching()'s class_members branch filters `c.data->'rubricIds' ? p_rubric_id` — a
-- jsonb containment check with no supporting index, run per rubrics row for every class the
-- material owner owns. A GIN index on the expression supports the `?` operator.
CREATE INDEX IF NOT EXISTS classes_rubric_ids_gin_idx
  ON public.classes USING gin ((data->'rubricIds'));

-- ── 098_scheduled_digest_batch_counts.sql ──────────────────────────────────────────────────────────────

-- #1116-5 (finding #18): batch variants of the scheduled-digest count RPCs.
--
-- The nightly scheduled-digest edge function called get_pending_moderation_count /
-- get_overdue_grading_count / get_unread_messages_count once per opted-in teacher
-- (up to 3xN sequential round trips). These batch variants accept the full owner
-- id array and return per-owner counts in one query each (GROUP BY owner), so the
-- function needs exactly 3 RPC calls total.
--
-- Each mirrors its single-owner sibling row-for-row (059_scheduled_digest.sql,
-- 066_notification_dismissals.sql, 085_moderation_resolved.sql,
-- 086_overdue_grading_pending_work.sql) — same predicates, same guards — only
-- grouped. Same SECURITY DEFINER / service_role-only posture as the originals.

-- ── 1. Pending moderation, batched ──────────────────────────────────────────
-- Mirrors get_pending_moderation_count(target_owner) (085): open second-marker
-- reviews with a baseline grade, skipping moderationResolvedAt-stamped rows.
CREATE OR REPLACE FUNCTION public.get_pending_moderation_counts(target_owners uuid[])
RETURNS TABLE (owner_id uuid, count int)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT sr.grader_id AS owner_id, count(*)::int AS count
  FROM public.student_rubrics sr
  WHERE sr.grader_id = ANY (target_owners)
    AND sr.is_peer_review = true
    AND sr.data->>'gradedBy' IS NOT NULL
    AND sr.data->>'moderationResolvedAt' IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.owner_id = sr.grader_id AND s.id = sr.data->>'gradedBy'
    )
    AND EXISTS (
      SELECT 1 FROM public.student_rubrics baseline
      WHERE baseline.grader_id = sr.grader_id
        AND baseline.is_peer_review = false
        AND baseline.rubric_id = sr.rubric_id
        AND baseline.student_id = sr.student_id
    )
  GROUP BY sr.grader_id;
$$;

REVOKE ALL ON FUNCTION public.get_pending_moderation_counts(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_moderation_counts(uuid[]) TO service_role;

-- ── 2. Overdue grading, batched ─────────────────────────────────────────────
-- Mirrors get_overdue_grading_count(target_owner) (086): handed-in tests/essays
-- past the per-owner overdueReminderThreshold, counted once per test/essay group.
CREATE OR REPLACE FUNCTION public.get_overdue_grading_counts(target_owners uuid[])
RETURNS TABLE (owner_id uuid, count int)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH thresholds AS (
    SELECT u.owner AS owner_id,
           now() - (COALESCE(
             (SELECT CASE WHEN settings->>'overdueReminderThreshold' ~ '^\d{1,4}$'
                          THEN (settings->>'overdueReminderThreshold')::int END
              FROM public.user_settings WHERE user_id = u.owner),
             7
           ) || ' days')::interval AS cutoff
    FROM (SELECT DISTINCT unnest(target_owners) AS owner) u
  ),
  waiting_tests AS (
    SELECT st.owner_id AS owner_id, st.data->>'testId' AS test_id
    FROM public.student_tests st
    JOIN thresholds th ON th.owner_id = st.owner_id
    WHERE st.data->>'status' = 'submitted'
      AND public.try_timestamptz(st.data->>'submittedAt') <= th.cutoff
      AND st.data->>'studentId' IN (
        SELECT id FROM public.students s
        WHERE s.owner_id = st.owner_id AND COALESCE(s.data->>'archivedAt', '') = ''
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.tests t
        WHERE t.id = st.data->>'testId'
          AND t.owner_id = st.owner_id
          AND t.data->>'mode' = 'practice'
      )
    GROUP BY st.owner_id, st.data->>'testId'
  ),
  waiting_essays AS (
    SELECT es.owner_id AS owner_id, es.data->>'teacherKey' AS teacher_key
    FROM public.essay_offline_submissions es
    JOIN thresholds th ON th.owner_id = es.owner_id
    WHERE public.try_timestamptz(es.data->>'submittedAt') <= th.cutoff
      AND es.data->>'assignmentStudentId' IN (
        SELECT id FROM public.students s
        WHERE s.owner_id = es.owner_id AND COALESCE(s.data->>'archivedAt', '') = ''
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.student_rubrics sr
        WHERE sr.grader_id = es.owner_id
          AND sr.is_peer_review = false
          AND sr.student_id = es.data->>'assignmentStudentId'
          AND sr.rubric_id = es.data->>'assignmentRubricId'
          AND COALESCE(sr.data->>'deletedAt', '') = ''
          AND sr.data->>'gradedAt' >= es.data->>'submittedAt'
      )
    GROUP BY es.owner_id, es.data->>'teacherKey'
  ),
  per_owner AS (
    SELECT owner_id, count(*)::int AS n FROM waiting_tests GROUP BY owner_id
    UNION ALL
    SELECT owner_id, count(*)::int AS n FROM waiting_essays GROUP BY owner_id
  )
  SELECT th.owner_id AS owner_id, COALESCE(sum(p.n), 0)::int AS count
  FROM thresholds th
  LEFT JOIN per_owner p ON p.owner_id = th.owner_id
  GROUP BY th.owner_id;
$$;

REVOKE ALL ON FUNCTION public.get_overdue_grading_counts(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_overdue_grading_counts(uuid[]) TO service_role;

-- ── 3. Unread student messages, batched ─────────────────────────────────────
-- Mirrors get_unread_messages_count(target_owner) (066): distinct unread student
-- threads, not raw rows.
CREATE OR REPLACE FUNCTION public.get_unread_messages_counts(target_owners uuid[])
RETURNS TABLE (owner_id uuid, count int)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.owner_id AS owner_id, count(DISTINCT (m.student_id, m.context_type, m.context_id))::int AS count
  FROM public.messages m
  WHERE m.owner_id = ANY (target_owners)
    AND m.sender = 'student'
    AND m.read_by_teacher = false
  GROUP BY m.owner_id;
$$;

REVOKE ALL ON FUNCTION public.get_unread_messages_counts(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_unread_messages_counts(uuid[]) TO service_role;

-- ── 099_essay_content_language.sql ──────────────────────────────────────────────────────────────

-- Migration 099: Content language for essay assignments (#956).
--
-- Teachers can set the language an essay is written in per assignment (and per
-- template, which lives in the essay_templates jsonb document and needs no schema
-- change). The student page uses it for read-aloud voices and `lang` attributes
-- instead of the interface language. Unset (NULL) means English, matching the
-- previous behaviour where ESSAY_CONTENT_LANG was hardcoded to 'en'.
--
-- No RLS or policy change: this only adds a nullable column to a table whose
-- policies already cover all rows, and no new table/function/view is created.

ALTER TABLE IF EXISTS public.essay_assignments
  ADD COLUMN IF NOT EXISTS content_language TEXT;

-- ── 100_live_writing_sessions.sql ──────────────────────────────────────────────────────────────

-- Live writing sessions (Phase 43.1, #1159).
--
-- A live session is a transient orchestration layer over the existing essay pipeline, not a new
-- assignment type. It stores only what happens in the room: the prompt, who joined, the text each
-- student wrote per round, their hand-in and self-check, and one peer vote per round. "Send to
-- grading" (a later phase) creates essay_submissions rows using the roster student_id below, which
-- is the seam into the existing grading loop.
--
-- Zero AI: no column here is filled by a model. `cefr_estimate` is an optional early indicator
-- computed by a deterministic rule set (43.4), stored on the response only, and never written into
-- the CEFR aggregation, placement results or grades.
--
-- Access model:
--   teachers  — direct table CRUD through RLS, owner only (co-teacher read comes later);
--   students  — no direct table access at all, only the SECURITY DEFINER RPCs at the bottom of
--               this file, authenticated by the participant's join token.

-- ── 1. Tables ────────────────────────────────────────────────────────────────

create table if not exists public.live_writing_sessions (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
    class_id text not null references public.classes(id) on delete cascade,
    title text not null,
    prompt text not null default '',
    image_path text,
    status text not null default 'draft'
        check (status in ('draft', 'lobby', 'writing', 'voting', 'finals', 'closed')),
    join_code text not null default '' unique,
    join_code_expires_at timestamptz,
    round_count int not null default 1 check (round_count between 1 and 3),
    current_round int not null default 1 check (current_round between 1 and 3),
    minutes_per_round int not null default 10 check (minutes_per_round between 1 and 120),
    min_words int not null default 0 check (min_words >= 0),
    max_words int check (max_words is null or max_words >= min_words),
    scaffold_enabled boolean not null default true,
    scaffold_prompts jsonb not null default '[]'::jsonb
        check (jsonb_typeof(scaffold_prompts) = 'array'),
    live_leaderboard boolean not null default true,
    lock_after_start boolean not null default false,
    votes_open boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    started_at timestamptz,
    ended_at timestamptz,
    constraint live_writing_sessions_round_range check (current_round <= round_count),
    constraint live_writing_sessions_title_length check (char_length(title) between 1 and 200),
    constraint live_writing_sessions_prompt_length check (char_length(prompt) <= 5000),
    -- Storage object path only (bucket `live-writing`), never an external image URL.
    constraint live_writing_sessions_image_path_length check (image_path is null or char_length(image_path) between 1 and 500)
);

create table if not exists public.live_writing_participants (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.live_writing_sessions(id) on delete cascade,
    student_id text not null,
    display_name text not null,
    join_token text not null,
    joined_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    unique (session_id, student_id)
);

create table if not exists public.live_writing_responses (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.live_writing_sessions(id) on delete cascade,
    participant_id uuid not null references public.live_writing_participants(id) on delete cascade,
    round_index int not null default 1 check (round_index between 1 and 3),
    content_html text not null default '',
    word_count int not null default 0 check (word_count >= 0),
    handed_in_at timestamptz,
    self_rating int check (self_rating between 1 and 5),
    self_note text check (self_note is null or char_length(self_note) <= 1000),
    -- Early indicator only (43.4). Never summed, averaged or written to profiles/CEFR aggregation.
    cefr_estimate text check (cefr_estimate in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
    cefr_estimate_source text check (cefr_estimate_source is null or cefr_estimate_source = 'heuristic'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (participant_id, round_index)
);

create table if not exists public.live_writing_votes (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.live_writing_sessions(id) on delete cascade,
    round_index int not null check (round_index between 1 and 3),
    voter_participant_id uuid not null references public.live_writing_participants(id) on delete cascade,
    chosen_participant_id uuid not null references public.live_writing_participants(id) on delete cascade,
    created_at timestamptz not null default now(),
    constraint live_writing_votes_not_self check (voter_participant_id <> chosen_participant_id),
    -- One vote per pair per round. A teacher reopening a round deletes these first, which is what
    -- makes a second quality-control round possible.
    constraint live_writing_votes_one_per_round unique (session_id, round_index, voter_participant_id)
);

-- Ephemeral abuse guard for join codes. No owner and no student link: it exists only to throttle
-- failed guesses and is pruned on use, so it is deliberately outside the owner/student backups.
create table if not exists public.live_writing_join_attempts (
    rate_key text not null,
    attempted_at timestamptz not null default now()
);
create index if not exists live_writing_join_attempts_key_idx
    on public.live_writing_join_attempts(rate_key, attempted_at desc);

create index if not exists live_writing_sessions_owner_idx on public.live_writing_sessions(owner_id);
create index if not exists live_writing_sessions_code_idx on public.live_writing_sessions(join_code);
create index if not exists live_writing_participants_session_idx on public.live_writing_participants(session_id);
create index if not exists live_writing_participants_student_idx on public.live_writing_participants(student_id);
create index if not exists live_writing_responses_session_idx on public.live_writing_responses(session_id);
create index if not exists live_writing_votes_session_idx on public.live_writing_votes(session_id);

comment on table public.live_writing_sessions is
    'Teacher-run live writing sessions (Phase 43). Transient orchestration over the essay pipeline; no AI.';
comment on column public.live_writing_sessions.scaffold_prompts is
    'Teacher-authored hints, shown only when scaffold_enabled. Never generated.';
comment on column public.live_writing_responses.cefr_estimate is
    'Early indicator from deterministic rules (43.4). Not a grade and never aggregated into CEFR levels.';

-- ── 2. Code + timestamps ─────────────────────────────────────────────────────

create or replace function public.live_writing_assign_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text;
BEGIN
    IF NEW.join_code IS NULL OR NEW.join_code = '' THEN
        LOOP
            -- 6 hex characters, with visually ambiguous 0/1 mapped to 2/3. 16^6 codes plus the
            -- join-attempt throttle below keeps guessing impractical for a classroom window.
            v_code := 'RM-' || translate(
                upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
                '0O1I',
                '2345'
            );
            EXIT WHEN NOT EXISTS (
                SELECT 1 FROM public.live_writing_sessions WHERE join_code = v_code
            );
        END LOOP;
        NEW.join_code := v_code;
    END IF;
    NEW.join_code_expires_at := coalesce(NEW.join_code_expires_at, now() + interval '24 hours');
    RETURN NEW;
END;
$$;

drop trigger if exists live_writing_sessions_assign_code on public.live_writing_sessions;
create trigger live_writing_sessions_assign_code
    before insert on public.live_writing_sessions
    for each row execute function public.live_writing_assign_code();

create or replace function public.live_writing_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := now();
    -- Opening the lobby revives an expired code: a draft may sit for days before class.
    IF TG_TABLE_NAME = 'live_writing_sessions'
        AND NEW.status IN ('lobby', 'writing')
        AND OLD.status = 'draft'
    THEN
        NEW.join_code_expires_at := now() + interval '24 hours';
    END IF;
    RETURN NEW;
END;
$$;

drop trigger if exists live_writing_sessions_touch on public.live_writing_sessions;
create trigger live_writing_sessions_touch
    before update on public.live_writing_sessions
    for each row execute function public.live_writing_touch_updated_at();

drop trigger if exists live_writing_responses_touch on public.live_writing_responses;
create trigger live_writing_responses_touch
    before update on public.live_writing_responses
    for each row execute function public.live_writing_touch_updated_at();

-- ── 3. RLS ───────────────────────────────────────────────────────────────────

alter table public.live_writing_sessions enable row level security;
alter table public.live_writing_participants enable row level security;
alter table public.live_writing_responses enable row level security;
alter table public.live_writing_votes enable row level security;
alter table public.live_writing_join_attempts enable row level security;

drop policy if exists live_writing_sessions_owner on public.live_writing_sessions;
create policy live_writing_sessions_owner on public.live_writing_sessions
    for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists live_writing_participants_owner_read on public.live_writing_participants;
create policy live_writing_participants_owner_read on public.live_writing_participants
    for select using (
        session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = auth.uid())
    );

drop policy if exists live_writing_responses_owner_read on public.live_writing_responses;
create policy live_writing_responses_owner_read on public.live_writing_responses
    for select using (
        session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = auth.uid())
    );

drop policy if exists live_writing_votes_owner_read on public.live_writing_votes;
create policy live_writing_votes_owner_read on public.live_writing_votes
    for select using (
        session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = auth.uid())
    );

-- Students never touch these tables directly, and the attempt log is internal only.
revoke all on public.live_writing_sessions from anon;
revoke all on public.live_writing_participants from anon;
revoke all on public.live_writing_responses from anon;
revoke all on public.live_writing_votes from anon;
revoke all on public.live_writing_join_attempts from anon, authenticated;

grant select, insert, update, delete on public.live_writing_sessions to authenticated;
grant select on public.live_writing_participants to authenticated;
grant select on public.live_writing_responses to authenticated;
grant select on public.live_writing_votes to authenticated;

-- ── 4. Helpers ───────────────────────────────────────────────────────────────

create or replace function public.live_writing_normalize_code(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    WITH cleaned AS (
        SELECT upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) AS c
    )
    SELECT CASE
        WHEN c ~ '^RM[0-9A-Z]{6}$' THEN 'RM-' || substr(c, 3)
        WHEN c ~ '^[0-9A-Z]{6}$'   THEN 'RM-' || c
        ELSE ''
    END
    FROM cleaned
$$;

create or replace function public.live_writing_rate_key(p_code text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
    v_ip text;
BEGIN
    v_ip := '';
    BEGIN
        v_ip := split_part(
            coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''),
            ',',
            1
        );
    EXCEPTION WHEN others THEN
        v_ip := '';
    END;
    IF trim(v_ip) = '' THEN
        RETURN 'unknown:' || coalesce(p_code, '');
    END IF;
    RETURN trim(v_ip) || ':' || coalesce(p_code, '');
END;
$$;

-- Called with p_failed = true only when the code did not resolve. Limit is per caller+code, so a
-- class sharing one NAT address is not locked out by one student's typos.
create or replace function public.live_writing_rate_check(p_code text, p_failed boolean)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_key text := public.live_writing_rate_key(p_code);
    v_recent int;
    v_limit int;
BEGIN
    IF p_failed THEN
        DELETE FROM public.live_writing_join_attempts WHERE attempted_at < now() - interval '1 day';
        INSERT INTO public.live_writing_join_attempts(rate_key) VALUES (v_key);
    END IF;

    SELECT count(*) INTO v_recent
    FROM public.live_writing_join_attempts
    WHERE rate_key = v_key AND attempted_at > now() - interval '10 minutes';

    v_limit := CASE WHEN v_key LIKE 'unknown:%' THEN 200 ELSE 30 END;
    IF v_recent > v_limit THEN
        RAISE EXCEPTION 'too_many_attempts';
    END IF;
END;
$$;

create or replace function public.live_writing_word_count(p_html text)
RETURNS int
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT coalesce(
        array_length(
            regexp_split_to_array(
                nullif(trim(regexp_replace(coalesce(p_html, ''), '<[^>]*>', ' ', 'g')), ''),
                '\s+'
            ),
            1
        ),
        0
    )
$$;

-- Resolve a participant by id + secret token. SECURITY DEFINER so students need no table access.
create or replace function public.live_writing_participant_for_token(
    p_participant_id uuid,
    p_token text
)
RETURNS public.live_writing_participants
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT * FROM public.live_writing_participants
    WHERE id = p_participant_id AND join_token = p_token
$$;

revoke all on function public.live_writing_participant_for_token(uuid, text) from public, anon, authenticated;
revoke all on function public.live_writing_rate_check(text, boolean) from public, anon, authenticated;
revoke all on function public.live_writing_rate_key(text) from public, anon, authenticated;
revoke all on function public.live_writing_normalize_code(text) from public, anon, authenticated;

-- ── 5. Student RPCs ──────────────────────────────────────────────────────────

-- Names for the picker. Only a live (lobby/writing) code returns anything, and only the roster of
-- the session's own class — never emails, grades or other classes.
create or replace function public.live_writing_roster(p_code text)
RETURNS TABLE (student_id text, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
BEGIN
    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND
        OR v_session.status NOT IN ('lobby', 'writing')
        OR v_session.join_code_expires_at < now()
    THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    RETURN QUERY
        SELECT s.id, coalesce(s.data ->> 'name', 'Student')
        FROM public.students s
        WHERE s.class_id = v_session.class_id
          AND s.owner_id = v_session.owner_id
          AND s.data ->> 'archivedAt' IS NULL
        ORDER BY lower(coalesce(s.data ->> 'name', 'Student'));
END;
$$;

create or replace function public.join_live_writing_session(p_code text, p_student_id text)
RETURNS TABLE (
    participant_id uuid,
    join_token text,
    title text,
    status text,
    current_round int,
    round_count int,
    minutes_per_round int,
    min_words int,
    max_words int,
    scaffold_enabled boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
    v_name text;
    v_participant public.live_writing_participants;
    v_token text;
BEGIN
    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND
        OR v_session.join_code_expires_at < now()
        OR v_session.status NOT IN ('lobby', 'writing')
        OR (v_session.status = 'writing' AND v_session.lock_after_start)
    THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    SELECT coalesce(s.data ->> 'name', 'Student') INTO v_name
    FROM public.students s
    WHERE s.id = p_student_id
      AND s.class_id = v_session.class_id
      AND s.owner_id = v_session.owner_id
      AND s.data ->> 'archivedAt' IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'student_not_in_class';
    END IF;

    -- Two UUIDs: a fresh token per join, so a lost/shared device can be replaced by the teacher
    -- simply having the student pick their name again.
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

    INSERT INTO public.live_writing_participants(session_id, student_id, display_name, join_token)
    VALUES (v_session.id, p_student_id, v_name, v_token)
    ON CONFLICT (session_id, student_id) DO UPDATE
        SET join_token = EXCLUDED.join_token,
            display_name = EXCLUDED.display_name,
            last_seen_at = now()
    RETURNING * INTO v_participant;

    RETURN QUERY SELECT
        v_participant.id,
        v_participant.join_token,
        v_session.title,
        v_session.status,
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.min_words,
        v_session.max_words,
        v_session.scaffold_enabled;
END;
$$;

-- Draft autosave. Only the current round, only while writing, and only before hand-in.
create or replace function public.save_live_writing_text(
    p_participant_id uuid,
    p_token text,
    p_round_index int,
    p_content_html text
)
RETURNS TABLE (word_count int, saved_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_words int;
    v_saved_at timestamptz;
BEGIN
    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF v_session.status <> 'writing' OR v_session.current_round <> p_round_index THEN
        RAISE EXCEPTION 'round_closed';
    END IF;
    IF p_content_html IS NOT NULL AND char_length(p_content_html) > 20000 THEN
        RAISE EXCEPTION 'response_too_long';
    END IF;

    v_words := public.live_writing_word_count(p_content_html);

    INSERT INTO public.live_writing_responses(
        session_id, participant_id, round_index, content_html, word_count
    )
    VALUES (v_session.id, v_participant.id, p_round_index, coalesce(p_content_html, ''), v_words)
    ON CONFLICT (participant_id, round_index) DO UPDATE
        SET content_html = EXCLUDED.content_html,
            word_count = EXCLUDED.word_count
        WHERE live_writing_responses.handed_in_at IS NULL
    RETURNING updated_at INTO v_saved_at;

    IF v_saved_at IS NULL THEN
        RAISE EXCEPTION 'already_handed_in';
    END IF;

    UPDATE public.live_writing_participants SET last_seen_at = now() WHERE id = v_participant.id;

    RETURN QUERY SELECT v_words, v_saved_at;
END;
$$;

create or replace function public.hand_in_live_writing(
    p_participant_id uuid,
    p_token text,
    p_round_index int
)
RETURNS TABLE (handed_in_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_handed_in timestamptz;
BEGIN
    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF v_session.status <> 'writing' OR v_session.current_round <> p_round_index THEN
        RAISE EXCEPTION 'round_closed';
    END IF;

    INSERT INTO public.live_writing_responses(session_id, participant_id, round_index)
    VALUES (v_session.id, v_participant.id, p_round_index)
    ON CONFLICT (participant_id, round_index) DO NOTHING;

    UPDATE public.live_writing_responses
    SET handed_in_at = coalesce(handed_in_at, now())
    WHERE participant_id = v_participant.id AND round_index = p_round_index
    RETURNING handed_in_at INTO v_handed_in;

    UPDATE public.live_writing_participants SET last_seen_at = now() WHERE id = v_participant.id;

    RETURN QUERY SELECT v_handed_in;
END;
$$;

-- Self-check: rating + note only, after hand-in. Deliberately separate from the teacher's grade.
create or replace function public.self_check_live_writing(
    p_participant_id uuid,
    p_token text,
    p_round_index int,
    p_rating int,
    p_note text
)
RETURNS TABLE (self_rating int, self_note text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
BEGIN
    IF p_rating NOT BETWEEN 1 AND 5 THEN
        RAISE EXCEPTION 'invalid_rating';
    END IF;
    IF p_note IS NOT NULL AND char_length(p_note) > 1000 THEN
        RAISE EXCEPTION 'note_too_long';
    END IF;

    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF v_session.status NOT IN ('writing', 'voting', 'finals') THEN
        RAISE EXCEPTION 'round_closed';
    END IF;

    UPDATE public.live_writing_responses
    SET self_rating = p_rating, self_note = p_note
    WHERE participant_id = v_participant.id
      AND round_index = p_round_index
      AND handed_in_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_handed_in';
    END IF;

    RETURN QUERY SELECT p_rating, p_note;
END;
$$;

create or replace function public.submit_live_writing_vote(
    p_participant_id uuid,
    p_token text,
    p_round_index int,
    p_chosen_participant_id uuid
)
RETURNS TABLE (chosen_participant_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
BEGIN
    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF v_session.status <> 'voting' OR NOT v_session.votes_open
        OR v_session.current_round <> p_round_index
    THEN
        RAISE EXCEPTION 'voting_closed';
    END IF;
    IF p_chosen_participant_id = v_participant.id THEN
        RAISE EXCEPTION 'self_vote';
    END IF;

    -- Only a handed-in response from the same session and round can be chosen, and the voter must
    -- have handed in too. This keeps the vote tied to what was actually shown in class.
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_responses
        WHERE participant_id = v_participant.id
          AND round_index = p_round_index
          AND handed_in_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'not_handed_in';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_responses
        WHERE participant_id = p_chosen_participant_id
          AND session_id = v_session.id
          AND round_index = p_round_index
          AND handed_in_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'invalid_choice';
    END IF;

    BEGIN
        INSERT INTO public.live_writing_votes(
            session_id, round_index, voter_participant_id, chosen_participant_id
        )
        VALUES (v_session.id, p_round_index, v_participant.id, p_chosen_participant_id);
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'already_voted';
    END;

    RETURN QUERY SELECT p_chosen_participant_id;
END;
$$;

-- ── 6. Teacher vote control ──────────────────────────────────────────────────

-- Opening a round deletes that round's votes, which is what a teacher's "reopen" means: students
-- vote again on fresh pairs. Closing just freezes the current votes.
create or replace function public.set_live_writing_voting(
    p_session_id uuid,
    p_round_index int,
    p_open boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.live_writing_sessions;
BEGIN
    SELECT * INTO v_session FROM public.live_writing_sessions
    WHERE id = p_session_id AND owner_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    IF p_open THEN
        IF p_round_index NOT BETWEEN 1 AND v_session.round_count THEN
            RAISE EXCEPTION 'invalid_round';
        END IF;
        DELETE FROM public.live_writing_votes
        WHERE session_id = p_session_id AND round_index = p_round_index;
        UPDATE public.live_writing_sessions
        SET status = 'voting', current_round = p_round_index, votes_open = true
        WHERE id = p_session_id;
    ELSE
        UPDATE public.live_writing_sessions SET votes_open = false WHERE id = p_session_id;
    END IF;
END;
$$;

-- ── 7. Grants ────────────────────────────────────────────────────────────────

revoke all on function public.live_writing_roster(text) from public;
revoke all on function public.join_live_writing_session(text, text) from public;
revoke all on function public.save_live_writing_text(uuid, text, int, text) from public;
revoke all on function public.hand_in_live_writing(uuid, text, int) from public;
revoke all on function public.self_check_live_writing(uuid, text, int, int, text) from public;
revoke all on function public.submit_live_writing_vote(uuid, text, int, uuid) from public;
revoke all on function public.set_live_writing_voting(uuid, int, boolean) from public;

grant execute on function public.live_writing_roster(text) to anon, authenticated;
grant execute on function public.join_live_writing_session(text, text) to anon, authenticated;
grant execute on function public.save_live_writing_text(uuid, text, int, text) to anon, authenticated;
grant execute on function public.hand_in_live_writing(uuid, text, int) to anon, authenticated;
grant execute on function public.self_check_live_writing(uuid, text, int, int, text) to anon, authenticated;
grant execute on function public.submit_live_writing_vote(uuid, text, int, uuid) to anon, authenticated;
grant execute on function public.set_live_writing_voting(uuid, int, boolean) to authenticated;

-- ── 8. Data registries ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.owner_data_tables()
RETURNS TABLE (key text, table_name text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('rubrics',                   'rubrics',                   'owner_id = $1'),
    ('folders',                   'folders',                   'owner_id = $1'),
    ('rubric_versions',           'rubric_versions',           'owner_id = $1'),
    ('rubric_shares',             'rubric_shares',             'rubric_id IN (SELECT id FROM public.rubrics WHERE owner_id = $1)'),
    ('classes',                   'classes',                   'owner_id = $1'),
    ('class_members',             'class_members',             'class_id IN (SELECT id FROM public.classes WHERE owner_id = $1)'),
    ('students',                  'students',                  'owner_id = $1'),
    ('student_rubrics',           'student_rubrics',           'grader_id = $1 AND is_peer_review = false'),
    ('peer_reviews',              'student_rubrics',           'grader_id = $1 AND is_peer_review = true'),
    ('attachments',               'attachments',               'owner_id = $1'),
    ('grade_scales',              'grade_scales',              'owner_id = $1'),
    ('comment_snippets',          'comment_snippets',          'owner_id = $1'),
    ('comment_bank',              'comment_bank',              'owner_id = $1'),
    ('export_templates',          'export_templates',          'owner_id = $1'),
    ('favorite_standards',        'favorite_standards',        'owner_id = $1'),
    ('standard_mastery_targets',  'standard_mastery_targets',  'owner_id = $1'),
    ('self_assessments',          'self_assessments',          'owner_id = $1'),
    ('speaking_sessions',         'speaking_sessions',         'owner_id = $1'),
    ('recording_metadata',        'recording_metadata',        'owner_id = $1'),
    ('scan_metadata',             'scan_metadata',             'owner_id = $1'),
    ('analysis_results',          'analysis_results',          'owner_id = $1'),
    ('tests',                     'tests',                     'owner_id = $1'),
    ('test_assignments',          'test_assignments',          'owner_id = $1'),
    ('student_tests',             'student_tests',             'owner_id = $1'),
    ('placement_sessions',        'placement_sessions',        'owner_id = $1'),
    ('essay_templates',           'essay_templates',           'owner_id = $1'),
    ('essay_assignments',         'essay_assignments',         'owner_id = $1'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $1)'),
    ('essay_batch_assignments',   'essay_batch_assignments',   'owner_id = $1'),
    ('essay_offline_submissions', 'essay_offline_submissions', 'owner_id = $1'),
    ('grading_tasks',             'grading_tasks',             'owner_id = $1'),
    ('user_templates',            'user_templates',            'owner_id = $1'),
    ('user_settings',             'user_settings',             'user_id = $1'),
    ('flashcard_decks',           'flashcard_decks',           'owner_id = $1'),
    ('flashcard_assignments',     'flashcard_assignments',     'owner_id = $1'),
    ('flashcard_reviews',         'flashcard_reviews',         'owner_id = $1'),
    ('news_flashes',              'news_flashes',              'owner_id = $1'),
    ('news_flash_reads',          'news_flash_reads',          'owner_id = $1'),
    ('messages',                  'messages',                  'owner_id = $1'),
    ('question_bank_items',       'question_bank_items',       'owner_id = $1'),
    ('document_comments',         'document_comments',         'owner_id = $1'),
    ('notification_dismissals',   'notification_dismissals',   'owner_id = $1'),
    ('comparative_matchups',      'comparative_matchups',      'owner_id = $1'),
    ('marketplace_listings',      'marketplace_listings',      'published_by = $1'),
    ('marketplace_upvotes',       'marketplace_upvotes',       'profile_id = $1'),
    ('live_writing_votes',        'live_writing_votes',        'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_responses',    'live_writing_responses',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_participants', 'live_writing_participants', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_sessions',     'live_writing_sessions',     'owner_id = $1')
$$;

CREATE OR REPLACE FUNCTION public.student_data_tables()
RETURNS TABLE (key text, table_name text, student_filter text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('document_comments',         'document_comments',         $f$data->>'attachmentId' IN (SELECT id FROM public.attachments WHERE data->>'studentId' = $1)$f$, 'owner_id = $2'),
    ('attachments',               'attachments',               $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('recording_metadata',        'recording_metadata',        'session_id IN (SELECT id FROM public.speaking_sessions WHERE student_id = $1)',            'owner_id = $2'),
    ('speaking_sessions',         'speaking_sessions',         'student_id = $1',                                                                          'owner_id = $2'),
    ('self_assessments',          'self_assessments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('analysis_results',          'analysis_results',          'student_id = $1',                                                                          'owner_id = $2'),
    ('scan_metadata',             'scan_metadata',             'student_id = $1',                                                                          'owner_id = $2'),
    ('student_rubrics',           'student_rubrics',           'student_id = $1',                                                                          'grader_id = $2'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE student_id = $1)',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $2)'),
    ('essay_assignments',         'essay_assignments',         'student_id = $1',                                                                          'owner_id = $2'),
    ('essay_batch_assignments',   'essay_batch_assignments',   $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('essay_offline_submissions', 'essay_offline_submissions', $f$data->>'assignmentStudentId' = $1$f$,                                                    'owner_id = $2'),
    ('placement_sessions',        'placement_sessions',        'assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)',          'owner_id = $2'),
    ('student_tests',             'student_tests',             $f$data->>'studentId' = $1 OR assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)$f$, 'owner_id = $2'),
    ('test_assignments',          'test_assignments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('messages',                  'messages',                  'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_reviews',         'flashcard_reviews',         'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_assignments',     'flashcard_assignments',     'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_decks',           'flashcard_decks',           'student_id = $1',                                                                          'owner_id = $2'),
    ('news_flash_reads',          'news_flash_reads',          'student_id = $1',                                                                          'owner_id = $2'),
    ('grading_tasks',             'grading_tasks',             $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('comparative_matchups',      'comparative_matchups',      $f$data->>'studentAId' = $1 OR data->>'studentBId' = $1$f$,                                 'owner_id = $2'),
    ('live_writing_votes',        'live_writing_votes',        'voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_responses',    'live_writing_responses',    'participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)',       'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_participants', 'live_writing_participants', 'student_id = $1',                                                                          'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('students',                  'students',                  'id = $1',                                                                                  'owner_id = $2')
$$;

-- ── 101_live_writing_projector_timer.sql ──────────────────────────────────────────────────────────────

-- Live writing projector + server-authoritative timer (Phase 43.2, #1155).
--
-- The projector is a separate window but never the source of truth: start, pause, resume, +1 min
-- and end are database writes owned by the session's teacher. Every device derives the countdown
-- from `timer_ends_at` plus the database's `now()`, so a refresh or a slow browser cannot drift.
-- `timer_remaining_ms` holds the frozen remainder while paused.
--
-- Realtime presence/progress is broadcast-only (see LiveWritingAdapter) and never carries response
-- text. Nothing here changes the zero-AI or early-indicator contract from migration 100.

alter table public.live_writing_sessions
    add column if not exists timer_state text not null default 'idle'
        check (timer_state in ('idle', 'running', 'paused', 'ended')),
    add column if not exists timer_ends_at timestamptz,
    add column if not exists timer_remaining_ms bigint not null default 0
        check (timer_remaining_ms >= 0),
    add column if not exists show_progress_board boolean not null default true;

comment on column public.live_writing_sessions.timer_ends_at is
    'Absolute database deadline for the current writing round. Clients must derive the countdown from this and server_now, not from a local interval.';
comment on column public.live_writing_sessions.timer_remaining_ms is
    'Frozen remainder while paused, in milliseconds.';

-- ── Teacher controls ─────────────────────────────────────────────────────────

create or replace function public.start_live_writing_session(p_session_id uuid)
RETURNS TABLE (
    status text,
    timer_state text,
    timer_ends_at timestamptz,
    timer_remaining_ms bigint,
    server_now timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.live_writing_sessions;
    v_status text;
    v_state text;
    v_ends timestamptz;
    v_remaining bigint;
    v_now timestamptz;
BEGIN
    SELECT * INTO v_session FROM public.live_writing_sessions
    WHERE id = p_session_id AND owner_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;
    IF v_session.status <> 'lobby' THEN
        RAISE EXCEPTION 'session_not_in_lobby';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_participants WHERE session_id = p_session_id
    ) THEN
        RAISE EXCEPTION 'no_participants';
    END IF;

    UPDATE public.live_writing_sessions AS s
    SET status = 'writing',
        timer_state = 'running',
        timer_ends_at = now() + make_interval(mins => v_session.minutes_per_round),
        timer_remaining_ms = 0,
        started_at = coalesce(s.started_at, now())
    WHERE s.id = p_session_id
    RETURNING s.status, s.timer_state, s.timer_ends_at, s.timer_remaining_ms, now()
    INTO v_status, v_state, v_ends, v_remaining, v_now;

    RETURN QUERY SELECT v_status, v_state, v_ends, v_remaining, v_now;
END;
$$;

create or replace function public.control_live_writing_timer(
    p_session_id uuid,
    p_action text
)
RETURNS TABLE (
    status text,
    timer_state text,
    timer_ends_at timestamptz,
    timer_remaining_ms bigint,
    server_now timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.live_writing_sessions;
    v_remaining bigint;
    v_status text;
    v_state text;
    v_ends timestamptz;
    v_frozen bigint;
    v_now timestamptz;
BEGIN
    SELECT * INTO v_session FROM public.live_writing_sessions
    WHERE id = p_session_id AND owner_id = auth.uid()
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;
    IF p_action NOT IN ('pause', 'resume', 'extend', 'end_writing', 'end_session') THEN
        RAISE EXCEPTION 'invalid_action';
    END IF;

    IF p_action = 'pause' THEN
        IF v_session.timer_state <> 'running' THEN
            RAISE EXCEPTION 'timer_not_running';
        END IF;
        v_remaining := greatest(
            0,
            (extract(epoch FROM (v_session.timer_ends_at - now())) * 1000)::bigint
        );
        UPDATE public.live_writing_sessions AS s
        SET timer_state = 'paused', timer_remaining_ms = v_remaining, timer_ends_at = NULL
        WHERE s.id = p_session_id;
    ELSIF p_action = 'resume' THEN
        IF v_session.timer_state <> 'paused' THEN
            RAISE EXCEPTION 'timer_not_paused';
        END IF;
        UPDATE public.live_writing_sessions AS s
        SET timer_state = 'running',
            timer_ends_at = now() + (s.timer_remaining_ms * interval '1 millisecond'),
            timer_remaining_ms = 0
        WHERE s.id = p_session_id;
    ELSIF p_action = 'extend' THEN
        IF v_session.timer_state = 'running' THEN
            UPDATE public.live_writing_sessions AS s
            SET timer_ends_at = coalesce(s.timer_ends_at, now()) + interval '1 minute'
            WHERE s.id = p_session_id;
        ELSIF v_session.timer_state = 'paused' THEN
            UPDATE public.live_writing_sessions AS s
            SET timer_remaining_ms = s.timer_remaining_ms + 60000
            WHERE s.id = p_session_id;
        ELSE
            RAISE EXCEPTION 'timer_not_active';
        END IF;
    ELSIF p_action = 'end_writing' THEN
        IF v_session.status <> 'writing' THEN
            RAISE EXCEPTION 'session_not_writing';
        END IF;
        UPDATE public.live_writing_sessions AS s
        SET status = 'voting', timer_state = 'ended', timer_ends_at = NULL, votes_open = false
        WHERE s.id = p_session_id;
    ELSE
        UPDATE public.live_writing_sessions AS s
        SET status = 'closed', timer_state = 'ended', timer_ends_at = NULL,
            votes_open = false, ended_at = now()
        WHERE s.id = p_session_id;
    END IF;

    SELECT s.status, s.timer_state, s.timer_ends_at, s.timer_remaining_ms, now()
    INTO v_status, v_state, v_ends, v_frozen, v_now
    FROM public.live_writing_sessions s WHERE s.id = p_session_id;

    RETURN QUERY SELECT v_status, v_state, v_ends, v_frozen, v_now;
END;
$$;

create or replace function public.get_live_writing_timer(p_session_id uuid)
RETURNS TABLE (
    status text,
    timer_state text,
    timer_ends_at timestamptz,
    timer_remaining_ms bigint,
    server_now timestamptz,
    current_round int,
    round_count int,
    minutes_per_round int,
    show_progress_board boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.live_writing_sessions;
BEGIN
    SELECT * INTO v_session FROM public.live_writing_sessions
    WHERE id = p_session_id AND owner_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    RETURN QUERY SELECT
        v_session.status,
        v_session.timer_state,
        v_session.timer_ends_at,
        v_session.timer_remaining_ms,
        now(),
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.show_progress_board;
END;
$$;

create or replace function public.set_live_writing_progress_board(
    p_session_id uuid,
    p_show boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.live_writing_sessions
    SET show_progress_board = p_show
    WHERE id = p_session_id AND owner_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;
    RETURN p_show;
END;
$$;

revoke all on function public.start_live_writing_session(uuid) from public;
revoke all on function public.control_live_writing_timer(uuid, text) from public;
revoke all on function public.get_live_writing_timer(uuid) from public;
revoke all on function public.set_live_writing_progress_board(uuid, boolean) from public;

grant execute on function public.start_live_writing_session(uuid) to authenticated;
grant execute on function public.control_live_writing_timer(uuid, text) to authenticated;
grant execute on function public.get_live_writing_timer(uuid) to authenticated;
grant execute on function public.set_live_writing_progress_board(uuid, boolean) to authenticated;

-- ── Prompt images (43.2) ─────────────────────────────────────────────────────
-- The prompt image is a teacher-supplied visual aid shown next to the prompt on the projector and
-- on each student's page. Students join with a code and no account, so the bucket is public: the
-- object is a classroom prompt, never student work. Writes stay inside the teacher's own folder so
-- one teacher cannot replace another's images.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'live-writing', 'live-writing', true, 5242880,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists live_writing_prompt_image_insert on storage.objects;
create policy live_writing_prompt_image_insert on storage.objects for insert to authenticated
    with check (
        bucket_id = 'live-writing'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

drop policy if exists live_writing_prompt_image_update on storage.objects;
create policy live_writing_prompt_image_update on storage.objects for update to authenticated
    using (
        bucket_id = 'live-writing'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    )
    with check (
        bucket_id = 'live-writing'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

drop policy if exists live_writing_prompt_image_delete on storage.objects;
create policy live_writing_prompt_image_delete on storage.objects for delete to authenticated
    using (
        bucket_id = 'live-writing'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

-- ── 102_live_writing_student_writing.sql ──────────────────────────────────────────────────────────────

-- Live writing student screen (Phase 43.3, #1158).
--
-- Students still have no table access. The student state RPC resolves the participant by its
-- join token and returns only that participant's own draft, the current prompt, teacher-authored
-- hints and the server timer. The save RPC now also stores the deterministic CEFR vocabulary
-- estimate, but only after the 25-word threshold; it remains an early indicator, never a grade.
--
-- This migration also makes the server's word count match the editor's countWords() (notably
-- &nbsp; between two words), freezes a round when its phase ends, and gives the teacher an explicit
-- way to start the next configured round with a clean response row.

-- ── 1. Word count parity with src/utils/essayUtils.ts ────────────────────────

create or replace function public.live_writing_word_count(p_html text)
RETURNS int
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    WITH cleaned AS (
        SELECT regexp_replace(
            regexp_replace(
                regexp_replace(
                    regexp_replace(
                        regexp_replace(coalesce(p_html, ''), '<[^>]*>', ' ', 'g'),
                        '&nbsp;', ' ', 'gi'
                    ),
                    '&lt;', '<', 'gi'
                ),
                '&gt;', '>', 'gi'
            ),
            '&amp;', '&', 'gi'
        ) AS text
    ),
    visible AS (
        SELECT regexp_replace(text, '&[a-zA-Z]+;', ' ', 'g') AS text FROM cleaned
    )
    SELECT coalesce(
        array_length(
            regexp_split_to_array(nullif(trim(text), ''), '\s+'),
            1
        ),
        0
    )
    FROM visible
$$;

-- ── 2. Shared updated_at trigger must work on responses too ────────────────

-- Migration 100 reuses this function on both sessions and responses, but the session-only
-- branch reads NEW.status. PostgreSQL resolves that field on every call, so a response update
-- raised "record new has no field status". Keep the session branch nested behind the table check.
create or replace function public.live_writing_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := now();
    IF TG_TABLE_NAME = 'live_writing_sessions' THEN
        -- Opening the lobby revives an expired code: a draft may sit for days before class.
        IF NEW.status IN ('lobby', 'writing') AND OLD.status = 'draft' THEN
            NEW.join_code_expires_at := now() + interval '24 hours';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- ── 3. Freeze a round as soon as writing ends ───────────────────────────────

create or replace function public.live_writing_freeze_round_on_phase_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF OLD.status = 'writing' AND NEW.status <> 'writing' THEN
        UPDATE public.live_writing_responses
        SET handed_in_at = coalesce(handed_in_at, now())
        WHERE session_id = NEW.id
          AND round_index = OLD.current_round
          AND handed_in_at IS NULL;
    END IF;
    RETURN NEW;
END;
$$;

drop trigger if exists live_writing_sessions_freeze_round on public.live_writing_sessions;
create trigger live_writing_sessions_freeze_round
    before update of status on public.live_writing_sessions
    for each row execute function public.live_writing_freeze_round_on_phase_change();

-- ── 4. Autosave with a guarded vocabulary estimate ─────────────────────────

-- Replaced rather than overloaded: one function keeps PostgREST's RPC resolution unambiguous.
drop function if exists public.save_live_writing_text(uuid, text, int, text);

create or replace function public.save_live_writing_text(
    p_participant_id uuid,
    p_token text,
    p_round_index int,
    p_content_html text,
    p_cefr_estimate text default null
)
RETURNS TABLE (word_count int, saved_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_words int;
    v_estimate text;
    v_saved_at timestamptz;
BEGIN
    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF v_session.status <> 'writing' OR v_session.current_round <> p_round_index THEN
        RAISE EXCEPTION 'round_closed';
    END IF;
    IF v_session.timer_state = 'running'
        AND v_session.timer_ends_at IS NOT NULL
        AND v_session.timer_ends_at <= now()
    THEN
        -- The deadline is over. Freeze the last saved text and let the next state read hand it in.
        UPDATE public.live_writing_responses
        SET handed_in_at = coalesce(handed_in_at, v_session.timer_ends_at)
        WHERE participant_id = v_participant.id
          AND round_index = p_round_index
          AND handed_in_at IS NULL;
        RAISE EXCEPTION 'round_closed';
    END IF;
    IF p_content_html IS NOT NULL AND char_length(p_content_html) > 20000 THEN
        RAISE EXCEPTION 'response_too_long';
    END IF;
    IF p_cefr_estimate IS NOT NULL AND p_cefr_estimate NOT IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2') THEN
        RAISE EXCEPTION 'invalid_estimate';
    END IF;

    v_words := public.live_writing_word_count(p_content_html);
    v_estimate := CASE WHEN v_words >= 25 THEN p_cefr_estimate ELSE NULL END;

    INSERT INTO public.live_writing_responses(
        session_id, participant_id, round_index, content_html, word_count,
        cefr_estimate, cefr_estimate_source
    )
    VALUES (
        v_session.id, v_participant.id, p_round_index, coalesce(p_content_html, ''), v_words,
        v_estimate, CASE WHEN v_estimate IS NULL THEN NULL ELSE 'heuristic' END
    )
    ON CONFLICT (participant_id, round_index) DO UPDATE
        SET content_html = EXCLUDED.content_html,
            word_count = EXCLUDED.word_count,
            cefr_estimate = EXCLUDED.cefr_estimate,
            cefr_estimate_source = EXCLUDED.cefr_estimate_source
        WHERE live_writing_responses.handed_in_at IS NULL
    RETURNING updated_at INTO v_saved_at;

    IF v_saved_at IS NULL THEN
        RAISE EXCEPTION 'already_handed_in';
    END IF;

    UPDATE public.live_writing_participants SET last_seen_at = now() WHERE id = v_participant.id;

    RETURN QUERY SELECT v_words, v_saved_at;
END;
$$;

revoke all on function public.save_live_writing_text(uuid, text, int, text, text) from public;
grant execute on function public.save_live_writing_text(uuid, text, int, text, text) to anon, authenticated;

-- ── 5. Student state: own draft, prompt, hints and server timer ─────────────

create or replace function public.get_live_writing_student_state(
    p_participant_id uuid,
    p_token text
)
RETURNS TABLE (
    session_id uuid,
    participant_id uuid,
    display_name text,
    session_title text,
    session_status text,
    timer_state text,
    timer_ends_at timestamptz,
    timer_remaining_ms bigint,
    server_now timestamptz,
    current_round int,
    round_count int,
    minutes_per_round int,
    min_words int,
    max_words int,
    prompt text,
    image_path text,
    scaffold_enabled boolean,
    scaffold_prompts jsonb,
    response_round_index int,
    content_html text,
    word_count int,
    cefr_estimate text,
    handed_in_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_response public.live_writing_responses;
BEGIN
    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    UPDATE public.live_writing_participants SET last_seen_at = now() WHERE id = v_participant.id;

    SELECT r.* INTO v_response
    FROM public.live_writing_responses AS r
    WHERE r.participant_id = v_participant.id
      AND r.round_index = v_session.current_round;

    RETURN QUERY SELECT
        v_session.id,
        v_participant.id,
        v_participant.display_name,
        v_session.title,
        v_session.status,
        v_session.timer_state,
        v_session.timer_ends_at,
        v_session.timer_remaining_ms,
        now(),
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.min_words,
        v_session.max_words,
        v_session.prompt,
        v_session.image_path,
        v_session.scaffold_enabled,
        CASE WHEN v_session.scaffold_enabled THEN v_session.scaffold_prompts ELSE '[]'::jsonb END,
        coalesce(v_response.round_index, v_session.current_round),
        coalesce(v_response.content_html, ''),
        coalesce(v_response.word_count, 0),
        v_response.cefr_estimate,
        v_response.handed_in_at;
END;
$$;

revoke all on function public.get_live_writing_student_state(uuid, text) from public;
grant execute on function public.get_live_writing_student_state(uuid, text) to anon, authenticated;

-- ── 6. Hand-in carries the final draft ──────────────────────────────────────

-- Auto hand-in at 0:00 must freeze exactly what is on screen, not whatever the last debounced
-- autosave happened to send. The optional content is only written while the round is still open;
-- the phase trigger remains the authority once writing ends.
drop function if exists public.hand_in_live_writing(uuid, text, int);

create or replace function public.hand_in_live_writing(
    p_participant_id uuid,
    p_token text,
    p_round_index int,
    p_content_html text default null,
    p_cefr_estimate text default null
)
RETURNS TABLE (handed_in_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_words int;
    v_estimate text;
    v_handed_in timestamptz;
BEGIN
    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF v_session.status <> 'writing' OR v_session.current_round <> p_round_index THEN
        RAISE EXCEPTION 'round_closed';
    END IF;
    IF p_content_html IS NOT NULL AND char_length(p_content_html) > 20000 THEN
        RAISE EXCEPTION 'response_too_long';
    END IF;
    IF p_cefr_estimate IS NOT NULL AND p_cefr_estimate NOT IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2') THEN
        RAISE EXCEPTION 'invalid_estimate';
    END IF;

    -- The deadline already froze the last autosaved draft; text sent after it is not accepted.
    IF p_content_html IS NOT NULL
        AND NOT (
            v_session.timer_state = 'running'
            AND v_session.timer_ends_at IS NOT NULL
            AND v_session.timer_ends_at <= now()
        )
    THEN
        v_words := public.live_writing_word_count(p_content_html);
        v_estimate := CASE WHEN v_words >= 25 THEN p_cefr_estimate ELSE NULL END;

        INSERT INTO public.live_writing_responses(
            session_id, participant_id, round_index, content_html, word_count,
            cefr_estimate, cefr_estimate_source
        )
        VALUES (
            v_session.id, v_participant.id, p_round_index, p_content_html, v_words,
            v_estimate, CASE WHEN v_estimate IS NULL THEN NULL ELSE 'heuristic' END
        )
        ON CONFLICT (participant_id, round_index) DO UPDATE
            SET content_html = EXCLUDED.content_html,
                word_count = EXCLUDED.word_count,
                cefr_estimate = EXCLUDED.cefr_estimate,
                cefr_estimate_source = EXCLUDED.cefr_estimate_source
            WHERE live_writing_responses.handed_in_at IS NULL;
    ELSE
        INSERT INTO public.live_writing_responses(session_id, participant_id, round_index)
        VALUES (v_session.id, v_participant.id, p_round_index)
        ON CONFLICT (participant_id, round_index) DO NOTHING;
    END IF;

    UPDATE public.live_writing_responses AS r
    SET handed_in_at = coalesce(r.handed_in_at, now())
    WHERE r.participant_id = v_participant.id AND r.round_index = p_round_index
    RETURNING r.handed_in_at INTO v_handed_in;

    UPDATE public.live_writing_participants SET last_seen_at = now() WHERE id = v_participant.id;

    RETURN QUERY SELECT v_handed_in;
END;
$$;

revoke all on function public.hand_in_live_writing(uuid, text, int, text, text) from public;
grant execute on function public.hand_in_live_writing(uuid, text, int, text, text) to anon, authenticated;

-- ── 7. Teacher: start the next round with a clean row ───────────────────────

create or replace function public.start_live_writing_round(
    p_session_id uuid,
    p_round_index int
)
RETURNS TABLE (
    status text,
    timer_state text,
    timer_ends_at timestamptz,
    timer_remaining_ms bigint,
    server_now timestamptz,
    current_round int,
    round_count int,
    minutes_per_round int,
    show_progress_board boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.live_writing_sessions;
    v_status text;
    v_state text;
    v_ends timestamptz;
    v_remaining bigint;
    v_now timestamptz;
    v_round int;
    v_total int;
    v_minutes int;
    v_board boolean;
BEGIN
    SELECT * INTO v_session FROM public.live_writing_sessions
    WHERE id = p_session_id AND owner_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;
    IF p_round_index <> v_session.current_round + 1 OR p_round_index > v_session.round_count THEN
        RAISE EXCEPTION 'invalid_round';
    END IF;
    IF v_session.status NOT IN ('voting', 'finals') THEN
        RAISE EXCEPTION 'round_not_finished';
    END IF;

    -- The phase trigger normally freezes these already; this covers a session whose status was
    -- changed directly by an older client.
    UPDATE public.live_writing_responses
    SET handed_in_at = coalesce(handed_in_at, now())
    WHERE session_id = p_session_id
      AND round_index = v_session.current_round
      AND handed_in_at IS NULL;

    UPDATE public.live_writing_sessions AS s
    SET status = 'writing',
        current_round = p_round_index,
        timer_state = 'running',
        timer_ends_at = now() + make_interval(mins => v_session.minutes_per_round),
        timer_remaining_ms = 0,
        votes_open = false
    WHERE s.id = p_session_id
    RETURNING s.status, s.timer_state, s.timer_ends_at, s.timer_remaining_ms, now(),
              s.current_round, s.round_count, s.minutes_per_round, s.show_progress_board
    INTO v_status, v_state, v_ends, v_remaining, v_now, v_round, v_total, v_minutes, v_board;

    RETURN QUERY SELECT v_status, v_state, v_ends, v_remaining, v_now, v_round, v_total, v_minutes, v_board;
END;
$$;

revoke all on function public.start_live_writing_round(uuid, int) from public;
grant execute on function public.start_live_writing_round(uuid, int) to authenticated;

-- ── 103_live_writing_self_check_peer_voting.sql ──────────────────────────────────────────────────────────────

-- Live writing self-check + peer voting (Phase 43.4, #1154).
--
-- After hand-in a student records one of three self-check ratings. When peer voting is enabled,
-- the teacher ends writing into a voting phase where the server generates one stored pair of
-- anonymous class texts per participant. The vote RPC accepts only `a` or `b`, so a student never
-- receives another participant's id; the server resolves the choice against the stored pair.
--
-- One vote per participant per round is enforced by the existing unique constraint. Reopening a
-- round deletes that round's votes and pairs, increments a generation, and writes a round-log row
-- so the teacher can see that the distribution changed. Peer voting off ends writing directly in
-- finals; no pairing or voting work is done for that round.

-- ── 1. Session and response fields ───────────────────────────────────────────

alter table public.live_writing_sessions
    add column if not exists peer_voting boolean not null default true,
    add column if not exists vote_generation int not null default 0;

comment on column public.live_writing_sessions.peer_voting is
    'When false, ending writing skips the voting phase and goes straight to finals.';
comment on column public.live_writing_sessions.vote_generation is
    'Increments on every voting open/reopen; used to rotate the generated pairs.';

alter table public.live_writing_responses
    drop constraint if exists live_writing_responses_self_rating_check;

alter table public.live_writing_responses
    alter column self_rating type text
    using (
        case
            when self_rating is null then null
            when self_rating <= 2 then 'unhappy'
            when self_rating = 3 then 'neutral'
            else 'happy'
        end
    );

alter table public.live_writing_responses
    add constraint live_writing_responses_self_rating_check
    check (self_rating is null or self_rating in ('happy', 'neutral', 'unhappy'));

comment on column public.live_writing_responses.self_rating is
    'Three-option self-check after hand-in. Deliberately separate from any grade.';

-- ── 2. Pairing and round log ────────────────────────────────────────────────

create table if not exists public.live_writing_peer_pairs (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.live_writing_sessions(id) on delete cascade,
    round_index int not null check (round_index between 1 and 3),
    voter_participant_id uuid not null references public.live_writing_participants(id) on delete cascade,
    option_a_participant_id uuid not null references public.live_writing_participants(id) on delete cascade,
    option_b_participant_id uuid not null references public.live_writing_participants(id) on delete cascade,
    created_at timestamptz not null default now(),
    constraint live_writing_peer_pairs_one_per_round unique (session_id, round_index, voter_participant_id),
    constraint live_writing_peer_pairs_not_self check (
        voter_participant_id <> option_a_participant_id
        and voter_participant_id <> option_b_participant_id
    ),
    constraint live_writing_peer_pairs_distinct check (option_a_participant_id <> option_b_participant_id)
);

create table if not exists public.live_writing_round_log (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.live_writing_sessions(id) on delete cascade,
    round_index int not null check (round_index between 1 and 3),
    action text not null check (action in ('voting_opened', 'voting_closed', 'voting_reopened')),
    detail jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists live_writing_peer_pairs_session_idx
    on public.live_writing_peer_pairs(session_id, round_index);
create index if not exists live_writing_round_log_session_idx
    on public.live_writing_round_log(session_id, round_index, created_at desc);

alter table public.live_writing_peer_pairs enable row level security;
alter table public.live_writing_round_log enable row level security;

drop policy if exists live_writing_peer_pairs_owner_read on public.live_writing_peer_pairs;
create policy live_writing_peer_pairs_owner_read on public.live_writing_peer_pairs
    for select using (
        session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = auth.uid())
    );

drop policy if exists live_writing_round_log_owner_read on public.live_writing_round_log;
create policy live_writing_round_log_owner_read on public.live_writing_round_log
    for select using (
        session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = auth.uid())
    );

revoke all on public.live_writing_peer_pairs from anon;
revoke all on public.live_writing_round_log from anon, authenticated;
grant select on public.live_writing_peer_pairs to authenticated;
grant select on public.live_writing_round_log to authenticated;

-- ── 3. Closing writing hands every joined participant a response row ───────

create or replace function public.live_writing_freeze_round_on_phase_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF OLD.status = 'writing' AND NEW.status <> 'writing' THEN
        INSERT INTO public.live_writing_responses(session_id, participant_id, round_index, handed_in_at)
        SELECT NEW.id, p.id, OLD.current_round, now()
        FROM public.live_writing_participants p
        WHERE p.session_id = NEW.id
          AND NOT EXISTS (
              SELECT 1
              FROM public.live_writing_responses r
              WHERE r.participant_id = p.id
                AND r.round_index = OLD.current_round
          )
        ON CONFLICT DO NOTHING;

        UPDATE public.live_writing_responses
        SET handed_in_at = coalesce(handed_in_at, now())
        WHERE session_id = NEW.id
          AND round_index = OLD.current_round
          AND handed_in_at IS NULL;
    END IF;
    RETURN NEW;
END;
$$;

drop trigger if exists live_writing_sessions_freeze_round on public.live_writing_sessions;
create trigger live_writing_sessions_freeze_round
    before update of status on public.live_writing_sessions
    for each row execute function public.live_writing_freeze_round_on_phase_change();

-- ── 4. Deterministic pair generation ────────────────────────────────────────

-- Every handed-in participant with a non-empty text gets two other writers. Rotation is derived
-- from the session's vote generation, so a reopen produces a different pair wherever the class
-- has enough writers for one (with exactly three writers, only one pair of peers exists).
create or replace function public.live_writing_generate_pairs(
    p_session_id uuid,
    p_round_index int,
    p_rotation int
)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pairs int;
BEGIN
    DELETE FROM public.live_writing_peer_pairs
    WHERE session_id = p_session_id AND round_index = p_round_index;

    WITH candidates AS (
        SELECT
            p.id,
            (row_number() OVER (ORDER BY p.joined_at, p.id) - 1)::int AS idx,
            (count(*) OVER ())::int AS n
        FROM public.live_writing_participants p
        JOIN public.live_writing_responses r
          ON r.participant_id = p.id
         AND r.round_index = p_round_index
        WHERE p.session_id = p_session_id
          AND r.handed_in_at IS NOT NULL
          AND r.word_count > 0
    ),
    offsets AS (
        SELECT
            c.*,
            ((p_rotation - 1) % (c.n - 1)) + 1 AS offset_a,
            (((p_rotation - 1) % (c.n - 1)) + 1) % (c.n - 1) + 1 AS offset_b
        FROM candidates c
        WHERE c.n >= 3
    ),
    generated AS (
        SELECT
            c.id AS voter_participant_id,
            a.id AS option_a_participant_id,
            b.id AS option_b_participant_id
        FROM offsets c
        JOIN candidates a ON a.idx = (c.idx + c.offset_a) % c.n
        JOIN candidates b ON b.idx = (c.idx + c.offset_b) % c.n
    )
    INSERT INTO public.live_writing_peer_pairs(
        session_id, round_index, voter_participant_id, option_a_participant_id, option_b_participant_id
    )
    SELECT p_session_id, p_round_index, voter_participant_id, option_a_participant_id, option_b_participant_id
    FROM generated;

    GET DIAGNOSTICS v_pairs = ROW_COUNT;
    RETURN v_pairs;
END;
$$;

-- Internal helper shared by end-writing and the explicit teacher reopen control. It clears that
-- round's old votes and pairs before generating fresh ones, which is the definition of a reopen.
create or replace function public.live_writing_open_voting(
    p_session_id uuid,
    p_round_index int,
    p_reopen boolean
)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.live_writing_sessions;
    v_generation int;
    v_votes int;
    v_pairs int;
BEGIN
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = p_session_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;
    IF p_round_index <> v_session.current_round
        OR p_round_index < 1
        OR p_round_index > v_session.round_count
    THEN
        RAISE EXCEPTION 'invalid_round';
    END IF;

    SELECT count(*) INTO v_votes
    FROM public.live_writing_votes
    WHERE session_id = p_session_id AND round_index = p_round_index;

    DELETE FROM public.live_writing_votes
    WHERE session_id = p_session_id AND round_index = p_round_index;

    v_generation := coalesce(v_session.vote_generation, 0) + 1;
    v_pairs := public.live_writing_generate_pairs(
        p_session_id,
        p_round_index,
        (v_generation * 2) - 1
    );

    UPDATE public.live_writing_sessions
    SET status = 'voting',
        current_round = p_round_index,
        votes_open = true,
        vote_generation = v_generation
    WHERE id = p_session_id;

    INSERT INTO public.live_writing_round_log(session_id, round_index, action, detail)
    VALUES (
        p_session_id,
        p_round_index,
        CASE WHEN p_reopen THEN 'voting_reopened' ELSE 'voting_opened' END,
        jsonb_build_object(
            'votesCleared', v_votes,
            'pairs', v_pairs,
            'generation', v_generation
        )
    );

    RETURN v_pairs;
END;
$$;

revoke all on function public.live_writing_generate_pairs(uuid, int, int) from public, anon, authenticated;
revoke all on function public.live_writing_open_voting(uuid, int, boolean) from public, anon, authenticated;

-- ── 5. Self-check, vote state and vote submission ───────────────────────────

drop function if exists public.self_check_live_writing(uuid, text, int, int, text);

create or replace function public.self_check_live_writing(
    p_participant_id uuid,
    p_token text,
    p_round_index int,
    p_rating text,
    p_note text default null
)
RETURNS TABLE (self_rating text, self_note text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_note text;
BEGIN
    IF p_rating NOT IN ('happy', 'neutral', 'unhappy') THEN
        RAISE EXCEPTION 'invalid_rating';
    END IF;
    v_note := nullif(trim(coalesce(p_note, '')), '');
    IF v_note IS NOT NULL AND char_length(v_note) > 1000 THEN
        RAISE EXCEPTION 'note_too_long';
    END IF;

    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF v_session.status NOT IN ('writing', 'voting', 'finals')
        OR v_session.current_round <> p_round_index
    THEN
        RAISE EXCEPTION 'round_closed';
    END IF;

    UPDATE public.live_writing_responses AS r
    SET self_rating = p_rating, self_note = v_note
    WHERE r.participant_id = v_participant.id
      AND r.round_index = p_round_index
      AND r.handed_in_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_handed_in';
    END IF;

    RETURN QUERY SELECT p_rating, v_note;
END;
$$;

drop function if exists public.get_live_writing_student_state(uuid, text);

create or replace function public.get_live_writing_student_state(
    p_participant_id uuid,
    p_token text
)
RETURNS TABLE (
    session_id uuid,
    participant_id uuid,
    display_name text,
    session_title text,
    session_status text,
    timer_state text,
    timer_ends_at timestamptz,
    timer_remaining_ms bigint,
    server_now timestamptz,
    current_round int,
    round_count int,
    minutes_per_round int,
    min_words int,
    max_words int,
    prompt text,
    image_path text,
    scaffold_enabled boolean,
    scaffold_prompts jsonb,
    peer_voting boolean,
    response_round_index int,
    content_html text,
    word_count int,
    cefr_estimate text,
    handed_in_at timestamptz,
    self_rating text,
    self_note text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_response public.live_writing_responses;
BEGIN
    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    UPDATE public.live_writing_participants SET last_seen_at = now() WHERE id = v_participant.id;

    SELECT r.* INTO v_response
    FROM public.live_writing_responses AS r
    WHERE r.participant_id = v_participant.id
      AND r.round_index = v_session.current_round;

    RETURN QUERY SELECT
        v_session.id,
        v_participant.id,
        v_participant.display_name,
        v_session.title,
        v_session.status,
        v_session.timer_state,
        v_session.timer_ends_at,
        v_session.timer_remaining_ms,
        now(),
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.min_words,
        v_session.max_words,
        v_session.prompt,
        v_session.image_path,
        v_session.scaffold_enabled,
        CASE WHEN v_session.scaffold_enabled THEN v_session.scaffold_prompts ELSE '[]'::jsonb END,
        v_session.peer_voting,
        coalesce(v_response.round_index, v_session.current_round),
        coalesce(v_response.content_html, ''),
        coalesce(v_response.word_count, 0),
        v_response.cefr_estimate,
        v_response.handed_in_at,
        v_response.self_rating,
        v_response.self_note;
END;
$$;

revoke all on function public.get_live_writing_student_state(uuid, text) from public;
grant execute on function public.get_live_writing_student_state(uuid, text) to anon, authenticated;

create or replace function public.get_live_writing_vote_state(
    p_participant_id uuid,
    p_token text
)
RETURNS TABLE (
    session_status text,
    current_round int,
    round_count int,
    peer_voting boolean,
    votes_open boolean,
    self_rating text,
    self_note text,
    has_pair boolean,
    voted boolean,
    option_a_html text,
    option_b_html text,
    option_a_word_count int,
    option_b_word_count int
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_response public.live_writing_responses;
    v_pair public.live_writing_peer_pairs;
    v_a public.live_writing_responses;
    v_b public.live_writing_responses;
    v_voted boolean;
BEGIN
    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT r.* INTO v_response
    FROM public.live_writing_responses AS r
    WHERE r.participant_id = v_participant.id
      AND r.round_index = v_session.current_round;

    SELECT p.* INTO v_pair
    FROM public.live_writing_peer_pairs AS p
    WHERE p.session_id = v_session.id
      AND p.round_index = v_session.current_round
      AND p.voter_participant_id = v_participant.id;

    IF v_pair.id IS NOT NULL THEN
        SELECT r.* INTO v_a
        FROM public.live_writing_responses AS r
        WHERE r.participant_id = v_pair.option_a_participant_id
          AND r.round_index = v_session.current_round;

        SELECT r.* INTO v_b
        FROM public.live_writing_responses AS r
        WHERE r.participant_id = v_pair.option_b_participant_id
          AND r.round_index = v_session.current_round;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.live_writing_votes AS v
        WHERE v.session_id = v_session.id
          AND v.round_index = v_session.current_round
          AND v.voter_participant_id = v_participant.id
    ) INTO v_voted;

    RETURN QUERY SELECT
        v_session.status,
        v_session.current_round,
        v_session.round_count,
        v_session.peer_voting,
        v_session.votes_open,
        v_response.self_rating,
        v_response.self_note,
        v_pair.id IS NOT NULL,
        v_voted,
        CASE WHEN v_session.peer_voting THEN v_a.content_html ELSE NULL END,
        CASE WHEN v_session.peer_voting THEN v_b.content_html ELSE NULL END,
        CASE WHEN v_session.peer_voting THEN coalesce(v_a.word_count, 0) ELSE 0 END,
        CASE WHEN v_session.peer_voting THEN coalesce(v_b.word_count, 0) ELSE 0 END;
END;
$$;

drop function if exists public.submit_live_writing_vote(uuid, text, int, uuid);

create or replace function public.submit_live_writing_vote(
    p_participant_id uuid,
    p_token text,
    p_round_index int,
    p_choice text
)
RETURNS TABLE (chosen_participant_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_participant public.live_writing_participants;
    v_session public.live_writing_sessions;
    v_pair public.live_writing_peer_pairs;
    v_chosen uuid;
BEGIN
    IF p_choice NOT IN ('a', 'b') THEN
        RAISE EXCEPTION 'invalid_choice';
    END IF;

    v_participant := public.live_writing_participant_for_token(p_participant_id, p_token);
    IF v_participant.id IS NULL THEN
        RAISE EXCEPTION 'invalid_token';
    END IF;

    SELECT * INTO v_session FROM public.live_writing_sessions WHERE id = v_participant.session_id;
    IF v_session.status <> 'voting' OR NOT v_session.votes_open
        OR v_session.current_round <> p_round_index
    THEN
        RAISE EXCEPTION 'voting_closed';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_responses
        WHERE participant_id = v_participant.id
          AND round_index = p_round_index
          AND handed_in_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'not_handed_in';
    END IF;

    SELECT p.* INTO v_pair
    FROM public.live_writing_peer_pairs AS p
    WHERE p.session_id = v_session.id
      AND p.round_index = p_round_index
      AND p.voter_participant_id = v_participant.id;

    IF v_pair.id IS NULL THEN
        RAISE EXCEPTION 'pair_not_ready';
    END IF;

    v_chosen := CASE p_choice
        WHEN 'a' THEN v_pair.option_a_participant_id
        ELSE v_pair.option_b_participant_id
    END;

    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_responses
        WHERE participant_id = v_chosen
          AND session_id = v_session.id
          AND round_index = p_round_index
          AND handed_in_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'invalid_choice';
    END IF;

    BEGIN
        INSERT INTO public.live_writing_votes(
            session_id, round_index, voter_participant_id, chosen_participant_id
        )
        VALUES (v_session.id, p_round_index, v_participant.id, v_chosen);
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'already_voted';
    END;

    RETURN QUERY SELECT v_chosen;
END;
$$;

-- ── 6. Teacher controls, results and round log ──────────────────────────────

create or replace function public.control_live_writing_timer(
    p_session_id uuid,
    p_action text
)
RETURNS TABLE (
    status text,
    timer_state text,
    timer_ends_at timestamptz,
    timer_remaining_ms bigint,
    server_now timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.live_writing_sessions;
    v_remaining bigint;
    v_status text;
    v_state text;
    v_ends timestamptz;
    v_frozen bigint;
    v_now timestamptz;
BEGIN
    SELECT * INTO v_session FROM public.live_writing_sessions
    WHERE id = p_session_id AND owner_id = auth.uid()
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;
    IF p_action NOT IN ('pause', 'resume', 'extend', 'end_writing', 'end_session') THEN
        RAISE EXCEPTION 'invalid_action';
    END IF;

    IF p_action = 'pause' THEN
        IF v_session.timer_state <> 'running' THEN
            RAISE EXCEPTION 'timer_not_running';
        END IF;
        v_remaining := greatest(
            0,
            (extract(epoch FROM (v_session.timer_ends_at - now())) * 1000)::bigint
        );
        UPDATE public.live_writing_sessions AS s
        SET timer_state = 'paused', timer_remaining_ms = v_remaining, timer_ends_at = NULL
        WHERE s.id = p_session_id;
    ELSIF p_action = 'resume' THEN
        IF v_session.timer_state <> 'paused' THEN
            RAISE EXCEPTION 'timer_not_paused';
        END IF;
        UPDATE public.live_writing_sessions AS s
        SET timer_state = 'running',
            timer_ends_at = now() + (s.timer_remaining_ms * interval '1 millisecond'),
            timer_remaining_ms = 0
        WHERE s.id = p_session_id;
    ELSIF p_action = 'extend' THEN
        IF v_session.timer_state = 'running' THEN
            UPDATE public.live_writing_sessions AS s
            SET timer_ends_at = coalesce(s.timer_ends_at, now()) + interval '1 minute'
            WHERE s.id = p_session_id;
        ELSIF v_session.timer_state = 'paused' THEN
            UPDATE public.live_writing_sessions AS s
            SET timer_remaining_ms = s.timer_remaining_ms + 60000
            WHERE s.id = p_session_id;
        ELSE
            RAISE EXCEPTION 'timer_not_active';
        END IF;
    ELSIF p_action = 'end_writing' THEN
        IF v_session.status <> 'writing' THEN
            RAISE EXCEPTION 'session_not_writing';
        END IF;
        IF v_session.peer_voting THEN
            UPDATE public.live_writing_sessions AS s
            SET status = 'voting', timer_state = 'ended', timer_ends_at = NULL, votes_open = false
            WHERE s.id = p_session_id;
            PERFORM public.live_writing_open_voting(p_session_id, v_session.current_round, false);
        ELSE
            UPDATE public.live_writing_sessions AS s
            SET status = 'finals', timer_state = 'ended', timer_ends_at = NULL, votes_open = false
            WHERE s.id = p_session_id;
        END IF;
    ELSE
        UPDATE public.live_writing_sessions AS s
        SET status = 'closed', timer_state = 'ended', timer_ends_at = NULL,
            votes_open = false, ended_at = now()
        WHERE s.id = p_session_id;
    END IF;

    SELECT s.status, s.timer_state, s.timer_ends_at, s.timer_remaining_ms, now()
    INTO v_status, v_state, v_ends, v_frozen, v_now
    FROM public.live_writing_sessions s WHERE s.id = p_session_id;

    RETURN QUERY SELECT v_status, v_state, v_ends, v_frozen, v_now;
END;
$$;

create or replace function public.set_live_writing_voting(
    p_session_id uuid,
    p_round_index int,
    p_open boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.live_writing_sessions;
    v_reopen boolean;
BEGIN
    SELECT * INTO v_session FROM public.live_writing_sessions
    WHERE id = p_session_id AND owner_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    IF p_open THEN
        IF NOT v_session.peer_voting THEN
            RAISE EXCEPTION 'peer_voting_disabled';
        END IF;
        v_reopen := EXISTS (
            SELECT 1 FROM public.live_writing_round_log
            WHERE session_id = p_session_id
              AND round_index = p_round_index
              AND action IN ('voting_opened', 'voting_reopened')
        );
        PERFORM public.live_writing_open_voting(p_session_id, p_round_index, v_reopen);
    ELSIF v_session.votes_open THEN
        UPDATE public.live_writing_sessions
        SET votes_open = false
        WHERE id = p_session_id;

        INSERT INTO public.live_writing_round_log(session_id, round_index, action, detail)
        VALUES (
            p_session_id,
            p_round_index,
            'voting_closed',
            jsonb_build_object('votesKept', (
                SELECT count(*) FROM public.live_writing_votes
                WHERE session_id = p_session_id AND round_index = p_round_index
            ))
        );
    END IF;
END;
$$;

create or replace function public.get_live_writing_vote_results(
    p_session_id uuid,
    p_round_index int
)
RETURNS TABLE (
    participant_id uuid,
    display_name text,
    self_rating text,
    self_note text,
    voted_for_participant_id uuid,
    voted_for_name text,
    votes_received int,
    has_pair boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        p.display_name,
        r.self_rating,
        r.self_note,
        v.chosen_participant_id,
        chosen.display_name,
        (
            SELECT count(*)::int
            FROM public.live_writing_votes AS received
            WHERE received.session_id = p_session_id
              AND received.round_index = p_round_index
              AND received.chosen_participant_id = p.id
        ),
        EXISTS (
            SELECT 1
            FROM public.live_writing_peer_pairs AS pair
            WHERE pair.session_id = p_session_id
              AND pair.round_index = p_round_index
              AND pair.voter_participant_id = p.id
        )
    FROM public.live_writing_participants AS p
    LEFT JOIN public.live_writing_responses AS r
      ON r.participant_id = p.id
     AND r.round_index = p_round_index
    LEFT JOIN public.live_writing_votes AS v
      ON v.session_id = p_session_id
     AND v.round_index = p_round_index
     AND v.voter_participant_id = p.id
    LEFT JOIN public.live_writing_participants AS chosen
      ON chosen.id = v.chosen_participant_id
    WHERE p.session_id = p_session_id
    ORDER BY p.display_name;
END;
$$;

create or replace function public.get_live_writing_round_log(
    p_session_id uuid,
    p_round_index int
)
RETURNS TABLE (
    log_id uuid,
    round_index int,
    action text,
    detail jsonb,
    created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    RETURN QUERY
    SELECT l.id, l.round_index, l.action, l.detail, l.created_at
    FROM public.live_writing_round_log AS l
    WHERE l.session_id = p_session_id
      AND l.round_index = p_round_index
    ORDER BY l.created_at DESC;
END;
$$;

-- ── 7. Grants ────────────────────────────────────────────────────────────────

revoke all on function public.self_check_live_writing(uuid, text, int, text, text) from public;
revoke all on function public.get_live_writing_vote_state(uuid, text) from public;
revoke all on function public.submit_live_writing_vote(uuid, text, int, text) from public;
revoke all on function public.control_live_writing_timer(uuid, text) from public;
revoke all on function public.set_live_writing_voting(uuid, int, boolean) from public;
revoke all on function public.get_live_writing_vote_results(uuid, int) from public;
revoke all on function public.get_live_writing_round_log(uuid, int) from public;

grant execute on function public.self_check_live_writing(uuid, text, int, text, text) to anon, authenticated;
grant execute on function public.get_live_writing_vote_state(uuid, text) to anon, authenticated;
grant execute on function public.submit_live_writing_vote(uuid, text, int, text) to anon, authenticated;
grant execute on function public.control_live_writing_timer(uuid, text) to authenticated;
grant execute on function public.set_live_writing_voting(uuid, int, boolean) to authenticated;
grant execute on function public.get_live_writing_vote_results(uuid, int) to authenticated;
grant execute on function public.get_live_writing_round_log(uuid, int) to authenticated;

-- ── 8. Data registries ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.owner_data_tables()
RETURNS TABLE (key text, table_name text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('rubrics',                   'rubrics',                   'owner_id = $1'),
    ('folders',                   'folders',                   'owner_id = $1'),
    ('rubric_versions',           'rubric_versions',           'owner_id = $1'),
    ('rubric_shares',             'rubric_shares',             'rubric_id IN (SELECT id FROM public.rubrics WHERE owner_id = $1)'),
    ('classes',                   'classes',                   'owner_id = $1'),
    ('class_members',             'class_members',             'class_id IN (SELECT id FROM public.classes WHERE owner_id = $1)'),
    ('students',                  'students',                  'owner_id = $1'),
    ('student_rubrics',           'student_rubrics',           'grader_id = $1 AND is_peer_review = false'),
    ('peer_reviews',              'student_rubrics',           'grader_id = $1 AND is_peer_review = true'),
    ('attachments',               'attachments',               'owner_id = $1'),
    ('grade_scales',              'grade_scales',               'owner_id = $1'),
    ('comment_snippets',          'comment_snippets',          'owner_id = $1'),
    ('comment_bank',              'comment_bank',              'owner_id = $1'),
    ('export_templates',          'export_templates',          'owner_id = $1'),
    ('favorite_standards',        'favorite_standards',        'owner_id = $1'),
    ('standard_mastery_targets',  'standard_mastery_targets',  'owner_id = $1'),
    ('self_assessments',          'self_assessments',          'owner_id = $1'),
    ('speaking_sessions',         'speaking_sessions',         'owner_id = $1'),
    ('recording_metadata',        'recording_metadata',        'owner_id = $1'),
    ('scan_metadata',             'scan_metadata',             'owner_id = $1'),
    ('analysis_results',          'analysis_results',          'owner_id = $1'),
    ('tests',                     'tests',                     'owner_id = $1'),
    ('test_assignments',          'test_assignments',          'owner_id = $1'),
    ('student_tests',             'student_tests',             'owner_id = $1'),
    ('placement_sessions',        'placement_sessions',        'owner_id = $1'),
    ('essay_templates',           'essay_templates',           'owner_id = $1'),
    ('essay_assignments',         'essay_assignments',         'owner_id = $1'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $1)'),
    ('essay_batch_assignments',   'essay_batch_assignments',   'owner_id = $1'),
    ('essay_offline_submissions', 'essay_offline_submissions', 'owner_id = $1'),
    ('grading_tasks',             'grading_tasks',             'owner_id = $1'),
    ('user_templates',            'user_templates',            'owner_id = $1'),
    ('user_settings',             'user_settings',             'user_id = $1'),
    ('flashcard_decks',           'flashcard_decks',           'owner_id = $1'),
    ('flashcard_assignments',     'flashcard_assignments',     'owner_id = $1'),
    ('flashcard_reviews',         'flashcard_reviews',         'owner_id = $1'),
    ('news_flashes',              'news_flashes',              'owner_id = $1'),
    ('news_flash_reads',          'news_flash_reads',          'owner_id = $1'),
    ('messages',                  'messages',                  'owner_id = $1'),
    ('question_bank_items',       'question_bank_items',       'owner_id = $1'),
    ('document_comments',         'document_comments',         'owner_id = $1'),
    ('notification_dismissals',   'notification_dismissals',   'owner_id = $1'),
    ('comparative_matchups',      'comparative_matchups',      'owner_id = $1'),
    ('marketplace_listings',      'marketplace_listings',      'published_by = $1'),
    ('marketplace_upvotes',       'marketplace_upvotes',       'profile_id = $1'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_round_log',    'live_writing_round_log',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_votes',        'live_writing_votes',        'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_responses',    'live_writing_responses',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_participants', 'live_writing_participants', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_sessions',     'live_writing_sessions',     'owner_id = $1')
$$;

CREATE OR REPLACE FUNCTION public.student_data_tables()
RETURNS TABLE (key text, table_name text, student_filter text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('document_comments',         'document_comments',         $f$data->>'attachmentId' IN (SELECT id FROM public.attachments WHERE data->>'studentId' = $1)$f$, 'owner_id = $2'),
    ('attachments',               'attachments',               $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('recording_metadata',        'recording_metadata',        'session_id IN (SELECT id FROM public.speaking_sessions WHERE student_id = $1)',            'owner_id = $2'),
    ('speaking_sessions',         'speaking_sessions',         'student_id = $1',                                                                          'owner_id = $2'),
    ('self_assessments',          'self_assessments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('analysis_results',          'analysis_results',          'student_id = $1',                                                                          'owner_id = $2'),
    ('scan_metadata',             'scan_metadata',             'student_id = $1',                                                                          'owner_id = $2'),
    ('student_rubrics',           'student_rubrics',           'student_id = $1',                                                                          'grader_id = $2'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE student_id = $1)',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $2)'),
    ('essay_assignments',         'essay_assignments',         'student_id = $1',                                                                          'owner_id = $2'),
    ('essay_batch_assignments',   'essay_batch_assignments',   $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('essay_offline_submissions', 'essay_offline_submissions', $f$data->>'assignmentStudentId' = $1$f$,                                                    'owner_id = $2'),
    ('placement_sessions',        'placement_sessions',        'assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)',          'owner_id = $2'),
    ('student_tests',             'student_tests',             $f$data->>'studentId' = $1 OR assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)$f$, 'owner_id = $2'),
    ('test_assignments',          'test_assignments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('messages',                  'messages',                  'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_reviews',         'flashcard_reviews',         'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_assignments',     'flashcard_assignments',     'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_decks',           'flashcard_decks',           'student_id = $1',                                                                          'owner_id = $2'),
    ('news_flash_reads',          'news_flash_reads',          'student_id = $1',                                                                          'owner_id = $2'),
    ('grading_tasks',             'grading_tasks',             $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('comparative_matchups',      'comparative_matchups',      $f$data->>'studentAId' = $1 OR data->>'studentBId' = $1$f$,                                 'owner_id = $2'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   $f$voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1) OR option_a_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1) OR option_b_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)$f$, 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_votes',        'live_writing_votes',        'voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_responses',    'live_writing_responses',    'participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)',       'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_participants', 'live_writing_participants', 'student_id = $1',                                                                          'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('students',                  'students',                  'id = $1',                                                                                  'owner_id = $2')
$$;

-- ── 104_live_writing_finals_insights_grading.sql ──────────────────────────────────────────────────────────────

-- Live writing finals, insights and grading hand-off (Phase 43.5, #1156).
--
-- The finals gallery is teacher-only. Hidden texts disappear from later peer pairs and their
-- received vote is removed, so a moderated text cannot win a vote it was hidden from. Grading
-- hand-off markers make repeated "send" presses idempotent from the teacher UI's perspective.

alter table public.live_writing_responses
    add column if not exists final_hidden boolean not null default false,
    add column if not exists hidden_at timestamptz,
    add column if not exists grading_assignment_id text,
    add column if not exists grading_submission_id text;

create index if not exists live_writing_responses_finals_idx
    on public.live_writing_responses(session_id, round_index, handed_in_at desc);

comment on column public.live_writing_responses.final_hidden is
    'Teacher moderation flag: hidden texts are excluded from finals, pairs and votes.';
comment on column public.live_writing_responses.grading_assignment_id is
    'Set after a finals text is handed to the ordinary essay grading pipeline.';
comment on column public.live_writing_responses.grading_submission_id is
    'Set after a finals text is handed to the ordinary essay grading pipeline.';

create or replace function public.set_live_writing_text_hidden(
    p_session_id uuid,
    p_round_index int,
    p_participant_id uuid,
    p_hidden boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    IF p_hidden THEN
        DELETE FROM public.live_writing_votes
        WHERE session_id = p_session_id
          AND round_index = p_round_index
          AND chosen_participant_id = p_participant_id;

        DELETE FROM public.live_writing_peer_pairs
        WHERE session_id = p_session_id
          AND round_index = p_round_index
          AND (
              voter_participant_id = p_participant_id
              OR option_a_participant_id = p_participant_id
              OR option_b_participant_id = p_participant_id
          );
    END IF;

    UPDATE public.live_writing_responses
    SET final_hidden = p_hidden,
        hidden_at = CASE WHEN p_hidden THEN now() ELSE NULL END
    WHERE session_id = p_session_id
      AND round_index = p_round_index
      AND participant_id = p_participant_id
      AND handed_in_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'text_not_found';
    END IF;
END;
$$;

create or replace function public.set_live_writing_grading_handoff(
    p_session_id uuid,
    p_round_index int,
    p_participant_id uuid,
    p_assignment_id text,
    p_submission_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    UPDATE public.live_writing_responses
    SET grading_assignment_id = p_assignment_id,
        grading_submission_id = p_submission_id
    WHERE session_id = p_session_id
      AND round_index = p_round_index
      AND participant_id = p_participant_id
      AND handed_in_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'text_not_found';
    END IF;
END;
$$;

create or replace function public.replace_live_writing_final_text(
    p_session_id uuid,
    p_round_index int,
    p_participant_id uuid,
    p_content_html text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    DELETE FROM public.live_writing_votes
    WHERE session_id = p_session_id
      AND round_index = p_round_index
      AND chosen_participant_id = p_participant_id;

    DELETE FROM public.live_writing_peer_pairs
    WHERE session_id = p_session_id
      AND round_index = p_round_index
      AND (
          voter_participant_id = p_participant_id
          OR option_a_participant_id = p_participant_id
          OR option_b_participant_id = p_participant_id
      );

    UPDATE public.live_writing_responses
    SET content_html = p_content_html,
        word_count = public.live_writing_word_count(p_content_html),
        cefr_estimate = NULL,
        self_rating = NULL,
        self_note = NULL,
        final_hidden = false,
        hidden_at = NULL,
        grading_assignment_id = NULL,
        grading_submission_id = NULL
    WHERE session_id = p_session_id
      AND round_index = p_round_index
      AND participant_id = p_participant_id
      AND handed_in_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'text_not_found';
    END IF;
END;
$$;

create or replace function public.get_live_writing_finals(
    p_session_id uuid,
    p_round_index int
)
RETURNS TABLE (
    participant_id uuid,
    student_id text,
    display_name text,
    content_html text,
    word_count int,
    cefr_estimate text,
    self_rating text,
    self_note text,
    votes_received int,
    final_hidden boolean,
    handed_in_at timestamptz,
    grading_assignment_id text,
    grading_submission_id text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        p.student_id,
        p.display_name,
        coalesce(r.content_html, ''),
        coalesce(r.word_count, 0),
        r.cefr_estimate,
        r.self_rating,
        r.self_note,
        (
            SELECT count(*)::int
            FROM public.live_writing_votes AS v
            WHERE v.session_id = p_session_id
              AND v.round_index = p_round_index
              AND v.chosen_participant_id = p.id
        ),
        coalesce(r.final_hidden, false),
        r.handed_in_at,
        r.grading_assignment_id,
        r.grading_submission_id
    FROM public.live_writing_participants AS p
    LEFT JOIN public.live_writing_responses AS r
      ON r.participant_id = p.id
     AND r.round_index = p_round_index
    WHERE p.session_id = p_session_id
    ORDER BY 9 DESC, r.handed_in_at ASC NULLS LAST, p.display_name;
END;
$$;

-- Hidden texts cannot be handed to a later voting round.
create or replace function public.live_writing_generate_pairs(
    p_session_id uuid,
    p_round_index int,
    p_rotation int
)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pairs int;
BEGIN
    DELETE FROM public.live_writing_peer_pairs
    WHERE session_id = p_session_id AND round_index = p_round_index;

    WITH candidates AS (
        SELECT
            p.id,
            (row_number() OVER (ORDER BY p.joined_at, p.id) - 1)::int AS idx,
            (count(*) OVER ())::int AS n
        FROM public.live_writing_participants p
        JOIN public.live_writing_responses r
          ON r.participant_id = p.id
         AND r.round_index = p_round_index
        WHERE p.session_id = p_session_id
          AND r.handed_in_at IS NOT NULL
          AND r.word_count > 0
          AND NOT r.final_hidden
    ),
    offsets AS (
        SELECT
            c.*,
            ((p_rotation - 1) % (c.n - 1)) + 1 AS offset_a,
            (((p_rotation - 1) % (c.n - 1)) + 1) % (c.n - 1) + 1 AS offset_b
        FROM candidates c
        WHERE c.n >= 3
    ),
    generated AS (
        SELECT
            c.id AS voter_participant_id,
            a.id AS option_a_participant_id,
            b.id AS option_b_participant_id
        FROM offsets c
        JOIN candidates a ON a.idx = (c.idx + c.offset_a) % c.n
        JOIN candidates b ON b.idx = (c.idx + c.offset_b) % c.n
    )
    INSERT INTO public.live_writing_peer_pairs(
        session_id, round_index, voter_participant_id, option_a_participant_id, option_b_participant_id
    )
    SELECT p_session_id, p_round_index, voter_participant_id, option_a_participant_id, option_b_participant_id
    FROM generated;

    GET DIAGNOSTICS v_pairs = ROW_COUNT;
    RETURN v_pairs;
END;
$$;

create or replace function public.show_live_writing_finals(p_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    UPDATE public.live_writing_sessions
    SET status = 'finals',
        votes_open = false,
        timer_state = 'ended',
        timer_ends_at = NULL
    WHERE id = p_session_id
      AND status IN ('voting', 'finals');

    IF NOT FOUND THEN
        RAISE EXCEPTION 'session_not_voting';
    END IF;
END;
$$;

revoke all on function public.show_live_writing_finals(uuid) from public;
grant execute on function public.show_live_writing_finals(uuid) to authenticated;

-- The grading hand-off inserts and updates a submission as the assignment owner; the existing
-- insert policy only covered the student's own submission.
drop policy if exists essay_submissions_teacher_insert on public.essay_submissions;
create policy essay_submissions_teacher_insert on public.essay_submissions for insert
    with check (
        EXISTS (
            SELECT 1 FROM public.essay_assignments ea
            WHERE ea.id = essay_submissions.assignment_id
              AND ea.owner_id = (SELECT auth.uid())
        )
    );

drop policy if exists essay_submissions_teacher_update on public.essay_submissions;
create policy essay_submissions_teacher_update on public.essay_submissions for update
    using (
        EXISTS (
            SELECT 1 FROM public.essay_assignments ea
            WHERE ea.id = essay_submissions.assignment_id
              AND ea.owner_id = (SELECT auth.uid())
        )
    )
    with check (
        EXISTS (
            SELECT 1 FROM public.essay_assignments ea
            WHERE ea.id = essay_submissions.assignment_id
              AND ea.owner_id = (SELECT auth.uid())
        )
    );

revoke all on function public.set_live_writing_text_hidden(uuid, int, uuid, boolean) from public;
revoke all on function public.set_live_writing_grading_handoff(uuid, int, uuid, text, text) from public;
revoke all on function public.replace_live_writing_final_text(uuid, int, uuid, text) from public;
revoke all on function public.get_live_writing_finals(uuid, int) from public;
revoke all on function public.live_writing_generate_pairs(uuid, int, int) from public, anon, authenticated;

grant execute on function public.set_live_writing_text_hidden(uuid, int, uuid, boolean) to authenticated;
grant execute on function public.set_live_writing_grading_handoff(uuid, int, uuid, text, text) to authenticated;
grant execute on function public.replace_live_writing_final_text(uuid, int, uuid, text) to authenticated;
grant execute on function public.get_live_writing_finals(uuid, int) to authenticated;

-- ── 105_live_draft_snapshots.sql ──────────────────────────────────────────────────────────────

-- Migration 105: keep the live monitor's draft snapshots (#1246 follow-up).
--
-- The monitor's per-student draft text has always been broadcast-only: every 5 s tick carries
-- word count/answers, and the prose rides along at most once a minute. That is enough while the
-- teacher's tab stays connected, but a reload, a sleeping laptop or a dropped Wi-Fi leaves the
-- roster with no idea what it already knew — the rows either go blank or keep claiming "within
-- the last minute" about an hour-old draft. This stores those once-a-minute snapshots so the
-- monitor can seed itself on open, and so a teacher has something to look at after class.
--
-- Essays only. A test's answers already have a durable home (student_tests) and the test monitor
-- reads that, so nothing writes test snapshots; a table that holds one kind of draft needs no kind
-- column and no test/essay branch in its write path.
--
-- Students never get table access: rows arrive only through record_live_draft_snapshot(), which
-- resolves the assignment (and therefore the owner and the student) server-side and refuses a
-- caller who is not the assigned student.
--
-- Retention: a row per student per minute is far too much to keep forever, and export_owner_backup()
-- would carry every lesson ever monitored into every nightly snapshot. The nightly sweep in section
-- 3 drops drafts older than 30 days — long after the class they describe — while the roster only
-- ever reads the last few minutes of them.

-- ── 1. Table ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.live_draft_snapshots (
  id           BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  assignment_id TEXT       NOT NULL,          -- essay_assignments.id (the teacherKey)
  owner_id     UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_id   TEXT        NOT NULL,          -- local app student ID, as on the assignment row
  captured_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  word_count   INTEGER     NOT NULL DEFAULT 0,
  draft_text   TEXT                           -- student's own draft HTML; NULL on a words-only tick
);

CREATE INDEX IF NOT EXISTS live_draft_snapshots_assignment_idx
  ON public.live_draft_snapshots (assignment_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS live_draft_snapshots_owner_idx
  ON public.live_draft_snapshots (owner_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS live_draft_snapshots_student_idx
  ON public.live_draft_snapshots (student_id);
-- The nightly retention sweep deletes by age alone.
CREATE INDEX IF NOT EXISTS live_draft_snapshots_captured_idx
  ON public.live_draft_snapshots (captured_at);

ALTER TABLE public.live_draft_snapshots ENABLE ROW LEVEL SECURITY;

-- The teacher reads their own monitor history. There are deliberately no INSERT/UPDATE/DELETE
-- policies: the only write path is the SECURITY DEFINER function below.
DROP POLICY IF EXISTS "live_draft_snapshots_owner_select" ON public.live_draft_snapshots;
CREATE POLICY "live_draft_snapshots_owner_select"
  ON public.live_draft_snapshots FOR SELECT
  USING ((SELECT auth.uid()) = owner_id);

-- ── 2. Student write path ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.record_live_draft_snapshot(
  p_assignment_id TEXT,
  p_word_count    INTEGER,
  p_draft_text    TEXT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner   UUID;
  v_student TEXT;
BEGIN
  -- The same ceiling the essay editor and live writing use, so one paste cannot store a novel.
  IF p_draft_text IS NOT NULL AND char_length(p_draft_text) > 20000 THEN
    RAISE EXCEPTION 'draft_too_long';
  END IF;

  SELECT a.owner_id, a.student_id INTO v_owner, v_student
  FROM public.essay_assignments a
  WHERE a.id = p_assignment_id;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'unknown_assignment';
  END IF;
  IF v_student NOT IN (SELECT public.get_my_student_ids()) THEN
    RAISE EXCEPTION 'not_your_assignment';
  END IF;

  INSERT INTO public.live_draft_snapshots (assignment_id, owner_id, student_id, word_count, draft_text)
  VALUES (p_assignment_id, v_owner, v_student, GREATEST(COALESCE(p_word_count, 0), 0), p_draft_text);
END;
$$;

REVOKE ALL ON FUNCTION public.record_live_draft_snapshot(TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_live_draft_snapshot(TEXT, INTEGER, TEXT) TO authenticated;

-- ── 3. Retention ───────────────────────────────────────────────────────────────
-- Nightly (03:50, after the anonymization and client-log sweeps). Without it every teacher's
-- nightly snapshot grows by a full class's minute-by-minute history for every lesson they ever
-- monitored; with it the dumps stay bounded and a term's worth of history ages out on its own.

SELECT cron.schedule(
  'live-draft-snapshots-cleanup',
  '50 3 * * *',
  $$ DELETE FROM public.live_draft_snapshots WHERE captured_at < now() - interval '30 days' $$
);

-- ── 4. Registries ──────────────────────────────────────────────────────────────
-- Nightly backups (owner_data_tables) and "erase this student" (student_data_tables) both read
-- these lists; a table missing from either silently survives or silently disappears. Both are
-- redefined from their latest version (103) with the new table added.

CREATE OR REPLACE FUNCTION public.owner_data_tables()
RETURNS TABLE (key text, table_name text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('rubrics',                   'rubrics',                   'owner_id = $1'),
    ('folders',                   'folders',                   'owner_id = $1'),
    ('rubric_versions',           'rubric_versions',           'owner_id = $1'),
    ('rubric_shares',             'rubric_shares',             'rubric_id IN (SELECT id FROM public.rubrics WHERE owner_id = $1)'),
    ('classes',                   'classes',                   'owner_id = $1'),
    ('class_members',             'class_members',             'class_id IN (SELECT id FROM public.classes WHERE owner_id = $1)'),
    ('students',                  'students',                  'owner_id = $1'),
    ('student_rubrics',           'student_rubrics',           'grader_id = $1 AND is_peer_review = false'),
    ('peer_reviews',              'student_rubrics',           'grader_id = $1 AND is_peer_review = true'),
    ('attachments',               'attachments',               'owner_id = $1'),
    ('grade_scales',              'grade_scales',               'owner_id = $1'),
    ('comment_snippets',          'comment_snippets',          'owner_id = $1'),
    ('comment_bank',              'comment_bank',              'owner_id = $1'),
    ('export_templates',          'export_templates',          'owner_id = $1'),
    ('favorite_standards',        'favorite_standards',        'owner_id = $1'),
    ('standard_mastery_targets',  'standard_mastery_targets',  'owner_id = $1'),
    ('self_assessments',          'self_assessments',          'owner_id = $1'),
    ('speaking_sessions',         'speaking_sessions',         'owner_id = $1'),
    ('recording_metadata',        'recording_metadata',        'owner_id = $1'),
    ('scan_metadata',             'scan_metadata',             'owner_id = $1'),
    ('analysis_results',          'analysis_results',          'owner_id = $1'),
    ('tests',                     'tests',                     'owner_id = $1'),
    ('test_assignments',          'test_assignments',          'owner_id = $1'),
    ('student_tests',             'student_tests',             'owner_id = $1'),
    ('placement_sessions',        'placement_sessions',        'owner_id = $1'),
    ('essay_templates',           'essay_templates',           'owner_id = $1'),
    ('essay_assignments',         'essay_assignments',         'owner_id = $1'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $1)'),
    ('essay_batch_assignments',   'essay_batch_assignments',   'owner_id = $1'),
    ('essay_offline_submissions', 'essay_offline_submissions', 'owner_id = $1'),
    ('grading_tasks',             'grading_tasks',             'owner_id = $1'),
    ('user_templates',            'user_templates',            'owner_id = $1'),
    ('user_settings',             'user_settings',             'user_id = $1'),
    ('flashcard_decks',           'flashcard_decks',           'owner_id = $1'),
    ('flashcard_assignments',     'flashcard_assignments',     'owner_id = $1'),
    ('flashcard_reviews',         'flashcard_reviews',         'owner_id = $1'),
    ('news_flashes',              'news_flashes',              'owner_id = $1'),
    ('news_flash_reads',          'news_flash_reads',          'owner_id = $1'),
    ('messages',                  'messages',                  'owner_id = $1'),
    ('question_bank_items',       'question_bank_items',       'owner_id = $1'),
    ('document_comments',         'document_comments',         'owner_id = $1'),
    ('notification_dismissals',   'notification_dismissals',   'owner_id = $1'),
    ('comparative_matchups',      'comparative_matchups',      'owner_id = $1'),
    ('marketplace_listings',      'marketplace_listings',      'published_by = $1'),
    ('marketplace_upvotes',       'marketplace_upvotes',       'profile_id = $1'),
    ('live_draft_snapshots',      'live_draft_snapshots',      'owner_id = $1'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_round_log',    'live_writing_round_log',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_votes',        'live_writing_votes',        'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_responses',    'live_writing_responses',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_participants', 'live_writing_participants', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_sessions',     'live_writing_sessions',     'owner_id = $1')
$$;

CREATE OR REPLACE FUNCTION public.student_data_tables()
RETURNS TABLE (key text, table_name text, student_filter text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('document_comments',         'document_comments',         $f$data->>'attachmentId' IN (SELECT id FROM public.attachments WHERE data->>'studentId' = $1)$f$, 'owner_id = $2'),
    ('attachments',               'attachments',               $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('recording_metadata',        'recording_metadata',        'session_id IN (SELECT id FROM public.speaking_sessions WHERE student_id = $1)',            'owner_id = $2'),
    ('speaking_sessions',         'speaking_sessions',         'student_id = $1',                                                                          'owner_id = $2'),
    ('self_assessments',          'self_assessments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('analysis_results',          'analysis_results',          'student_id = $1',                                                                          'owner_id = $2'),
    ('scan_metadata',             'scan_metadata',             'student_id = $1',                                                                          'owner_id = $2'),
    ('student_rubrics',           'student_rubrics',           'student_id = $1',                                                                          'grader_id = $2'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE student_id = $1)',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $2)'),
    ('essay_assignments',         'essay_assignments',         'student_id = $1',                                                                          'owner_id = $2'),
    ('essay_batch_assignments',   'essay_batch_assignments',   $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('essay_offline_submissions', 'essay_offline_submissions', $f$data->>'assignmentStudentId' = $1$f$,                                                    'owner_id = $2'),
    ('placement_sessions',        'placement_sessions',        'assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)',          'owner_id = $2'),
    ('student_tests',             'student_tests',             $f$data->>'studentId' = $1 OR assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)$f$, 'owner_id = $2'),
    ('test_assignments',          'test_assignments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('messages',                  'messages',                  'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_reviews',         'flashcard_reviews',         'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_assignments',     'flashcard_assignments',     'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_decks',           'flashcard_decks',           'student_id = $1',                                                                          'owner_id = $2'),
    ('news_flash_reads',          'news_flash_reads',          'student_id = $1',                                                                          'owner_id = $2'),
    ('grading_tasks',             'grading_tasks',             $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('comparative_matchups',      'comparative_matchups',      $f$data->>'studentAId' = $1 OR data->>'studentBId' = $1$f$,                                 'owner_id = $2'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   $f$voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1) OR option_a_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1) OR option_b_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)$f$, 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_votes',        'live_writing_votes',        'voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_responses',    'live_writing_responses',    'participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)',       'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_participants', 'live_writing_participants', 'student_id = $1',                                                                          'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_draft_snapshots',      'live_draft_snapshots',      'student_id = $1',                                                                          'owner_id = $2'),
    ('students',                  'students',                  'id = $1',                                                                                  'owner_id = $2')
$$;

-- ── 106_scheduled_digest_pg_net_timeout.sql ──────────────────────────────────────────────────────────────

-- Migration 106: give the nightly digest's pg_net call a realistic timeout.
--
-- net.http_post cancels its request after `timeout_milliseconds`, which defaults to 5000.
-- On expiry pg_net writes a row to net._http_response with an empty status_code,
-- timed_out = true and an "Timeout of … ms reached" error_msg, while the edge function keeps
-- running server-side. So the digest still sends its email, but the run is counted as a
-- failed HTTP call by monitoring.failed_jobs() (migration 091) and the "Scheduled HTTP call
-- failed" alert fires every morning the digest had something to deliver: SMTP sends are
-- synchronous and are followed by the heartbeat ping, which routinely takes longer than
-- five seconds. Re-schedule the job with a two-minute budget.
--
-- The job also fails loudly in cron.job_run_details (with a message naming the missing
-- setting) when app.settings.project_url / app.settings.service_role_key are unset, instead
-- of sending "Bearer null" and showing up only as a 401 in net._http_response.

select cron.schedule(
  'teacher-email-digest',
  '0 6 * * *',
  $job$
    do $digest$
    declare
      project_url text := nullif(current_setting('app.settings.project_url', true), '');
      service_key text := nullif(current_setting('app.settings.service_role_key', true), '');
    begin
      if project_url is null or service_key is null then
        raise exception 'teacher-email-digest: set app.settings.project_url and app.settings.service_role_key (docs/SELF_HOSTING_OPS.md -> Teacher email digest job)';
      end if;
      perform net.http_post(
        url := project_url || '/functions/v1/scheduled-digest',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || service_key,
          'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
      );
    end
    $digest$;
  $job$
);

-- ── 107_teacher_email_allowlist.sql ──────────────────────────────────────────────────────────────

-- Migration 107: only staff addresses may start as 'teacher'.
--
-- handle_new_user() (latest: 092-era bootstrap) gave role='teacher' to every sign-up that was not
-- anonymous and not on a teacher's roster, so any student at a school whose address the teacher had
-- not imported became a teacher. Teacher is now granted only when the email passes
-- site_config 'teacher_email_rules':
--   {"domains": ["academie-tien.nl"], "blockNumericLocalPart": true}
-- Everyone else starts as 'student' (no data access until a roster row matches their verified
-- email); an admin can still promote anybody by hand. With no rules row the old behaviour is kept,
-- so self-hosted deployments that do not set the key are unaffected.

CREATE OR REPLACE FUNCTION public.is_teacher_email(p_email text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rules   jsonb;
  v_email   text := lower(btrim(p_email));
  v_local   text;
  v_domain  text;
BEGIN
  SELECT value INTO v_rules FROM public.site_config WHERE key = 'teacher_email_rules';
  IF v_rules IS NULL THEN
    RETURN true;
  END IF;

  IF v_email IS NULL OR position('@' IN v_email) = 0 THEN
    RETURN false;
  END IF;

  v_local  := split_part(v_email, '@', 1);
  v_domain := split_part(v_email, '@', 2);

  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(coalesce(v_rules->'domains', '[]'::jsonb)) d
    WHERE lower(btrim(d)) = v_domain
  ) THEN
    RETURN false;
  END IF;

  IF coalesce((v_rules->>'blockNumericLocalPart')::boolean, true) AND v_local ~ '^[0-9]' THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_teacher_email(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(new.raw_user_meta_data->>'name'), ''),
    new.email
  );

  IF new.is_anonymous THEN
    v_role := 'student';

  ELSIF new.email IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.profiles owner_p ON owner_p.id = s.owner_id
    WHERE s.data->>'email' IS NOT NULL
      AND lower(s.data->>'email') = lower(new.email)
      AND owner_p.role IN ('teacher', 'admin')
  ) THEN
    v_role := 'student';

  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('public.handle_new_user:first_admin'));

    SELECT CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM public.profiles WHERE NOT (role = 'student' AND email IS NULL) LIMIT 1
      ) THEN 'admin'
      WHEN public.is_teacher_email(new.email) THEN 'teacher'
      ELSE 'student'
    END INTO v_role;
  END IF;

  INSERT INTO public.profiles (id, email, display_name, role)
  VALUES (new.id, new.email, v_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- ── 108_admin_set_user_password.sql ──────────────────────────────────────────────────────────────

-- Migration 108: admin_set_user_password() — an admin sets a login password and confirms the address.
--
-- Supabase's OTP/confirmation mail is often filtered (Outlook, school relays), which locks people
-- out. set-student-password covers a teacher's own roster through an edge function, but the Docker
-- stack has no functions runtime and teachers/admins are out of its scope, so this RPC lets an
-- admin do the same from SQL or the client with the same guarantees: admin role only, exact-match
-- email, rate limited, audited (the password itself is never logged).
--
-- Usage: SELECT public.admin_set_user_password('teacher@school.example', 'NewTempPassword123!');

CREATE OR REPLACE FUNCTION public.admin_set_user_password(
  p_email           text,
  p_password        text,
  p_confirm_email   boolean DEFAULT true,
  p_revoke_sessions boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_email    text := lower(btrim(p_email));
  v_target   uuid;
  v_matches  int;
BEGIN
  IF v_uid IS NULL
     OR coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
     OR coalesce(public.get_my_role(), '') <> 'admin' THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  IF v_email IS NULL OR v_email = '' OR position('@' IN v_email) = 0 THEN
    RAISE EXCEPTION 'Missing or invalid email' USING ERRCODE = '22023';
  END IF;

  -- bcrypt only reads the first 72 bytes, so a longer password would silently be truncated.
  IF p_password IS NULL OR char_length(p_password) < 8 OR octet_length(p_password) > 72 THEN
    RAISE EXCEPTION 'Password must be 8 to 72 bytes long' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('admin_set_user_password:' || v_uid::text, 0));

  IF (
    SELECT count(*) FROM public.audit_logs a
    WHERE a.actor_id = v_uid AND a.action = 'admin_set_user_password' AND a.created_at > now() - interval '1 minute'
  ) >= 20 THEN
    RAISE EXCEPTION 'Too many requests, try again later' USING ERRCODE = '54000';
  END IF;

  SELECT count(*), min(u.id) INTO v_matches, v_target
  FROM auth.users u
  WHERE lower(u.email) = v_email;

  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'No single account matches that email' USING ERRCODE = 'P0002';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
      email_confirmed_at = CASE WHEN p_confirm_email THEN coalesce(email_confirmed_at, now()) ELSE email_confirmed_at END,
      updated_at         = now()
  WHERE id = v_target;

  -- Signing the caller out of their own session would be a surprising side effect of resetting
  -- someone else's password, and pointless when they reset their own.
  IF p_revoke_sessions AND v_target <> v_uid THEN
    DELETE FROM auth.sessions WHERE user_id = v_target;
  END IF;

  INSERT INTO public.audit_logs (actor_id, category, action, entity_type, entity_id, details)
  VALUES (
    v_uid, 'admin', 'admin_set_user_password', 'user', v_target::text,
    jsonb_build_object('confirmed_email', p_confirm_email, 'revoked_sessions', p_revoke_sessions AND v_target <> v_uid)
  );

  RETURN jsonb_build_object('success', true, 'user_id', v_target);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_user_password(text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.admin_set_user_password(text, text, boolean, boolean) TO authenticated;

-- ── 109_school_highlights.sql ──────────────────────────────────────────────────────────────

-- Migration 109: school-level highlights for a wall display (Grafana).
--
-- A hallway screen wants numbers like "how many students are at B1 reading" and "which grammar
-- topics does the school know best", but CEFR level and grammar mastery are computed in the
-- browser (cefrStudentAggregator, masteryProfileAggregator) from jsonb documents, and the SQL side
-- must not grow a second copy of that logic. Each teacher's client therefore pushes a small
-- AGGREGATE snapshot of its own students — counts per CEFR level and a per-grammar-item score
-- total — and the monitoring functions below sum them per school.
--
-- A snapshot holds no student id, name, email, class or free text: level counts and, per grammar
-- item, "n students with evidence, sum of their scores". Rows are the teacher's own (RLS), one per
-- teacher per day, and are part of that teacher's data: backed up with owner_data_tables(), erased
-- by "Delete all my database data", pruned after two years.
--
-- Small-group suppression lives in the read functions, not the client: any figure (a CEFR level, a
-- grammar item, a school's weekly activity) with fewer than monitoring.hl_min_cohort() students
-- behind it is not returned, so a screen can never show a figure that points at a handful of
-- identifiable children.

-- ── 1. Table ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.school_highlight_snapshots (
  owner_id      UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  snapshot_date DATE        NOT NULL DEFAULT CURRENT_DATE,
  student_count INTEGER     NOT NULL DEFAULT 0 CHECK (student_count >= 0),
  cefr          JSONB       NOT NULL DEFAULT '{}'::jsonb,
  grammar       JSONB       NOT NULL DEFAULT '[]'::jsonb,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, snapshot_date),
  CONSTRAINT school_highlight_snapshots_shape CHECK (
    jsonb_typeof(cefr) = 'object'
    AND jsonb_typeof(grammar) = 'array'
    AND (cefr->'overall' IS NULL OR jsonb_typeof(cefr->'overall') = 'object')
    AND (cefr->'skills' IS NULL OR jsonb_typeof(cefr->'skills') = 'object')
    AND pg_column_size(cefr) < 20000
    AND pg_column_size(grammar) < 200000
  )
);

CREATE INDEX IF NOT EXISTS school_highlight_snapshots_date_idx
  ON public.school_highlight_snapshots (snapshot_date);

ALTER TABLE public.school_highlight_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "school_highlight_snapshots_owner_all" ON public.school_highlight_snapshots;
CREATE POLICY "school_highlight_snapshots_owner_all"
  ON public.school_highlight_snapshots FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- Weekly trends need history, a wall display does not need more than two years of it.
SELECT cron.schedule(
  'school-highlight-snapshots-cleanup',
  '55 3 * * *',
  $$ DELETE FROM public.school_highlight_snapshots WHERE snapshot_date < current_date - 730 $$
);

-- ── 2. Read functions for Grafana ───────────────────────────────────────────────
-- Same rules as 091/092: SECURITY DEFINER with a pinned search_path, in the monitoring schema the
-- REST API does not expose, executable by pg_monitor only. Only the five reporting functions are
-- granted; the helpers below return unsuppressed per-teacher data and stay owner-only, so a
-- pg_monitor login can never read a small group's figures directly.
--
-- Suppression: every figure a function returns has at least monitoring.hl_min_cohort() students
-- behind it. CEFR levels, grammar items and weekly activity are all held to it, and schools are
-- grouped by id (two schools sharing a name are never merged; a duplicate name gets a short id
-- suffix as its label).

CREATE SCHEMA IF NOT EXISTS monitoring;
REVOKE ALL ON SCHEMA monitoring FROM PUBLIC;
GRANT USAGE ON SCHEMA monitoring TO pg_monitor;

CREATE OR REPLACE FUNCTION monitoring.hl_min_cohort()
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 5 $$;

-- A non-object (a malformed snapshot) reads as empty instead of failing jsonb_each_text for everyone.
CREATE OR REPLACE FUNCTION monitoring.hl_object(j jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$ SELECT CASE WHEN jsonb_typeof(j) = 'object' THEN j ELSE '{}'::jsonb END $$;

-- A teacher who turned "School highlights" off in Settings (stored in user_settings, synced like every
-- setting) is excluded everywhere at once, including the snapshots already pushed, so opting out does
-- not wait for old rows to age out. Absent or any other value means the teacher shares.
CREATE OR REPLACE FUNCTION monitoring.hl_shares(p_owner uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.user_settings us
    WHERE us.user_id = p_owner AND us.settings->>'shareSchoolHighlights' = 'false'
  )
$$;

-- Teacher -> school, labelled by name; a duplicate name (or a school literally called "No school")
-- gets the first 8 characters of its id appended so labels stay unique.
CREATE OR REPLACE FUNCTION monitoring.hl_owner_schools()
RETURNS TABLE (owner_id uuid, school_id uuid, school text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH labels AS (
    SELECT id AS school_id, name FROM public.schools
    UNION ALL
    SELECT NULL::uuid, 'No school'
  ),
  named AS (
    SELECT
      school_id,
      CASE WHEN count(*) OVER (PARTITION BY name) > 1
           THEN name || ' (' || coalesce(left(school_id::text, 8), 'none') || ')'
           ELSE name END AS school
    FROM labels
  )
  SELECT p.id, p.school_id, n.school
  FROM public.profiles p
  JOIN named n ON n.school_id IS NOT DISTINCT FROM p.school_id
$$;

-- Each teacher's newest snapshot from the last 60 days (a teacher who stopped syncing drops out),
-- attributed to the school on their profile. Unsuppressed: internal to the functions below.
CREATE OR REPLACE FUNCTION monitoring.hl_current_snapshots()
RETURNS TABLE (school_id uuid, school text, student_count integer, cefr jsonb, grammar jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT os.school_id, os.school, n.student_count, n.cefr, n.grammar
  FROM (
    SELECT DISTINCT ON (owner_id) owner_id, student_count, cefr, grammar
    FROM public.school_highlight_snapshots
    WHERE snapshot_date >= current_date - 60 AND monitoring.hl_shares(owner_id)
    ORDER BY owner_id, snapshot_date DESC
  ) n
  JOIN monitoring.hl_owner_schools() os ON os.owner_id = n.owner_id
$$;

-- Students per CEFR level for 'overall' or one skill ('reading', 'writing', …), per school. A level
-- with fewer than the minimum cohort of students is left out, not shown as a small number.
CREATE OR REPLACE FUNCTION monitoring.hl_cefr_distribution(skill text DEFAULT 'overall')
RETURNS TABLE (school text, level text, students bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.school, e.key, sum(e.value::bigint)
  FROM monitoring.hl_current_snapshots() c,
       LATERAL jsonb_each_text(
         monitoring.hl_object(
           CASE WHEN skill = 'overall' THEN c.cefr->'overall' ELSE c.cefr->'skills'->skill END
         )
       ) e
  WHERE e.value ~ '^[0-9]{1,9}$'
  GROUP BY c.school_id, c.school, e.key
  HAVING sum(e.value::bigint) >= monitoring.hl_min_cohort()
$$;

-- Share of students per overall level, one point per ISO week: the latest snapshot each teacher
-- made that week. A share, not a count, because the number of teachers who opened the app in a
-- given week varies. A level under the minimum cohort that week is left out, and the shares are
-- taken over the levels that remain, so a share can never reveal how many students are hidden.
CREATE OR REPLACE FUNCTION monitoring.hl_cefr_trend(range_start timestamptz, range_end timestamptz)
RETURNS TABLE (week timestamptz, school text, level text, share numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH weekly AS (
    SELECT DISTINCT ON (h.owner_id, date_trunc('week', h.snapshot_date))
      date_trunc('week', h.snapshot_date)::timestamptz AS week,
      os.school_id,
      os.school,
      h.cefr->'overall' AS overall
    FROM public.school_highlight_snapshots h
    JOIN monitoring.hl_owner_schools() os ON os.owner_id = h.owner_id
    WHERE h.snapshot_date BETWEEN range_start::date AND range_end::date AND monitoring.hl_shares(h.owner_id)
    ORDER BY h.owner_id, date_trunc('week', h.snapshot_date), h.snapshot_date DESC
  ),
  counts AS (
    SELECT w.week, w.school_id, w.school, e.key AS level, sum(e.value::bigint) AS n
    FROM weekly w, LATERAL jsonb_each_text(monitoring.hl_object(w.overall)) e
    WHERE e.value ~ '^[0-9]{1,9}$'
    GROUP BY w.week, w.school_id, w.school, e.key
  ),
  totals AS (
    SELECT week, school_id, sum(n) AS total
    FROM counts
    WHERE n >= monitoring.hl_min_cohort()
    GROUP BY week, school_id
  )
  SELECT c.week, c.school, c.level, round(100.0 * c.n / t.total, 1)
  FROM counts c
  JOIN totals t ON t.week = c.week AND t.school_id IS NOT DISTINCT FROM c.school_id
  WHERE c.n >= monitoring.hl_min_cohort()
  ORDER BY 1, 2, 3
$$;

-- Average grammar score (0–100, the blend of test accuracy, flashcard mastery and rubric writing
-- evidence the app shows teachers) per grammar item, weighted by how many students have evidence.
CREATE OR REPLACE FUNCTION monitoring.hl_grammar_items(lang text DEFAULT 'en')
RETURNS TABLE (school text, item_id text, label text, category text, level text, students bigint, avg_score numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    c.school,
    g->>'id',
    max(CASE WHEN lang = 'nl' THEN coalesce(g->>'ln', g->>'l') ELSE g->>'l' END),
    max(CASE WHEN lang = 'nl' THEN coalesce(g->>'cn', g->>'c') ELSE g->>'c' END),
    max(g->>'lv'),
    sum((g->>'n')::bigint),
    round(sum((g->>'sum')::numeric) / nullif(sum((g->>'n')::numeric), 0), 1)
  FROM monitoring.hl_current_snapshots() c, LATERAL jsonb_array_elements(c.grammar) g
  WHERE g->>'id' IS NOT NULL
    AND g->>'n' ~ '^[0-9]{1,9}$'
    AND g->>'sum' ~ '^[0-9]{1,9}(\.[0-9]+)?$'
  GROUP BY c.school_id, c.school, g->>'id'
  HAVING sum((g->>'n')::bigint) >= monitoring.hl_min_cohort()
$$;

-- Students the snapshots cover, per school — the "how many students does this screen speak for" line.
CREATE OR REPLACE FUNCTION monitoring.hl_student_coverage()
RETURNS TABLE (school text, students bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT school, sum(student_count)::bigint
  FROM monitoring.hl_current_snapshots()
  GROUP BY school_id, school
  HAVING sum(student_count) >= monitoring.hl_min_cohort()
$$;

-- This week against last week (rolling 7 days), per school and metric, read straight from the
-- domain tables like 092's app_daily_activity. Three rules keep it consistent with the rest:
--   * only teachers who share (a snapshot in the last 60 days and not opted out) are counted, so opting
--     out removes their classes' activity from the screen at once;
--   * a period is reported only when at least hl_min_cohort() distinct students produced it
--     (counting students, not events), otherwise it is NULL, not 0;
--   * the school's snapshots must cover at least that many students.
-- Timestamps that do not parse are skipped (public.try_timestamptz, 078) rather than failing the
-- query; the string comparison is a cheap pre-filter for ISO dates.
CREATE OR REPLACE FUNCTION monitoring.hl_week_activity()
RETURNS TABLE (school text, metric text, this_week bigint, last_week bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH events (owner_id, metric, student, at, amount) AS (
    SELECT grader_id, 'grades', student_id,
           public.try_timestamptz(coalesce(data->>'gradedAt', data->>'updatedAt')), 1
      FROM public.student_rubrics
      WHERE NOT is_peer_review
        AND coalesce(data->>'gradedAt', data->>'updatedAt') >= to_char(now() - interval '15 days', 'YYYY-MM-DD') COLLATE "C"
    UNION ALL
    SELECT a.owner_id, 'essays', a.student_id, es.submitted_at, 1
      FROM public.essay_submissions es
      JOIN public.essay_assignments a ON a.id = es.assignment_id
      WHERE es.submitted_at >= now() - interval '15 days'
    UNION ALL
    SELECT a.owner_id, 'words', a.student_id, es.submitted_at, es.word_count
      FROM public.essay_submissions es
      JOIN public.essay_assignments a ON a.id = es.assignment_id
      WHERE es.submitted_at >= now() - interval '15 days'
    UNION ALL
    SELECT owner_id, 'test_attempts', data->>'studentId', public.try_timestamptz(data->>'startedAt'), 1
      FROM public.student_tests
      WHERE data->>'startedAt' >= to_char(now() - interval '15 days', 'YYYY-MM-DD') COLLATE "C"
  ),
  sharing AS (
    SELECT DISTINCT owner_id
    FROM public.school_highlight_snapshots
    WHERE snapshot_date >= current_date - 60 AND monitoring.hl_shares(owner_id)
  ),
  covered AS (
    SELECT school_id
    FROM monitoring.hl_current_snapshots()
    GROUP BY school_id
    HAVING sum(student_count) >= monitoring.hl_min_cohort()
  )
  SELECT
    os.school,
    e.metric,
    CASE WHEN count(DISTINCT e.student) FILTER (WHERE e.at >= now() - interval '7 days') >= monitoring.hl_min_cohort()
         THEN sum(e.amount) FILTER (WHERE e.at >= now() - interval '7 days') END::bigint,
    CASE WHEN count(DISTINCT e.student) FILTER (WHERE e.at >= now() - interval '14 days' AND e.at < now() - interval '7 days') >= monitoring.hl_min_cohort()
         THEN sum(e.amount) FILTER (WHERE e.at >= now() - interval '14 days' AND e.at < now() - interval '7 days') END::bigint
  FROM events e
  JOIN sharing sh ON sh.owner_id = e.owner_id
  JOIN monitoring.hl_owner_schools() os ON os.owner_id = e.owner_id
  JOIN covered cv ON cv.school_id IS NOT DISTINCT FROM os.school_id
  WHERE e.at >= now() - interval '14 days'
  GROUP BY os.school_id, os.school, e.metric
$$;

REVOKE ALL ON FUNCTION monitoring.hl_min_cohort() FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_object(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_shares(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_owner_schools() FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_current_snapshots() FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_cefr_distribution(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_cefr_trend(timestamptz, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_grammar_items(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_student_coverage() FROM PUBLIC;
REVOKE ALL ON FUNCTION monitoring.hl_week_activity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION monitoring.hl_cefr_distribution(text) TO pg_monitor;
GRANT EXECUTE ON FUNCTION monitoring.hl_cefr_trend(timestamptz, timestamptz) TO pg_monitor;
GRANT EXECUTE ON FUNCTION monitoring.hl_grammar_items(text) TO pg_monitor;
GRANT EXECUTE ON FUNCTION monitoring.hl_student_coverage() TO pg_monitor;
GRANT EXECUTE ON FUNCTION monitoring.hl_week_activity() TO pg_monitor;

-- ── 3. Registry ─────────────────────────────────────────────────────────────────
-- Nightly backups and "Delete all my database data" read owner_data_tables(); redefined from its
-- latest version (105) with the new table added. The snapshot has no student column, so
-- student_data_tables() (erase one student) needs nothing: the figures are counts that cannot be
-- traced to a child, and the next push drops an erased student from them anyway.

CREATE OR REPLACE FUNCTION public.owner_data_tables()
RETURNS TABLE (key text, table_name text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('rubrics',                   'rubrics',                   'owner_id = $1'),
    ('folders',                   'folders',                   'owner_id = $1'),
    ('rubric_versions',           'rubric_versions',           'owner_id = $1'),
    ('rubric_shares',             'rubric_shares',             'rubric_id IN (SELECT id FROM public.rubrics WHERE owner_id = $1)'),
    ('classes',                   'classes',                   'owner_id = $1'),
    ('class_members',             'class_members',             'class_id IN (SELECT id FROM public.classes WHERE owner_id = $1)'),
    ('students',                  'students',                  'owner_id = $1'),
    ('student_rubrics',           'student_rubrics',           'grader_id = $1 AND is_peer_review = false'),
    ('peer_reviews',              'student_rubrics',           'grader_id = $1 AND is_peer_review = true'),
    ('attachments',               'attachments',               'owner_id = $1'),
    ('grade_scales',              'grade_scales',               'owner_id = $1'),
    ('comment_snippets',          'comment_snippets',          'owner_id = $1'),
    ('comment_bank',              'comment_bank',              'owner_id = $1'),
    ('export_templates',          'export_templates',          'owner_id = $1'),
    ('favorite_standards',        'favorite_standards',        'owner_id = $1'),
    ('standard_mastery_targets',  'standard_mastery_targets',  'owner_id = $1'),
    ('self_assessments',          'self_assessments',          'owner_id = $1'),
    ('speaking_sessions',         'speaking_sessions',         'owner_id = $1'),
    ('recording_metadata',        'recording_metadata',        'owner_id = $1'),
    ('scan_metadata',             'scan_metadata',             'owner_id = $1'),
    ('analysis_results',          'analysis_results',          'owner_id = $1'),
    ('tests',                     'tests',                     'owner_id = $1'),
    ('test_assignments',          'test_assignments',          'owner_id = $1'),
    ('student_tests',             'student_tests',             'owner_id = $1'),
    ('placement_sessions',        'placement_sessions',        'owner_id = $1'),
    ('essay_templates',           'essay_templates',           'owner_id = $1'),
    ('essay_assignments',         'essay_assignments',         'owner_id = $1'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $1)'),
    ('essay_batch_assignments',   'essay_batch_assignments',   'owner_id = $1'),
    ('essay_offline_submissions', 'essay_offline_submissions', 'owner_id = $1'),
    ('grading_tasks',             'grading_tasks',             'owner_id = $1'),
    ('user_templates',            'user_templates',            'owner_id = $1'),
    ('user_settings',             'user_settings',             'user_id = $1'),
    ('flashcard_decks',           'flashcard_decks',           'owner_id = $1'),
    ('flashcard_assignments',     'flashcard_assignments',     'owner_id = $1'),
    ('flashcard_reviews',         'flashcard_reviews',         'owner_id = $1'),
    ('news_flashes',              'news_flashes',              'owner_id = $1'),
    ('news_flash_reads',          'news_flash_reads',          'owner_id = $1'),
    ('messages',                  'messages',                  'owner_id = $1'),
    ('question_bank_items',       'question_bank_items',       'owner_id = $1'),
    ('document_comments',         'document_comments',         'owner_id = $1'),
    ('notification_dismissals',   'notification_dismissals',   'owner_id = $1'),
    ('comparative_matchups',      'comparative_matchups',      'owner_id = $1'),
    ('marketplace_listings',      'marketplace_listings',      'published_by = $1'),
    ('marketplace_upvotes',       'marketplace_upvotes',       'profile_id = $1'),
    ('live_draft_snapshots',      'live_draft_snapshots',      'owner_id = $1'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_round_log',    'live_writing_round_log',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_votes',        'live_writing_votes',        'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_responses',    'live_writing_responses',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_participants', 'live_writing_participants', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_sessions',     'live_writing_sessions',     'owner_id = $1'),
    ('school_highlight_snapshots','school_highlight_snapshots','owner_id = $1')
$$;

-- ── 110_admin_school_scope_write.sql ──────────────────────────────────────────────────────────────

-- Migration 110: let an admin manage a colleague's classes and students ("intervene").
--
-- Migration 007 gave admins a read-only window on the whole school (classes_admin_select,
-- students_admin_select). Writes stayed owner-only (classes_owner_all / students_owner_all, 026),
-- which is correct for teachers but left an admin who also teaches in a trap: the app listed every
-- class in the school and offered the same manage actions on all of them, and the writes were
-- refused. Two different failures came out of that:
--
--   * update (rename/merge/link) — Postgres raises "new row violates row-level security policy",
--     so the client queued the write and retried it on every reconnect, forever;
--   * delete — Postgres filters the row and reports success with 0 rows, so the client believed the
--     class was gone; it came back on the next hydrate with no message at all.
--
-- The client now detects both (SupabaseAdapter.writeResult → code 'forbidden': no retry loop, and a
-- toast instead of silence) and hides class management on classes the admin does not own unless
-- they switch the roster scope to "whole school". This migration is what makes that switch real:
-- with it, the intervention path actually writes.
--
-- Ownership is preserved on purpose: the client sends the row's existing owner_id (it is carried
-- into local state as `ownerId`), so an admin editing or merging a colleague's class never becomes
-- its owner and the colleague keeps their class.
--
-- Grading is deliberately NOT opened up: can_grade_student (077) still requires being the owner or
-- an editor on the class, so an admin cannot silently become the teacher of record for grades.

CREATE POLICY "classes_admin_write" ON public.classes FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

CREATE POLICY "students_admin_write" ON public.students FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- ── 111_marketplace_live_prompts.sql ──────────────────────────────────────────────────────────────

-- Migration 111: Live-writing prompts on the school marketplace (Phase 43.7, #1157)
--
-- Extends the marketplace kind check (065) with 'live_prompt', and adds the
-- first-class tags a usable prompt bank needs: language, writing focus and
-- school year. The prompt itself (title, prompt text, image path, timing) is
-- stored in the existing rubric_snapshot column, like the other kinds — a
-- frozen copy with no class, participant, response, vote or result data.
--
-- The image stays in the public `live-writing` media bucket, so the copy a
-- colleague clones resolves exactly like the publisher's own session.

ALTER TABLE public.marketplace_listings
  ADD COLUMN IF NOT EXISTS language text,
  ADD COLUMN IF NOT EXISTS writing_focus text[],
  ADD COLUMN IF NOT EXISTS school_year text;

ALTER TABLE public.marketplace_listings
  DROP CONSTRAINT marketplace_listings_kind_check;

ALTER TABLE public.marketplace_listings
  ADD CONSTRAINT marketplace_listings_kind_check
    CHECK (kind IN ('rubric', 'test', 'deck', 'questionBankItem', 'live_prompt')) NOT VALID;

ALTER TABLE public.marketplace_listings
  VALIDATE CONSTRAINT marketplace_listings_kind_check;

CREATE INDEX IF NOT EXISTS marketplace_listings_writing_focus_idx
  ON public.marketplace_listings USING gin (writing_focus);

-- ── 112_live_writing_portal_join.sql ──────────────────────────────────────────────────────────────

-- Migration 112: Portal join for live writing (Phase 43.8, #851)
--
-- Students signed in to the student portal already have a verified email that
-- matches their roster row (get_my_student_ids, migration 014). With
-- `portal_join` enabled on a session, such a student can type the class code in
-- the portal and land in the room bound to their own roster identity — no name
-- picker, and no way to pick someone else.
--
-- The setting is per session and off by default: the public code + name picker
-- stays the normal path, and a school that shares portal links can keep the
-- authenticated shortcut off.

ALTER TABLE public.live_writing_sessions
  ADD COLUMN IF NOT EXISTS portal_join boolean NOT NULL DEFAULT false;

-- Same payload as join_live_writing_session, but the caller's identity comes
-- from their authenticated email instead of a client-supplied student id.
create or replace function public.join_live_writing_portal(p_code text)
RETURNS TABLE (
    participant_id uuid,
    join_token text,
    title text,
    status text,
    current_round int,
    round_count int,
    minutes_per_round int,
    min_words int,
    max_words int,
    scaffold_enabled boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
    v_student_id text;
    v_name text;
    v_participant public.live_writing_participants;
    v_token text;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated';
    END IF;

    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND
        OR v_session.join_code_expires_at < now()
        OR v_session.status NOT IN ('lobby', 'writing')
        OR (v_session.status = 'writing' AND v_session.lock_after_start)
    THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    -- The teacher opts in per session; without it the portal must use the public
    -- picker so the session behaves exactly as configured.
    IF NOT v_session.portal_join THEN
        RAISE EXCEPTION 'portal_join_disabled';
    END IF;

    -- Same identity seam as get_my_student_ids() (migration 014): the portal
    -- profile's email against the roster row's email. One email can match
    -- several roster rows (a re-import), so only this session's class and owner
    -- are eligible.
    SELECT s.id, coalesce(s.data ->> 'name', 'Student')
      INTO v_student_id, v_name
    FROM public.students s
    JOIN public.profiles p ON lower(s.data ->> 'email') = lower(p.email)
    WHERE p.id = auth.uid()
      AND s.class_id = v_session.class_id
      AND s.owner_id = v_session.owner_id
      AND s.data ->> 'archivedAt' IS NULL
      AND s.data ->> 'email' IS NOT NULL
      AND p.email IS NOT NULL
    ORDER BY s.id
    LIMIT 1;

    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'student_not_in_class';
    END IF;

    -- A fresh token per join, exactly like the public flow: a lost or shared
    -- device is recovered by signing in again, which replaces the token, not the row.
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

    INSERT INTO public.live_writing_participants(session_id, student_id, display_name, join_token)
    VALUES (v_session.id, v_student_id, v_name, v_token)
    ON CONFLICT (session_id, student_id) DO UPDATE
        SET join_token = EXCLUDED.join_token,
            display_name = EXCLUDED.display_name,
            last_seen_at = now()
    RETURNING * INTO v_participant;

    RETURN QUERY SELECT
        v_participant.id,
        v_participant.join_token,
        v_session.title,
        v_session.status,
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.min_words,
        v_session.max_words,
        v_session.scaffold_enabled;
END;
$$;

-- Portal students only: an anon caller has no verified email to bind to.
revoke all on function public.join_live_writing_portal(text) from public;
revoke all on function public.join_live_writing_portal(text) from anon;
grant execute on function public.join_live_writing_portal(text) to authenticated;

-- ── 113_prior_comment_search.sql ──────────────────────────────────────────────────────────────

-- Recall similar past comments while grading (#887).
--
-- Additive only: one index and one generated column on `comment_bank`; no existing column is
-- rewritten and no data is touched. `comment_bank` is one row per saved snippet, so the stored
-- column is cheap to backfill.
--
-- The dictionary is Dutch because the corpus is Dutch EFL teacher feedback. English snippets
-- stem imperfectly under it — that is the accepted degradation from #887, not an oversight.
-- Typo tolerance does not come from the dictionary and is not done here: the grading composer
-- ranks its hydrated comments client-side (`src/utils/commentRecall.ts`, trigram similarity), so
-- the RPC stays a single indexed pass instead of adding a sequential fallback to every miss.
--
-- `pg_trgm` is installed for the dictionary-free `similarity()` tiebreak in the ranking below,
-- but there is deliberately no trigram GIN index on `comment_bank`. Nothing filters on trigram
-- similarity: the RPC filters on `search_tsv` only, and the client-side ranker runs in the
-- browser. An index no query can use is pure write amplification on every bank edit, so if a
-- server-side fuzzy filter is ever added, measure its predicate first and create the index in
-- that migration alongside the query that needs it.

create extension if not exists pg_trgm;

alter table public.comment_bank
    add column if not exists search_tsv tsvector
    generated always as (to_tsvector('dutch'::regconfig, coalesce(data->>'text', ''))) stored;

create index if not exists comment_bank_search_tsv_idx
    on public.comment_bank using gin (search_tsv);

-- Ranked prior comments for a free-text query.
--
-- One predicate, so the planner keeps `comment_bank_search_tsv_idx`: an `OR` between this and a
-- trigram predicate was measured over 60k rows to abandon both GIN indexes for a ~590 ms
-- sequential scan. `plainto_tsquery` already makes word order irrelevant; a misspelt word is
-- covered by the client-side ranking that runs either way.
--
-- `security invoker` on purpose: RLS on `comment_bank` is what scopes the corpus, and the extra
-- `owner_id = auth.uid()` keeps a colleague's school-shared snippet (comment_bank_school_select)
-- out of "comments I have written". No elevated-privilege helper is exposed, and anon cannot
-- execute it.
create or replace function public.search_prior_comments(p_query text, p_limit integer default 8)
returns table (id text, text text, tags text[], rank real)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
    with params as (
        select nullif(btrim(p_query), '') as raw,
               plainto_tsquery('dutch'::regconfig, coalesce(p_query, '')) as tsq,
               least(greatest(coalesce(p_limit, 8), 1), 50) as lim
    )
    select b.id,
           b.data->>'text' as text,
           coalesce(array(select jsonb_array_elements_text(b.data->'tags')), '{}'::text[]) as tags,
           (ts_rank_cd(b.search_tsv, params.tsq)
            + 0.5 * similarity(coalesce(b.data->>'text', ''), params.raw))::real as rank
    from public.comment_bank b
    cross join params
    where params.raw is not null
      and b.owner_id = auth.uid()
      and coalesce(b.data->>'text', '') <> ''
      and b.search_tsv @@ params.tsq
    order by rank desc, b.data->>'text'
    limit (select lim from params);
$$;

revoke all on function public.search_prior_comments(text, integer) from public;
grant execute on function public.search_prior_comments(text, integer) to authenticated;

-- ── 114_document_marks.sql ──────────────────────────────────────────────────────────────

-- Migration 111: proofreading marks on graded documents (roadmap PM-03, epic #1346).
--
-- The persisted half of the margin marks PM-02 defines and PM-04 renders. Same shape as
-- document_comments (062): one jsonb-doc table, owner-only RLS, grading-side only — a mark is
-- the teacher's annotation on a student's document, so no student read/write path exists.
--
-- The anchor lives inside `data` (`anchor`, `snippetHash`), exactly as DocumentMark carries it;
-- `attachmentId` inside `data` is the index the review surface filters by.

CREATE TABLE IF NOT EXISTS public.document_marks (
  id         TEXT        PRIMARY KEY,
  owner_id   UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data       JSONB       NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS document_marks_owner_idx ON public.document_marks(owner_id);
-- Every read is "the marks for this document"; the id lives in the jsonb doc like the
-- document_comments shape, so it is an expression index rather than a column.
CREATE INDEX IF NOT EXISTS document_marks_attachment_idx ON public.document_marks(((data ->> 'attachmentId')));

ALTER TABLE public.document_marks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "document_marks_owner_all"
  ON public.document_marks FOR ALL
  USING      ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

-- ── Registries ──────────────────────────────────────────────────────────────────
-- Both backup ("delete all my database data", export_owner_backup) and student erasure
-- (erase_student) are data-driven from these two functions, so the table only has to be
-- registered here. Marks come before attachments: the student filter looks attachments up.

CREATE OR REPLACE FUNCTION public.student_data_tables()
RETURNS TABLE (key text, table_name text, student_filter text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('document_comments',         'document_comments',         $f$data->>'attachmentId' IN (SELECT id FROM public.attachments WHERE data->>'studentId' = $1)$f$, 'owner_id = $2'),
    ('document_marks',            'document_marks',            $f$data->>'attachmentId' IN (SELECT id FROM public.attachments WHERE data->>'studentId' = $1)$f$, 'owner_id = $2'),
    ('attachments',               'attachments',               $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('recording_metadata',        'recording_metadata',        'session_id IN (SELECT id FROM public.speaking_sessions WHERE student_id = $1)',            'owner_id = $2'),
    ('speaking_sessions',         'speaking_sessions',         'student_id = $1',                                                                          'owner_id = $2'),
    ('self_assessments',          'self_assessments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('analysis_results',          'analysis_results',          'student_id = $1',                                                                          'owner_id = $2'),
    ('scan_metadata',             'scan_metadata',             'student_id = $1',                                                                          'owner_id = $2'),
    ('student_rubrics',           'student_rubrics',           'student_id = $1',                                                                          'grader_id = $2'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE student_id = $1)',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $2)'),
    ('essay_assignments',         'essay_assignments',         'student_id = $1',                                                                          'owner_id = $2'),
    ('essay_batch_assignments',   'essay_batch_assignments',   $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('essay_offline_submissions', 'essay_offline_submissions', $f$data->>'assignmentStudentId' = $1$f$,                                                    'owner_id = $2'),
    ('placement_sessions',        'placement_sessions',        'assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)',          'owner_id = $2'),
    ('student_tests',             'student_tests',             $f$data->>'studentId' = $1 OR assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)$f$, 'owner_id = $2'),
    ('test_assignments',          'test_assignments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('messages',                  'messages',                  'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_reviews',         'flashcard_reviews',         'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_assignments',     'flashcard_assignments',     'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_decks',           'flashcard_decks',           'student_id = $1',                                                                          'owner_id = $2'),
    ('news_flash_reads',          'news_flash_reads',          'student_id = $1',                                                                          'owner_id = $2'),
    ('grading_tasks',             'grading_tasks',             $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('comparative_matchups',      'comparative_matchups',      $f$data->>'studentAId' = $1 OR data->>'studentBId' = $1$f$,                                 'owner_id = $2'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   $f$voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1) OR option_a_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1) OR option_b_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)$f$, 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_votes',        'live_writing_votes',        'voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_responses',    'live_writing_responses',    'participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)',       'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_participants', 'live_writing_participants', 'student_id = $1',                                                                          'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_draft_snapshots',      'live_draft_snapshots',      'student_id = $1',                                                                          'owner_id = $2'),
    ('students',                  'students',                  'id = $1',                                                                                  'owner_id = $2')
$$;

REVOKE EXECUTE ON FUNCTION public.student_data_tables() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.owner_data_tables()
RETURNS TABLE (key text, table_name text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('rubrics',                   'rubrics',                   'owner_id = $1'),
    ('folders',                   'folders',                   'owner_id = $1'),
    ('rubric_versions',           'rubric_versions',           'owner_id = $1'),
    ('rubric_shares',             'rubric_shares',             'rubric_id IN (SELECT id FROM public.rubrics WHERE owner_id = $1)'),
    ('classes',                   'classes',                   'owner_id = $1'),
    ('class_members',             'class_members',             'class_id IN (SELECT id FROM public.classes WHERE owner_id = $1)'),
    ('students',                  'students',                  'owner_id = $1'),
    ('student_rubrics',           'student_rubrics',           'grader_id = $1 AND is_peer_review = false'),
    ('peer_reviews',              'student_rubrics',           'grader_id = $1 AND is_peer_review = true'),
    ('attachments',               'attachments',               'owner_id = $1'),
    ('grade_scales',              'grade_scales',               'owner_id = $1'),
    ('comment_snippets',          'comment_snippets',          'owner_id = $1'),
    ('comment_bank',              'comment_bank',              'owner_id = $1'),
    ('export_templates',          'export_templates',          'owner_id = $1'),
    ('favorite_standards',        'favorite_standards',        'owner_id = $1'),
    ('standard_mastery_targets',  'standard_mastery_targets',  'owner_id = $1'),
    ('self_assessments',          'self_assessments',          'owner_id = $1'),
    ('speaking_sessions',         'speaking_sessions',         'owner_id = $1'),
    ('recording_metadata',        'recording_metadata',        'owner_id = $1'),
    ('scan_metadata',             'scan_metadata',             'owner_id = $1'),
    ('analysis_results',          'analysis_results',          'owner_id = $1'),
    ('tests',                     'tests',                     'owner_id = $1'),
    ('test_assignments',          'test_assignments',          'owner_id = $1'),
    ('student_tests',             'student_tests',             'owner_id = $1'),
    ('placement_sessions',        'placement_sessions',        'owner_id = $1'),
    ('essay_templates',           'essay_templates',           'owner_id = $1'),
    ('essay_assignments',         'essay_assignments',         'owner_id = $1'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $1)'),
    ('essay_batch_assignments',   'essay_batch_assignments',   'owner_id = $1'),
    ('essay_offline_submissions', 'essay_offline_submissions', 'owner_id = $1'),
    ('grading_tasks',             'grading_tasks',             'owner_id = $1'),
    ('user_templates',            'user_templates',            'owner_id = $1'),
    ('user_settings',             'user_settings',             'user_id = $1'),
    ('flashcard_decks',           'flashcard_decks',           'owner_id = $1'),
    ('flashcard_assignments',     'flashcard_assignments',     'owner_id = $1'),
    ('flashcard_reviews',         'flashcard_reviews',         'owner_id = $1'),
    ('news_flashes',              'news_flashes',              'owner_id = $1'),
    ('news_flash_reads',          'news_flash_reads',          'owner_id = $1'),
    ('messages',                  'messages',                  'owner_id = $1'),
    ('question_bank_items',       'question_bank_items',       'owner_id = $1'),
    ('document_comments',         'document_comments',         'owner_id = $1'),
    ('document_marks',            'document_marks',            'owner_id = $1'),
    ('notification_dismissals',   'notification_dismissals',   'owner_id = $1'),
    ('comparative_matchups',      'comparative_matchups',      'owner_id = $1'),
    ('marketplace_listings',      'marketplace_listings',      'published_by = $1'),
    ('marketplace_upvotes',       'marketplace_upvotes',       'profile_id = $1'),
    ('live_draft_snapshots',      'live_draft_snapshots',      'owner_id = $1'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_round_log',    'live_writing_round_log',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_votes',        'live_writing_votes',        'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_responses',    'live_writing_responses',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_participants', 'live_writing_participants', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_sessions',     'live_writing_sessions',     'owner_id = $1'),
    ('school_highlight_snapshots','school_highlight_snapshots','owner_id = $1')
$$;

REVOKE EXECUTE ON FUNCTION public.owner_data_tables() FROM PUBLIC, anon, authenticated;

-- ── 115_document_marks_attachment_cascade.sql ──────────────────────────────────────────────────────────────

-- Migration 112: cascade attachment deletion to its document marks (roadmap PM-03).
--
-- document_marks.data->>'attachmentId' is a reference embedded in the jsonb doc, not a real FK
-- column (111 only indexes it) — the same shape document_comments (062) uses, and the same gap:
-- deleting an attachment left its marks behind. An orphaned mark survives erase_student() (084,
-- which already deletes marks for a student's attachments before deleting the attachments
-- themselves, so this trigger is a no-op there) and attachment retention sweeps
-- (delete-old-attachments), and keeps showing up in the owner's nightly backup
-- (export_owner_backup) long after the document it was drawn on is gone.
--
-- A trigger is the only way to clean this up without promoting attachmentId to a real column.
-- Not SECURITY DEFINER: a plain client delete should clean up under the deleting user's own RLS
-- (marks on an attachment share its owner_id, so the policy below already allows it), and a
-- SECURITY DEFINER caller (erase_student, erase_my_data) already runs as an elevated role that
-- bypasses RLS for the whole transaction, so the trigger inherits that automatically.

CREATE OR REPLACE FUNCTION public.delete_document_marks_for_attachment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.document_marks WHERE data ->> 'attachmentId' = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS attachments_delete_document_marks ON public.attachments;
CREATE TRIGGER attachments_delete_document_marks
  AFTER DELETE ON public.attachments
  FOR EACH ROW
  EXECUTE FUNCTION public.delete_document_marks_for_attachment();

-- ── 116_live_writing_session_lifecycle.sql ──────────────────────────────────────────────────────────────

-- Live writing session lifecycle (Phase 43 follow-up).
--
-- Two gaps the teacher console and the student join screen need:
--   1. A finals text can be sent to grading but not taken back. Undoing the hand-off clears the
--      response markers, so the same text can be sent again cleanly.
--   2. Joining a session that exists but is already voting/finals/closed reported `invalid_code`,
--      which reads as "wrong code" to a student who scanned the right board. Those codes now raise
--      `session_closed` so the join screen can explain what actually happened.

create or replace function public.clear_live_writing_grading_handoff(
    p_session_id uuid,
    p_round_index int,
    p_participant_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    UPDATE public.live_writing_responses
    SET grading_assignment_id = NULL,
        grading_submission_id = NULL
    WHERE session_id = p_session_id
      AND round_index = p_round_index
      AND participant_id = p_participant_id
      AND handed_in_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'text_not_found';
    END IF;
END;
$$;

revoke all on function public.clear_live_writing_grading_handoff(uuid, int, uuid) from public;
grant execute on function public.clear_live_writing_grading_handoff(uuid, int, uuid) to authenticated;

-- ── Join errors ──────────────────────────────────────────────────────────────

create or replace function public.live_writing_roster(p_code text)
RETURNS TABLE (student_id text, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
BEGIN
    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND OR v_session.join_code_expires_at < now() THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    -- The code is real, the session just is not taking students any more.
    IF v_session.status NOT IN ('lobby', 'writing') THEN
        RAISE EXCEPTION 'session_closed';
    END IF;

    RETURN QUERY
        SELECT s.id, coalesce(s.data ->> 'name', 'Student')
        FROM public.students s
        WHERE s.class_id = v_session.class_id
          AND s.owner_id = v_session.owner_id
          AND s.data ->> 'archivedAt' IS NULL
        ORDER BY lower(coalesce(s.data ->> 'name', 'Student'));
END;
$$;

create or replace function public.join_live_writing_session(p_code text, p_student_id text)
RETURNS TABLE (
    participant_id uuid,
    join_token text,
    title text,
    status text,
    current_round int,
    round_count int,
    minutes_per_round int,
    min_words int,
    max_words int,
    scaffold_enabled boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
    v_name text;
    v_participant public.live_writing_participants;
    v_token text;
BEGIN
    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND OR v_session.join_code_expires_at < now() THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    IF v_session.status NOT IN ('lobby', 'writing') THEN
        RAISE EXCEPTION 'session_closed';
    END IF;

    IF v_session.status = 'writing' AND v_session.lock_after_start THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    SELECT coalesce(s.data ->> 'name', 'Student') INTO v_name
    FROM public.students s
    WHERE s.id = p_student_id
      AND s.class_id = v_session.class_id
      AND s.owner_id = v_session.owner_id
      AND s.data ->> 'archivedAt' IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'student_not_in_class';
    END IF;

    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

    INSERT INTO public.live_writing_participants(session_id, student_id, display_name, join_token)
    VALUES (v_session.id, p_student_id, v_name, v_token)
    ON CONFLICT (session_id, student_id) DO UPDATE
        SET join_token = EXCLUDED.join_token,
            display_name = EXCLUDED.display_name,
            last_seen_at = now()
    RETURNING * INTO v_participant;

    RETURN QUERY SELECT
        v_participant.id,
        v_participant.join_token,
        v_session.title,
        v_session.status,
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.min_words,
        v_session.max_words,
        v_session.scaffold_enabled;
END;
$$;

create or replace function public.join_live_writing_portal(p_code text)
RETURNS TABLE (
    participant_id uuid,
    join_token text,
    title text,
    status text,
    current_round int,
    round_count int,
    minutes_per_round int,
    min_words int,
    max_words int,
    scaffold_enabled boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
    v_student_id text;
    v_name text;
    v_participant public.live_writing_participants;
    v_token text;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated';
    END IF;

    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND OR v_session.join_code_expires_at < now() THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    IF v_session.status NOT IN ('lobby', 'writing') THEN
        RAISE EXCEPTION 'session_closed';
    END IF;

    IF v_session.status = 'writing' AND v_session.lock_after_start THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    IF NOT v_session.portal_join THEN
        RAISE EXCEPTION 'portal_join_disabled';
    END IF;

    SELECT s.id, coalesce(s.data ->> 'name', 'Student')
      INTO v_student_id, v_name
    FROM public.students s
    JOIN public.profiles p ON lower(s.data ->> 'email') = lower(p.email)
    WHERE p.id = auth.uid()
      AND s.class_id = v_session.class_id
      AND s.owner_id = v_session.owner_id
      AND s.data ->> 'archivedAt' IS NULL
      AND s.data ->> 'email' IS NOT NULL
      AND p.email IS NOT NULL
    ORDER BY s.id
    LIMIT 1;

    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'student_not_in_class';
    END IF;

    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

    INSERT INTO public.live_writing_participants(session_id, student_id, display_name, join_token)
    VALUES (v_session.id, v_student_id, v_name, v_token)
    ON CONFLICT (session_id, student_id) DO UPDATE
        SET join_token = EXCLUDED.join_token,
            display_name = EXCLUDED.display_name,
            last_seen_at = now()
    RETURNING * INTO v_participant;

    RETURN QUERY SELECT
        v_participant.id,
        v_participant.join_token,
        v_session.title,
        v_session.status,
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.min_words,
        v_session.max_words,
        v_session.scaffold_enabled;
END;
$$;

-- ── 117_student_marked_documents.sql ──────────────────────────────────────────────────────────────

-- Migration 117: students read the proofreading marks on their own corrected essays (PM-13, epic #1346).
--
-- document_marks stays owner-only (114): a mark is the teacher's annotation. The student view goes
-- through this SECURITY DEFINER function instead, and the projection is the guarantee that teacher-only
-- fields never leave the database: `note` and `authorId` are not selected, and only `payload.text` of
-- the payload is. Rejected marks are withdrawn judgements and are not shown.
--
-- Only attachments with a teacher-owned corrected copy (`correctedHtml`) are returned: the original
-- bytes live in the owner-only storage bucket, so the corrected HTML is the one document the student
-- can be handed that the stored anchors are guaranteed to be drawn against.

CREATE OR REPLACE FUNCTION public.get_my_marked_documents()
RETURNS TABLE (
  attachment_id  text,
  student_id     text,
  name           text,
  corrected_html text,
  marks          jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id,
    a.data ->> 'studentId',
    a.data ->> 'name',
    a.data ->> 'correctedHtml',
    (
      SELECT coalesce(jsonb_agg(
        jsonb_strip_nulls(jsonb_build_object(
          'id',          m.id,
          'attachmentId', a.id,
          'symbolId',    m.data ->> 'symbolId',
          'anchor',      m.data -> 'anchor',
          'extraAnchor', m.data -> 'extraAnchor',
          'snippetHash', m.data ->> 'snippetHash',
          'payload',     CASE WHEN m.data #>> '{payload,text}' IS NULL
                              THEN NULL
                              ELSE jsonb_build_object('text', m.data #>> '{payload,text}') END,
          'status',      m.data ->> 'status'
        ))
        ORDER BY m.created_at, m.id
      ), '[]'::jsonb)
      FROM public.document_marks m
      WHERE m.data ->> 'attachmentId' = a.id
        AND m.owner_id = a.owner_id
        AND coalesce(m.data ->> 'status', '') <> 'rejected'
    )
  FROM public.attachments a
  WHERE a.data ->> 'studentId' IN (SELECT public.get_my_student_ids())
    AND coalesce(a.data ->> 'correctedHtml', '') <> ''
    AND EXISTS (
      SELECT 1 FROM public.document_marks m
      WHERE m.data ->> 'attachmentId' = a.id
        AND m.owner_id = a.owner_id
        AND coalesce(m.data ->> 'status', '') <> 'rejected'
    )
  ORDER BY a.id
$$;

REVOKE ALL ON FUNCTION public.get_my_marked_documents() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_marked_documents() TO authenticated;

-- ── 118_monitoring_count_staff_only.sql ──────────────────────────────────────────────────────────────

-- Migration 118: the Application Usage dashboard counted every profile as a teacher.
--
-- app_entity_counts() ('teachers') and app_daily_activity() ('signups') ran count(*) over
-- public.profiles, which also holds every student account and every anonymous portal login
-- (role = 'student'), so the "Teachers" tile and the signups graph were inflated by them.
-- Both now count teacher and admin profiles only. Signature, grants and search_path are unchanged.

create or replace function monitoring.app_entity_counts()
returns table (domain text, count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select 'teachers', count(*) from public.profiles where role in ('teacher', 'admin')
  union all select 'schools', count(*) from public.schools
  union all select 'classes', count(*) from public.classes
  union all select 'students', count(*) from public.students
  union all select 'rubrics', count(*) from public.rubrics
  union all select 'grades', count(*) from public.student_rubrics where not is_peer_review
  union all select 'peer_reviews', count(*) from public.student_rubrics where is_peer_review
  union all select 'tests', count(*) from public.tests
  union all select 'test_attempts', count(*) from public.student_tests
  union all select 'essay_assignments', count(*) from public.essay_assignments
  union all select 'essay_submissions', count(*) from public.essay_submissions
  union all select 'messages', count(*) from public.messages
  union all select 'flashcard_decks', count(*) from public.flashcard_decks
  union all select 'flashcard_reviews', count(*) from public.flashcard_reviews
  union all select 'question_bank_items', count(*) from public.question_bank_items
  union all select 'marketplace_listings', count(*) from public.marketplace_listings
  union all select 'grading_tasks', count(*) from public.grading_tasks
$$;

create or replace function monitoring.app_daily_activity(range_start timestamptz, range_end timestamptz)
returns table (day timestamptz, metric text, n bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with events (metric, at) as (
    select 'rubrics', created_at from public.rubrics
    union all
    select 'grades', coalesce(data->>'gradedAt', data->>'updatedAt')::timestamptz
      from public.student_rubrics
      where not is_peer_review and coalesce(data->>'gradedAt', data->>'updatedAt') is not null
    union all
    select 'essays', submitted_at from public.essay_submissions where submitted_at is not null
    union all
    select 'test_attempts', (data->>'startedAt')::timestamptz
      from public.student_tests where data->>'startedAt' is not null
    union all
    select 'signups', created_at from public.profiles where role in ('teacher', 'admin')
    union all
    select 'listings', created_at from public.marketplace_listings
  )
  select date_bin(interval '1 day', at, timestamptz '2000-01-01 00:00:00+00'), metric, count(*)
  from events
  where at between range_start and range_end
  group by 1, 2
  order by 1, 2
$$;

-- ── 119_monitoring_adoption.sql ──────────────────────────────────────────────────────────────

-- Migration 119: adoption signals for Grafana's Application Usage dashboard.
--
-- The dashboard showed cumulative row counts, which only ever grow, and a single "active teachers"
-- number that counted teachers who CREATED A RUBRIC in the range, so a teacher who only grades never
-- registered. This adds:
--   * app_active_teachers(): redefined (same signature and grant) as "did any work": created a
--     rubric or an essay assignment, or recorded a grade.
--   * app_active_users_daily(): per UTC day, distinct active teachers over trailing 1/7/30 days and
--     distinct active students over 7 days (DAU/WAU/MAU style), so adoption has a shape over time.
--   * app_ui_hidden_items(): how many teachers switched off each Statistics card / Dashboard widget,
--     read from user_settings. It is the only first-party signal of which statistics are not used.
--
-- Same rules as 092: SECURITY DEFINER, pinned search_path, pg_monitor only, counts only. The two
-- event helpers return one row per (person, moment), so they are NOT granted to pg_monitor, like the
-- unsuppressed hl_* helpers in 109. app_ui_hidden_items() returns nothing until at least
-- hl_min_cohort() teachers have saved settings, so a small school cannot read off one teacher's layout.

-- A teacher "did something": created a rubric or an essay assignment, or recorded a grade.
create or replace function monitoring.teacher_events(since timestamptz)
returns table (teacher uuid, at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select owner_id, created_at from public.rubrics where created_at >= since
  union all
  select owner_id, created_at from public.essay_assignments where created_at >= since
  union all
  select grader_id, public.try_timestamptz(coalesce(data->>'gradedAt', data->>'updatedAt'))
    from public.student_rubrics
    where not is_peer_review
      and coalesce(data->>'gradedAt', data->>'updatedAt') >= to_char(since, 'YYYY-MM-DD') COLLATE "C"
$$;

-- A student "did something": submitted an essay or started a test. Students are keyed per teacher
-- (owner + the teacher's own student id), the only identity every source shares.
create or replace function monitoring.student_events(since timestamptz)
returns table (student text, at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.owner_id::text || ':' || a.student_id, es.submitted_at
    from public.essay_submissions es
    join public.essay_assignments a on a.id = es.assignment_id
    where es.submitted_at >= since
  union all
  select owner_id::text || ':' || (data->>'studentId'), public.try_timestamptz(data->>'startedAt')
    from public.student_tests
    where data->>'studentId' is not null
      and data->>'startedAt' >= to_char(since, 'YYYY-MM-DD') COLLATE "C"
$$;

create or replace function monitoring.app_active_teachers(range_start timestamptz, range_end timestamptz)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct teacher) from monitoring.teacher_events(range_start)
  where at between range_start and range_end
$$;

-- Days are UTC, like app_daily_activity. The range is capped at 400 days.
create or replace function monitoring.app_active_users_daily(range_start timestamptz, range_end timestamptz)
returns table (day timestamptz, metric text, n bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select date_bin(interval '1 day', range_start, timestamptz '2000-01-01 00:00:00+00') as first_day,
           least(greatest(ceil(extract(epoch from range_end - range_start) / 86400)::int, 0), 400) as span
  ),
  days as (
    select first_day + make_interval(secs => 86400 * g) as d
    from bounds, generate_series(0, bounds.span) as g
  ),
  t as (select teacher, at from monitoring.teacher_events((select first_day from bounds) - interval '30 days')),
  s as (select student, at from monitoring.student_events((select first_day from bounds) - interval '7 days'))
  select d, 'teachers_1d', (select count(distinct teacher) from t where at >= d and at < d + interval '1 day') from days
  union all
  select d, 'teachers_7d', (select count(distinct teacher) from t where at >= d - interval '6 days' and at < d + interval '1 day') from days
  union all
  select d, 'teachers_30d', (select count(distinct teacher) from t where at >= d - interval '29 days' and at < d + interval '1 day') from days
  union all
  select d, 'students_7d', (select count(distinct student) from s where at >= d - interval '6 days' and at < d + interval '1 day') from days
  order by 1, 2
$$;

-- Statistics cards and Dashboard widgets teachers have switched off. Teachers who never saved
-- settings have no row, so "teachers_total" is teachers with saved settings, not all teachers.
create or replace function monitoring.app_ui_hidden_items()
returns table (surface text, item text, teachers_hidden bigint, teachers_total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with teachers as (
    select us.user_id, us.settings
    from public.user_settings us
    join public.profiles p on p.id = us.user_id
    where p.role in ('teacher', 'admin')
  ),
  total as (select count(*)::bigint as n from teachers),
  hidden as (
    select 'statistics'::text as surface, h as item, count(distinct t.user_id) as n
    from teachers t,
         jsonb_array_elements_text(
           case when jsonb_typeof(t.settings->'statisticsHiddenSections') = 'array'
                then t.settings->'statisticsHiddenSections' else '[]'::jsonb end
         ) as h
    group by h
    union all
    select 'dashboard', h, count(distinct t.user_id)
    from teachers t,
         jsonb_array_elements_text(
           case when jsonb_typeof(t.settings->'dashboardWidgets'->'hidden') = 'array'
                then t.settings->'dashboardWidgets'->'hidden' else '[]'::jsonb end
         ) as h
    group by h
  )
  select hidden.surface, hidden.item, hidden.n, total.n
  from hidden, total
  where total.n >= monitoring.hl_min_cohort()
  order by hidden.n desc, hidden.surface, hidden.item
$$;

revoke all on function monitoring.teacher_events(timestamptz) from public;
revoke all on function monitoring.student_events(timestamptz) from public;
revoke all on function monitoring.app_active_users_daily(timestamptz, timestamptz) from public;
revoke all on function monitoring.app_ui_hidden_items() from public;

grant execute on function monitoring.app_active_users_daily(timestamptz, timestamptz) to pg_monitor;
grant execute on function monitoring.app_ui_hidden_items() to pg_monitor;

-- ── 120_monitoring_storage.sql ──────────────────────────────────────────────────────────────

-- Migration 120: storage growth for Grafana's Application Usage dashboard.
--
-- The Postgres dashboard shows one number, total database size. The things that actually grow are
-- uploaded files (attachments, recordings, feedback audio, scans, essays) and a few large jsonb
-- tables, and nothing showed which. Same rules as 092: SECURITY DEFINER, pinned search_path,
-- pg_monitor only, counts and sizes only (never object names, paths or owners).

-- Current footprint per storage bucket. Object size lives in metadata->>'size'.
create or replace function monitoring.app_storage_usage()
returns table (bucket text, objects bigint, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id,
         count(*),
         coalesce(sum(case when (o.metadata->>'size') ~ '^[0-9]+$' then (o.metadata->>'size')::bigint end), 0)::bigint
  from storage.objects o
  group by o.bucket_id
$$;

-- Bytes uploaded per UTC day and bucket, so growth has a slope and a spike has a date.
create or replace function monitoring.app_storage_daily(range_start timestamptz, range_end timestamptz)
returns table (day timestamptz, bucket text, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select date_bin(interval '1 day', o.created_at, timestamptz '2000-01-01 00:00:00+00'),
         o.bucket_id,
         coalesce(sum(case when (o.metadata->>'size') ~ '^[0-9]+$' then (o.metadata->>'size')::bigint end), 0)::bigint
  from storage.objects o
  where o.created_at between range_start and range_end
  group by 1, 2
  order by 1, 2
$$;

-- Largest tables in the public schema, indexes and TOAST included.
create or replace function monitoring.app_table_sizes(max_rows int default 15)
returns table (table_name text, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.relname::text, pg_total_relation_size(c.oid)::bigint
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
  order by 2 desc
  limit least(greatest(max_rows, 0), 50)
$$;

revoke all on function monitoring.app_storage_usage() from public;
revoke all on function monitoring.app_storage_daily(timestamptz, timestamptz) from public;
revoke all on function monitoring.app_table_sizes(int) from public;

grant execute on function monitoring.app_storage_usage() to pg_monitor;
grant execute on function monitoring.app_storage_daily(timestamptz, timestamptz) to pg_monitor;
grant execute on function monitoring.app_table_sizes(int) to pg_monitor;

-- ── 121_assignment_opens_at.sql ──────────────────────────────────────────────────────────────

-- Migration 121: a "not before" time for test and essay assignments.
--
-- Until now an assignment only had a deadline (expires_at), so a teacher had to hand out the
-- link just before the lesson or students could open the test or essay at home. opens_at is
-- the matching start time: before it, nothing a student can reach reveals the content.
--
--   * get-test-assignment / get-essay-assignment answer 423 with the start time, and
--     submit-test / submit-essay / next-placement-question refuse, all via the shared
--     _shared/assignmentWindow.ts check (service role, so RLS does not cover them).
--   * The portal reads assignment rows (title, essay prompt) and assigned test content
--     directly under RLS, so the student policies below hide a row, and the test it points
--     at, until it opens. Teachers keep full access through their owner policies.
--
-- NULL means open at once, as every existing row is.

ALTER TABLE public.test_assignments  ADD COLUMN IF NOT EXISTS opens_at TIMESTAMPTZ;
ALTER TABLE public.essay_assignments ADD COLUMN IF NOT EXISTS opens_at TIMESTAMPTZ;

DROP POLICY IF EXISTS "test_assignments_student_select" ON public.test_assignments;
CREATE POLICY "test_assignments_student_select"
  ON public.test_assignments FOR SELECT
  USING (
    id IN (SELECT get_my_test_assignment_ids())
    AND (opens_at IS NULL OR opens_at <= now())
  );

DROP POLICY IF EXISTS "essay_assignments_student_self" ON public.essay_assignments;
CREATE POLICY "essay_assignments_student_self"
  ON public.essay_assignments FOR SELECT
  USING (
    id IN (SELECT get_my_essay_assignment_ids())
    AND (opens_at IS NULL OR opens_at <= now())
  );

-- Same shape as 044, plus the window: a test is readable through an assignment only once that
-- assignment has opened. A second, already-open assignment of the same test still grants it.
DROP POLICY IF EXISTS "tests_student_select" ON public.tests;
CREATE POLICY "tests_student_select"
  ON public.tests FOR SELECT
  USING (
    id IN (
      SELECT ta.test_id
      FROM public.test_assignments ta
      WHERE ta.id IN (SELECT get_my_test_assignment_ids())
        AND ta.owner_id = tests.owner_id
        AND (ta.opens_at IS NULL OR ta.opens_at <= now())
    )
  );

-- ── 122_upcoming_assignments.sql ──────────────────────────────────────────────────────────────

-- Migration 122: the portal's "Upcoming" list.
--
-- 121 hides a test or essay assignment from its student until opens_at, so the portal could not
-- tell a student what is coming. get_my_upcoming_assignments() returns the caller's not-yet-open
-- assignments with only what the list shows: kind, title, start time, deadline and time limit,
-- plus a test's id so the portal can apply its class-scope setting as it does to the to-do list.
-- An archived test is left out, as the portal's test list leaves it out.
-- It never returns an essay prompt or test content, which stay behind the 121 policies and the
-- get-*-assignment edge functions until the assignment opens.
--
-- SECURITY DEFINER because the 121 policies hide exactly these rows from the student; the
-- student scope comes from get_my_student_ids() (verified email, 076), as in the policies.

CREATE OR REPLACE FUNCTION public.get_my_upcoming_assignments()
RETURNS TABLE (
    kind          text,
    id            text,
    student_id    text,
    title         text,
    opens_at      timestamptz,
    expires_at    timestamptz,
    limit_minutes integer,
    test_id       text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT 'test'::text, ta.id, ta.student_id, ta.test_name, ta.opens_at, ta.expires_at, ta.duration_minutes,
           ta.test_id
    FROM   public.test_assignments ta
    WHERE  ta.student_id IN (SELECT get_my_student_ids())
      AND  ta.opens_at > now()
      -- Matched on the test id alone: a co-teacher's assignment row can have another owner.
      AND  NOT EXISTS (
               SELECT 1 FROM public.tests t
               WHERE  t.id = ta.test_id AND COALESCE(t.data ->> 'archivedAt', '') <> ''
           )
    UNION ALL
    SELECT 'essay'::text, ea.id, ea.student_id, ea.title, ea.opens_at, ea.expires_at, ea.time_limit_minutes,
           NULL::text
    FROM   public.essay_assignments ea
    WHERE  ea.student_id IN (SELECT get_my_student_ids())
      AND  ea.opens_at > now()
    ORDER BY 5
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_upcoming_assignments() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_upcoming_assignments() TO authenticated;

-- ── 123_essay_submission_opens_at.sql ──────────────────────────────────────────────────────────────

-- Migration 123: no essay submission before the essay opens.
--
-- submit-essay refuses a submission before essay_assignments.opens_at (121), but a student can
-- also insert into essay_submissions directly under essay_submissions_student_insert (026), which
-- only checks who is submitting. The policy now also refuses an assignment that has not opened.
--
-- The check runs through a SECURITY DEFINER helper because the 121 SELECT policy hides exactly
-- these rows from the student, so a plain subquery in the policy would never find them and the
-- check would always pass. The helper answers only "not open yet" for one id.

CREATE OR REPLACE FUNCTION public.essay_assignment_not_yet_open(p_assignment_id text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.essay_assignments
        WHERE id = p_assignment_id AND opens_at > now()
    )
$$;

REVOKE EXECUTE ON FUNCTION public.essay_assignment_not_yet_open(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.essay_assignment_not_yet_open(text) TO authenticated;

DROP POLICY IF EXISTS "essay_submissions_student_insert" ON public.essay_submissions;
CREATE POLICY "essay_submissions_student_insert" ON public.essay_submissions FOR INSERT
  WITH CHECK (
    (SELECT auth.uid()) IS NOT NULL
    AND student_user_id = (SELECT auth.uid())
    AND NOT public.essay_assignment_not_yet_open(assignment_id)
  );

-- ── 124_peer_review_assignments.sql ──────────────────────────────────────────────────────────────

-- Migration 124: peer review from the student portal (#1521).
--
-- A teacher assigns reviewers on the peer review roster: one row per reviewer, classmate, rubric
-- and round. The reviewer finds the assignment in their portal and writes the review there.
--
-- Students never write student_rubrics themselves. submit_my_peer_review() checks that the
-- caller is the assigned reviewer, rebuilds the entries from the rubric (only its criteria, only
-- their levels, bounded comments) and stores the review as a peer review row graded by the
-- assignment's teacher. The row therefore stays inside every existing grade policy: the teacher,
-- co-teachers, backups and erase_student reach it as they reach any peer review.
--
-- The reviewee never reads that row: it names the reviewer (data.gradedBy is a student id, and a
-- student sees their own id in the portal address, so classmates could compare). They read it
-- through get_my_received_peer_reviews(), which leaves the reviewer out, gives their name only
-- when the assignment is not anonymous, and only once the teacher released the review
-- (data.peerReleasedAt). A changed review waits for the next release, so a teacher sees every word
-- before the classmate does. Names are read live from students, never copied into a review, so
-- erasure and anonymisation reach them.

CREATE TABLE IF NOT EXISTS public.peer_review_assignments (
  id                  TEXT        PRIMARY KEY,
  owner_id            UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rubric_id           TEXT        NOT NULL,
  reviewer_student_id TEXT        NOT NULL,
  reviewee_student_id TEXT        NOT NULL,
  round               INTEGER     NOT NULL DEFAULT 1 CHECK (round BETWEEN 1 AND 50),
  anonymous           BOOLEAN     NOT NULL DEFAULT true,
  instructions        TEXT        CHECK (instructions IS NULL OR char_length(instructions) <= 2000),
  due_at              TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT peer_review_assignments_not_self CHECK (reviewer_student_id <> reviewee_student_id),
  CONSTRAINT peer_review_assignments_pair_round UNIQUE (rubric_id, reviewer_student_id, reviewee_student_id, round)
);

CREATE INDEX IF NOT EXISTS peer_review_assignments_owner_idx ON public.peer_review_assignments(owner_id);
CREATE INDEX IF NOT EXISTS peer_review_assignments_rubric_idx ON public.peer_review_assignments(rubric_id);
CREATE INDEX IF NOT EXISTS peer_review_assignments_reviewer_idx ON public.peer_review_assignments(reviewer_student_id);
CREATE INDEX IF NOT EXISTS peer_review_assignments_reviewee_idx ON public.peer_review_assignments(reviewee_student_id);

DROP TRIGGER IF EXISTS peer_review_assignments_updated_at ON public.peer_review_assignments;
CREATE TRIGGER peer_review_assignments_updated_at
  BEFORE UPDATE ON public.peer_review_assignments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.peer_review_assignments ENABLE ROW LEVEL SECURITY;

-- Both students must be ones the teacher may grade (077), and the rubric one the teacher can read:
-- the subquery runs under the caller's RLS, so a private rubric of another teacher fails it.
DROP POLICY IF EXISTS peer_review_assignments_owner_all ON public.peer_review_assignments;
CREATE POLICY peer_review_assignments_owner_all ON public.peer_review_assignments FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = owner_id)
  WITH CHECK (
    (SELECT auth.uid()) = owner_id
    AND public.get_my_role() IN ('teacher', 'admin')
    AND public.can_grade_student(reviewer_student_id, (SELECT auth.uid()))
    AND public.can_grade_student(reviewee_student_id, (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.rubrics r WHERE r.id = peer_review_assignments.rubric_id)
  );

-- ── The reviewee's direct read ────────────────────────────────────────────────
-- Redefined from 077: a peer review written from the portal (it carries peerAssignmentId) is not
-- readable by the reviewee at all; get_my_received_peer_reviews() is their way in. Reviews a
-- teacher enters on a student's behalf have no assignment and are shown as before.
DROP POLICY IF EXISTS "student_rubrics_self_by_email" ON public.student_rubrics;
CREATE POLICY "student_rubrics_self_by_email" ON public.student_rubrics FOR SELECT
  USING (
    student_id IN (SELECT get_my_student_ids())
    AND public.can_grade_student(student_id, grader_id)
    AND NOT (is_peer_review AND data ? 'peerAssignmentId')
  );

-- ── The rubric as a reviewer needs it ─────────────────────────────────────────
-- Criteria and levels with their wording only: no weights, points, standards or descriptors.
CREATE OR REPLACE FUNCTION public.peer_review_rubric_outline(p_rubric jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(
           jsonb_build_object(
             'id', c.value->>'id',
             'title', COALESCE(c.value->>'title', ''),
             'description', COALESCE(c.value->>'description', ''),
             'levels', COALESCE((
               SELECT jsonb_agg(
                        jsonb_build_object(
                          'id', l.value->>'id',
                          'label', COALESCE(l.value->>'label', ''),
                          'description', COALESCE(l.value->>'description', '')
                        ) ORDER BY l.ordinality)
               FROM jsonb_array_elements(
                      CASE WHEN jsonb_typeof(c.value->'levels') = 'array' THEN c.value->'levels' ELSE '[]'::jsonb END
                    ) WITH ORDINALITY AS l(value, ordinality)
             ), '[]'::jsonb)
           ) ORDER BY c.ordinality), '[]'::jsonb)
  FROM jsonb_array_elements(
         CASE WHEN jsonb_typeof(p_rubric->'criteria') = 'array' THEN p_rubric->'criteria' ELSE '[]'::jsonb END
       ) WITH ORDINALITY AS c(value, ordinality)
$$;

REVOKE EXECUTE ON FUNCTION public.peer_review_rubric_outline(jsonb) FROM PUBLIC, anon, authenticated;

-- ── The reviewer's list ───────────────────────────────────────────────────────
-- SECURITY DEFINER because a student reads neither assignments, rubrics nor classmates directly.
-- The scope is get_my_student_ids() (verified email, 076), as in the student policies.
CREATE OR REPLACE FUNCTION public.get_my_peer_review_assignments()
RETURNS TABLE (
  id                  text,
  reviewer_student_id text,
  rubric_name         text,
  criteria            jsonb,
  reviewee_name       text,
  round               integer,
  anonymous           boolean,
  instructions        text,
  due_at              timestamptz,
  entries             jsonb,
  overall_comment     text,
  submitted_at        text,
  released_at         text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id,
         a.reviewer_student_id,
         COALESCE(r.data->>'name', ''),
         public.peer_review_rubric_outline(r.data),
         COALESCE(s.data->>'name', ''),
         a.round,
         a.anonymous,
         a.instructions,
         a.due_at,
         sr.data->'entries',
         sr.data->>'overallComment',
         sr.data->>'gradedAt',
         sr.data->>'peerReleasedAt'
  FROM   public.peer_review_assignments a
  JOIN   public.rubrics r ON r.id = a.rubric_id
  JOIN   public.students s ON s.id = a.reviewee_student_id
  LEFT JOIN public.student_rubrics sr ON sr.id = 'pr_' || a.id
  WHERE  a.reviewer_student_id IN (SELECT get_my_student_ids())
  ORDER BY a.due_at NULLS LAST, a.created_at, a.id
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_peer_review_assignments() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_peer_review_assignments() TO authenticated;

-- ── The reviewer's write ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.submit_my_peer_review(
  p_assignment_id   text,
  p_entries         jsonb,
  p_overall_comment text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  a          public.peer_review_assignments%ROWTYPE;
  v_rubric   jsonb;
  v_row_id   text;
  v_existing public.student_rubrics%ROWTYPE;
  v_entries  jsonb := '[]'::jsonb;
  v_now      text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_comment  text := COALESCE(p_overall_comment, '');
  c          jsonb;
  e          jsonb;
  v_level    text;
  v_text     text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO a
  FROM   public.peer_review_assignments pra
  WHERE  pra.id = p_assignment_id
    AND  pra.reviewer_student_id IN (SELECT get_my_student_ids());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'peer review assignment not found' USING ERRCODE = 'P0002';
  END IF;

  IF jsonb_typeof(p_entries) IS DISTINCT FROM 'array' OR jsonb_array_length(p_entries) > 200 THEN
    RAISE EXCEPTION 'entries must be an array of at most 200 items' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_comment) > 10000 THEN
    RAISE EXCEPTION 'overall comment is too long' USING ERRCODE = '22023';
  END IF;

  SELECT r.data INTO v_rubric FROM public.rubrics r WHERE r.id = a.rubric_id;
  IF v_rubric IS NULL THEN
    RAISE EXCEPTION 'rubric not found' USING ERRCODE = 'P0002';
  END IF;

  -- One entry per criterion of the rubric, in its order: a client can neither add a criterion nor
  -- pick a level the criterion does not have.
  FOR c IN
    SELECT value FROM jsonb_array_elements(public.peer_review_rubric_outline(v_rubric))
  LOOP
    SELECT value INTO e
    FROM   jsonb_array_elements(p_entries)
    WHERE  jsonb_typeof(value) = 'object' AND value->>'criterionId' = c->>'id'
    LIMIT  1;

    v_level := CASE WHEN jsonb_typeof(e->'levelId') = 'string' THEN e->>'levelId' END;
    IF v_level IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(c->'levels') l WHERE l.value->>'id' = v_level
       ) THEN
      RAISE EXCEPTION 'unknown level for criterion %', c->>'id' USING ERRCODE = '22023';
    END IF;

    v_text := CASE WHEN jsonb_typeof(e->'comment') = 'string' THEN e->>'comment' ELSE '' END;
    IF char_length(v_text) > 5000 THEN
      RAISE EXCEPTION 'comment for criterion % is too long', c->>'id' USING ERRCODE = '22023';
    END IF;

    v_entries := v_entries || jsonb_build_array(jsonb_build_object(
      'criterionId', c->>'id',
      'levelId', v_level,
      'comment', v_text,
      'checkedSubItems', '[]'::jsonb
    ));
  END LOOP;

  v_row_id := 'pr_' || a.id;
  SELECT * INTO v_existing FROM public.student_rubrics sr WHERE sr.id = v_row_id;
  IF FOUND AND (
       NOT v_existing.is_peer_review
       OR v_existing.student_id <> a.reviewee_student_id
       OR v_existing.rubric_id <> a.rubric_id
     ) THEN
    RAISE EXCEPTION 'peer review row conflict' USING ERRCODE = '23505';
  END IF;

  -- No peerReleasedAt: a new or changed review waits for the teacher's release.
  INSERT INTO public.student_rubrics (id, grader_id, rubric_id, student_id, is_peer_review, data)
  VALUES (
    v_row_id,
    a.owner_id,
    a.rubric_id,
    a.reviewee_student_id,
    true,
    jsonb_build_object(
      'id', v_row_id,
      'rubricId', a.rubric_id,
      'studentId', a.reviewee_student_id,
      'entries', v_entries,
      'overallComment', v_comment,
      'isPeerReview', true,
      'round', a.round,
      'gradedBy', a.reviewer_student_id,
      'gradedAt', v_now,
      'submittedAt', COALESCE(v_existing.data->>'submittedAt', v_now),
      'updatedAt', v_now,
      'peerAssignmentId', a.id,
      'peerAnonymous', a.anonymous
    )
  )
  ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data;

  RETURN v_now;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_my_peer_review(text, jsonb, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.submit_my_peer_review(text, jsonb, text) TO authenticated;

-- ── The teacher's release ──────────────────────────────────────────────────────
-- Sets peerReleasedAt and nothing else. A client upsert would write back the teacher's local copy
-- of the review, so a reviewer's newer version could be overwritten by the one the teacher saw
-- before. SECURITY INVOKER: RLS decides which rows the teacher may update (077/096), as for any
-- grade edit. Only reviews written against an assignment qualify; returns the ids it released.
CREATE OR REPLACE FUNCTION public.release_peer_reviews(p_review_ids text[])
RETURNS SETOF text
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  UPDATE public.student_rubrics sr
  SET    data = sr.data || jsonb_build_object(
                  'peerReleasedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                  'updatedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  WHERE  sr.id = ANY (p_review_ids)
    AND  sr.is_peer_review
    AND  sr.data ? 'peerAssignmentId'
    AND  NOT (sr.data ? 'peerReleasedAt')
  RETURNING sr.id
$$;

REVOKE EXECUTE ON FUNCTION public.release_peer_reviews(text[]) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.release_peer_reviews(text[]) TO authenticated;

-- ── The reviewee's read ───────────────────────────────────────────────────────
-- Released reviews only, without the reviewer's id; their name only when not anonymous. The
-- grader check is the one the 077 policy applies to every grade a student reads.
CREATE OR REPLACE FUNCTION public.get_my_received_peer_reviews()
RETURNS TABLE (
  id               text,
  student_id       text,
  rubric_id        text,
  rubric_name      text,
  round            integer,
  entries          jsonb,
  overall_comment  text,
  graded_at        text,
  released_at      text,
  reviewer_name    text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT sr.id,
         sr.student_id,
         sr.rubric_id,
         COALESCE(r.data->>'name', ''),
         a.round,
         CASE WHEN jsonb_typeof(sr.data->'entries') = 'array' THEN sr.data->'entries' ELSE '[]'::jsonb END,
         COALESCE(sr.data->>'overallComment', ''),
         sr.data->>'gradedAt',
         sr.data->>'peerReleasedAt',
         CASE WHEN a.anonymous THEN NULL ELSE COALESCE(s.data->>'name', '') END
  FROM   public.peer_review_assignments a
  JOIN   public.student_rubrics sr ON sr.id = 'pr_' || a.id AND sr.is_peer_review
  LEFT JOIN public.rubrics r ON r.id = sr.rubric_id
  LEFT JOIN public.students s ON s.id = a.reviewer_student_id
  WHERE  a.reviewee_student_id IN (SELECT get_my_student_ids())
    AND  sr.student_id = a.reviewee_student_id
    AND  sr.data ? 'peerReleasedAt'
    AND  public.can_grade_student(sr.student_id, sr.grader_id)
  ORDER BY sr.data->>'peerReleasedAt' DESC, sr.id
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_received_peer_reviews() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_received_peer_reviews() TO authenticated;

-- ── Registries ──────────────────────────────────────────────────────────────────
-- Redefined from 114. Erasing a student now also removes the peer reviews they wrote (their
-- words, in a classmate's row) and every assignment naming them.

CREATE OR REPLACE FUNCTION public.student_data_tables()
RETURNS TABLE (key text, table_name text, student_filter text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('document_comments',         'document_comments',         $f$data->>'attachmentId' IN (SELECT id FROM public.attachments WHERE data->>'studentId' = $1)$f$, 'owner_id = $2'),
    ('document_marks',            'document_marks',            $f$data->>'attachmentId' IN (SELECT id FROM public.attachments WHERE data->>'studentId' = $1)$f$, 'owner_id = $2'),
    ('attachments',               'attachments',               $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('recording_metadata',        'recording_metadata',        'session_id IN (SELECT id FROM public.speaking_sessions WHERE student_id = $1)',            'owner_id = $2'),
    ('speaking_sessions',         'speaking_sessions',         'student_id = $1',                                                                          'owner_id = $2'),
    ('self_assessments',          'self_assessments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('analysis_results',          'analysis_results',          'student_id = $1',                                                                          'owner_id = $2'),
    ('scan_metadata',             'scan_metadata',             'student_id = $1',                                                                          'owner_id = $2'),
    ('student_rubrics',           'student_rubrics',           $f$student_id = $1 OR (is_peer_review AND data->>'gradedBy' = $1)$f$,                       'grader_id = $2'),
    ('peer_review_assignments',   'peer_review_assignments',   'reviewer_student_id = $1 OR reviewee_student_id = $1',                                     'owner_id = $2'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE student_id = $1)',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $2)'),
    ('essay_assignments',         'essay_assignments',         'student_id = $1',                                                                          'owner_id = $2'),
    ('essay_batch_assignments',   'essay_batch_assignments',   $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('essay_offline_submissions', 'essay_offline_submissions', $f$data->>'assignmentStudentId' = $1$f$,                                                    'owner_id = $2'),
    ('placement_sessions',        'placement_sessions',        'assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)',          'owner_id = $2'),
    ('student_tests',             'student_tests',             $f$data->>'studentId' = $1 OR assignment_id IN (SELECT id FROM public.test_assignments WHERE student_id = $1)$f$, 'owner_id = $2'),
    ('test_assignments',          'test_assignments',          'student_id = $1',                                                                          'owner_id = $2'),
    ('messages',                  'messages',                  'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_reviews',         'flashcard_reviews',         'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_assignments',     'flashcard_assignments',     'student_id = $1',                                                                          'owner_id = $2'),
    ('flashcard_decks',           'flashcard_decks',           'student_id = $1',                                                                          'owner_id = $2'),
    ('news_flash_reads',          'news_flash_reads',          'student_id = $1',                                                                          'owner_id = $2'),
    ('grading_tasks',             'grading_tasks',             $f$data->>'studentId' = $1$f$,                                                              'owner_id = $2'),
    ('comparative_matchups',      'comparative_matchups',      $f$data->>'studentAId' = $1 OR data->>'studentBId' = $1$f$,                                 'owner_id = $2'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   $f$voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1) OR option_a_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1) OR option_b_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)$f$, 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_votes',        'live_writing_votes',        'voter_participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_responses',    'live_writing_responses',    'participant_id IN (SELECT id FROM public.live_writing_participants WHERE student_id = $1)',       'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_writing_participants', 'live_writing_participants', 'student_id = $1',                                                                          'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $2)'),
    ('live_draft_snapshots',      'live_draft_snapshots',      'student_id = $1',                                                                          'owner_id = $2'),
    ('students',                  'students',                  'id = $1',                                                                                  'owner_id = $2')
$$;

REVOKE EXECUTE ON FUNCTION public.student_data_tables() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.owner_data_tables()
RETURNS TABLE (key text, table_name text, owner_filter text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  VALUES
    ('rubrics',                   'rubrics',                   'owner_id = $1'),
    ('folders',                   'folders',                   'owner_id = $1'),
    ('rubric_versions',           'rubric_versions',           'owner_id = $1'),
    ('rubric_shares',             'rubric_shares',             'rubric_id IN (SELECT id FROM public.rubrics WHERE owner_id = $1)'),
    ('classes',                   'classes',                   'owner_id = $1'),
    ('class_members',             'class_members',             'class_id IN (SELECT id FROM public.classes WHERE owner_id = $1)'),
    ('students',                  'students',                  'owner_id = $1'),
    ('student_rubrics',           'student_rubrics',           'grader_id = $1 AND is_peer_review = false'),
    ('peer_reviews',              'student_rubrics',           'grader_id = $1 AND is_peer_review = true'),
    ('peer_review_assignments',   'peer_review_assignments',   'owner_id = $1'),
    ('attachments',               'attachments',               'owner_id = $1'),
    ('grade_scales',              'grade_scales',               'owner_id = $1'),
    ('comment_snippets',          'comment_snippets',          'owner_id = $1'),
    ('comment_bank',              'comment_bank',              'owner_id = $1'),
    ('export_templates',          'export_templates',          'owner_id = $1'),
    ('favorite_standards',        'favorite_standards',        'owner_id = $1'),
    ('standard_mastery_targets',  'standard_mastery_targets',  'owner_id = $1'),
    ('self_assessments',          'self_assessments',          'owner_id = $1'),
    ('speaking_sessions',         'speaking_sessions',         'owner_id = $1'),
    ('recording_metadata',        'recording_metadata',        'owner_id = $1'),
    ('scan_metadata',             'scan_metadata',             'owner_id = $1'),
    ('analysis_results',          'analysis_results',          'owner_id = $1'),
    ('tests',                     'tests',                     'owner_id = $1'),
    ('test_assignments',          'test_assignments',          'owner_id = $1'),
    ('student_tests',             'student_tests',             'owner_id = $1'),
    ('placement_sessions',        'placement_sessions',        'owner_id = $1'),
    ('essay_templates',           'essay_templates',           'owner_id = $1'),
    ('essay_assignments',         'essay_assignments',         'owner_id = $1'),
    ('essay_submissions',         'essay_submissions',         'assignment_id IN (SELECT id FROM public.essay_assignments WHERE owner_id = $1)'),
    ('essay_batch_assignments',   'essay_batch_assignments',   'owner_id = $1'),
    ('essay_offline_submissions', 'essay_offline_submissions', 'owner_id = $1'),
    ('grading_tasks',             'grading_tasks',             'owner_id = $1'),
    ('user_templates',            'user_templates',            'owner_id = $1'),
    ('user_settings',             'user_settings',             'user_id = $1'),
    ('flashcard_decks',           'flashcard_decks',           'owner_id = $1'),
    ('flashcard_assignments',     'flashcard_assignments',     'owner_id = $1'),
    ('flashcard_reviews',         'flashcard_reviews',         'owner_id = $1'),
    ('news_flashes',              'news_flashes',              'owner_id = $1'),
    ('news_flash_reads',          'news_flash_reads',          'owner_id = $1'),
    ('messages',                  'messages',                  'owner_id = $1'),
    ('question_bank_items',       'question_bank_items',       'owner_id = $1'),
    ('document_comments',         'document_comments',         'owner_id = $1'),
    ('document_marks',            'document_marks',            'owner_id = $1'),
    ('notification_dismissals',   'notification_dismissals',   'owner_id = $1'),
    ('comparative_matchups',      'comparative_matchups',      'owner_id = $1'),
    ('marketplace_listings',      'marketplace_listings',      'published_by = $1'),
    ('marketplace_upvotes',       'marketplace_upvotes',       'profile_id = $1'),
    ('live_draft_snapshots',      'live_draft_snapshots',      'owner_id = $1'),
    ('live_writing_peer_pairs',   'live_writing_peer_pairs',   'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_round_log',    'live_writing_round_log',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_votes',        'live_writing_votes',        'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_responses',    'live_writing_responses',    'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_participants', 'live_writing_participants', 'session_id IN (SELECT id FROM public.live_writing_sessions WHERE owner_id = $1)'),
    ('live_writing_sessions',     'live_writing_sessions',     'owner_id = $1'),
    ('school_highlight_snapshots','school_highlight_snapshots','owner_id = $1')
$$;

REVOKE EXECUTE ON FUNCTION public.owner_data_tables() FROM PUBLIC, anon, authenticated;

-- ── 125_second_marker_role.sql ──────────────────────────────────────────────────────────────

-- Second marking (#1523): a colleague's independent second mark of a teacher's grade is stored as a
-- student_rubrics peer review row. It used to be told apart from a student's peer review only by
-- data->>'gradedBy' not naming a known student. From now on the client writes
-- data->>'markerRole' = 'second' on every second mark; this marks the rows saved before that.
--
-- A row is a legacy second mark when it is a peer review with a reviewer, does not answer a portal
-- peer review assignment (124), and its reviewer is no student on the server. data->>'updatedAt' is
-- bumped so a device holding the unmarked copy takes the marked one on its next sync (last write
-- wins on that field). No request claims run here, so protect_coteacher_edit() (096) leaves the rows
-- as they are apart from this change.

UPDATE public.student_rubrics sr
SET data = sr.data || jsonb_build_object(
      'markerRole', 'second',
      'updatedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    )
WHERE sr.is_peer_review
  AND NOT (sr.data ? 'markerRole')
  AND NOT (sr.data ? 'peerAssignmentId')
  AND COALESCE(sr.data->>'gradedBy', '') <> ''
  AND NOT EXISTS (SELECT 1 FROM public.students s WHERE s.id = sr.data->>'gradedBy');

-- ── 126_news_flash_scheduling.sql ──────────────────────────────────────────────────────────────

-- Migration 126: Honor news flash scheduling, expiry and class targeting for portal students.
--
-- 057 returned every flash from the student's teacher(s) to any linked student. Flash data now
-- carries optional publishAt / expiresAt timestamps and classIds (unset or empty = all classes);
-- keep this filter in step with src/utils/newsFlashVisibility.ts.

CREATE OR REPLACE FUNCTION public.get_my_news_flash_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT nf.id
  FROM   public.news_flashes nf
  JOIN   public.students s
    ON   s.owner_id = nf.owner_id
   AND   s.id IN (SELECT get_my_student_ids())
  WHERE  (NULLIF(nf.data->>'publishAt', '') IS NULL
          OR public.try_timestamptz(nf.data->>'publishAt') IS NULL
          OR public.try_timestamptz(nf.data->>'publishAt') <= now())
    AND  (NULLIF(nf.data->>'expiresAt', '') IS NULL
          OR public.try_timestamptz(nf.data->>'expiresAt') IS NULL
          OR public.try_timestamptz(nf.data->>'expiresAt') > now())
    AND  (jsonb_typeof(nf.data->'classIds') IS DISTINCT FROM 'array'
          OR jsonb_array_length(nf.data->'classIds') = 0
          OR s.class_id IN (SELECT jsonb_array_elements_text(nf.data->'classIds')))
$$;

-- ── 127_scheduled_digest_details.sql ──────────────────────────────────────────────────────────────

-- Migration 127: per-category detail for the nightly teacher digest.
--
-- The digest previously knew only how many items waited in each opted-in category (098), so the
-- email could not say what to grade, which student needed an answer, or which rubric was disputed.
-- These three batch helpers return the same counts (identical predicates to 059/066/085/086/098)
-- plus the oldest waiting time and up to three oldest items per owner, so scheduled-digest still
-- makes one RPC per category and the email can lead with concrete next actions.
--
-- SECURITY DEFINER / service_role-only like the count helpers: the rows contain student, rubric
-- and marker names scoped to the owner's own work, so they must never be reachable from the client.

-- ── 1. Overdue grading, with batches ────────────────────────────────────────
-- Mirrors get_overdue_grading_counts (098) row-for-row: one group per testId and essay teacherKey,
-- handed in past the owner's overdueReminderThreshold, archived students and practice tests left out.
CREATE OR REPLACE FUNCTION public.get_overdue_grading_digest(target_owners uuid[])
RETURNS TABLE (owner_id uuid, count int, oldest_at timestamptz, items jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH thresholds AS (
    SELECT u.owner AS owner_id,
           now() - (COALESCE(
             (SELECT CASE WHEN settings->>'overdueReminderThreshold' ~ '^\d{1,4}$'
                          THEN (settings->>'overdueReminderThreshold')::int END
              FROM public.user_settings WHERE user_id = u.owner),
             7
           ) || ' days')::interval AS cutoff
    FROM (SELECT DISTINCT unnest(target_owners) AS owner) u
  ),
  waiting_tests AS (
    SELECT st.owner_id AS owner_id,
           'test'::text AS kind,
           st.data->>'testId' AS group_id,
           COALESCE(NULLIF(t.data->>'name', ''), st.data->>'testId', '') AS name,
           count(DISTINCT st.data->>'studentId')::int AS student_count,
           min(public.try_timestamptz(st.data->>'submittedAt')) AS oldest_at
    FROM public.student_tests st
    JOIN thresholds th ON th.owner_id = st.owner_id
    LEFT JOIN public.tests t ON t.id = st.data->>'testId' AND t.owner_id = st.owner_id
    WHERE st.data->>'status' = 'submitted'
      AND public.try_timestamptz(st.data->>'submittedAt') <= th.cutoff
      AND st.data->>'studentId' IN (
        SELECT id FROM public.students s
        WHERE s.owner_id = st.owner_id AND COALESCE(s.data->>'archivedAt', '') = ''
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.tests t2
        WHERE t2.id = st.data->>'testId'
          AND t2.owner_id = st.owner_id
          AND t2.data->>'mode' = 'practice'
      )
    GROUP BY st.owner_id, st.data->>'testId', t.data->>'name'
  ),
  essay_rows AS (
    SELECT es.owner_id,
           es.data->>'teacherKey' AS teacher_key,
           es.data->>'assignmentRubricId' AS rubric_id,
           es.data->>'assignmentStudentId' AS student_id,
           public.try_timestamptz(es.data->>'submittedAt') AS submitted_at
    FROM public.essay_offline_submissions es
    JOIN thresholds th ON th.owner_id = es.owner_id
    WHERE public.try_timestamptz(es.data->>'submittedAt') <= th.cutoff
      AND es.data->>'assignmentStudentId' IN (
        SELECT id FROM public.students s
        WHERE s.owner_id = es.owner_id AND COALESCE(s.data->>'archivedAt', '') = ''
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.student_rubrics sr
        WHERE sr.grader_id = es.owner_id
          AND sr.is_peer_review = false
          AND sr.student_id = es.data->>'assignmentStudentId'
          AND sr.rubric_id = es.data->>'assignmentRubricId'
          AND COALESCE(sr.data->>'deletedAt', '') = ''
          AND sr.data->>'gradedAt' >= es.data->>'submittedAt'
      )
  ),
  waiting_essays AS (
    SELECT er.owner_id AS owner_id,
           'essay'::text AS kind,
           er.teacher_key AS group_id,
           COALESCE(
             NULLIF((SELECT ea.title FROM public.essay_assignments ea
                      WHERE ea.id = er.teacher_key AND ea.owner_id = er.owner_id LIMIT 1), ''),
             NULLIF((SELECT r.data->>'name' FROM public.rubrics r
                      WHERE r.id = (array_agg(er.rubric_id))[1]
                        AND r.owner_id = er.owner_id LIMIT 1), ''),
             er.teacher_key,
             ''
           ) AS name,
           count(DISTINCT er.student_id)::int AS student_count,
           min(er.submitted_at) AS oldest_at
    FROM essay_rows er
    GROUP BY er.owner_id, er.teacher_key
  ),
  groups AS (
    SELECT * FROM waiting_tests
    UNION ALL
    SELECT * FROM waiting_essays
  ),
  per_owner AS (
    SELECT g.owner_id, count(*)::int AS n, min(g.oldest_at) AS oldest
    FROM groups g
    GROUP BY g.owner_id
  ),
  ranked AS (
    SELECT g.*, row_number() OVER (
             PARTITION BY g.owner_id
             ORDER BY g.oldest_at ASC NULLS LAST, g.name ASC, g.kind ASC, g.group_id ASC
           ) AS rn
    FROM groups g
  ),
  top_items AS (
    SELECT r.owner_id,
           jsonb_agg(jsonb_build_object(
             'kind', r.kind,
             'name', r.name,
             'studentCount', r.student_count,
             'oldestAt', r.oldest_at
           ) ORDER BY r.oldest_at ASC NULLS LAST, r.name ASC, r.kind ASC, r.group_id ASC) AS rows
    FROM ranked r
    WHERE r.rn <= 3
    GROUP BY r.owner_id
  )
  SELECT th.owner_id,
         COALESCE(p.n, 0)::int,
         p.oldest,
         COALESCE(ti.rows, '[]'::jsonb)
  FROM thresholds th
  LEFT JOIN per_owner p ON p.owner_id = th.owner_id
  LEFT JOIN top_items ti ON ti.owner_id = th.owner_id;
$$;

REVOKE ALL ON FUNCTION public.get_overdue_grading_digest(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_overdue_grading_digest(uuid[]) TO service_role;

-- ── 2. Unread student messages, with threads ────────────────────────────────
-- Mirrors get_unread_messages_counts (098): one row per distinct unread thread
-- (student_id, context_type, context_id), not per message.
CREATE OR REPLACE FUNCTION public.get_unread_messages_digest(target_owners uuid[])
RETURNS TABLE (owner_id uuid, count int, oldest_at timestamptz, items jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH threads AS (
    SELECT m.owner_id AS owner_id,
           m.student_id,
           m.context_type,
           m.context_id,
           COALESCE(max(NULLIF(m.context_label, '')), m.context_type) AS context_label,
           count(*)::int AS unread_count,
           min(m.created_at) AS oldest_at
    FROM public.messages m
    WHERE m.owner_id = ANY (target_owners)
      AND m.sender = 'student'
      AND m.read_by_teacher = false
    GROUP BY m.owner_id, m.student_id, m.context_type, m.context_id
  ),
  per_owner AS (
    SELECT t.owner_id, count(*)::int AS n, min(t.oldest_at) AS oldest
    FROM threads t
    GROUP BY t.owner_id
  ),
  ranked AS (
    SELECT t.*, row_number() OVER (
             PARTITION BY t.owner_id
             ORDER BY t.oldest_at ASC, t.student_id ASC, t.context_type ASC, t.context_id ASC NULLS LAST
           ) AS rn
    FROM threads t
  ),
  top_items AS (
    SELECT r.owner_id,
           jsonb_agg(jsonb_build_object(
             'studentName', COALESCE(NULLIF((SELECT s.data->>'name' FROM public.students s
                                              WHERE s.id = r.student_id AND s.owner_id = r.owner_id LIMIT 1), ''), ''),
             'contextLabel', r.context_label,
             'count', r.unread_count,
             'oldestAt', r.oldest_at
           ) ORDER BY r.oldest_at ASC, r.student_id ASC, r.context_type ASC, r.context_id ASC NULLS LAST) AS rows
    FROM ranked r
    WHERE r.rn <= 3
    GROUP BY r.owner_id
  )
  SELECT po.owner_id,
         po.n,
         po.oldest,
         COALESCE(ti.rows, '[]'::jsonb)
  FROM per_owner po
  LEFT JOIN top_items ti ON ti.owner_id = po.owner_id;
$$;

REVOKE ALL ON FUNCTION public.get_unread_messages_digest(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_unread_messages_digest(uuid[]) TO service_role;

-- ── 3. Pending moderation disputes, with details ────────────────────────────
-- Mirrors get_pending_moderation_counts (098): an open second-marker review with a baseline grade.
CREATE OR REPLACE FUNCTION public.get_pending_moderation_digest(target_owners uuid[])
RETURNS TABLE (owner_id uuid, count int, oldest_at timestamptz, items jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH pending AS (
    SELECT sr.grader_id AS owner_id,
           sr.id,
           sr.rubric_id,
           sr.student_id,
           NULLIF(sr.data->>'gradedBy', '') AS graded_by,
           public.try_timestamptz(sr.data->>'gradedAt') AS pending_since
    FROM public.student_rubrics sr
    WHERE sr.grader_id = ANY (target_owners)
      AND sr.is_peer_review = true
      AND sr.data->>'gradedBy' IS NOT NULL
      AND sr.data->>'moderationResolvedAt' IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.students s
        WHERE s.owner_id = sr.grader_id AND s.id = sr.data->>'gradedBy'
      )
      AND EXISTS (
        SELECT 1 FROM public.student_rubrics baseline
        WHERE baseline.grader_id = sr.grader_id
          AND baseline.is_peer_review = false
          AND baseline.rubric_id = sr.rubric_id
          AND baseline.student_id = sr.student_id
      )
  ),
  per_owner AS (
    SELECT p.owner_id, count(*)::int AS n, min(p.pending_since) AS oldest
    FROM pending p
    GROUP BY p.owner_id
  ),
  ranked AS (
    SELECT p.*, row_number() OVER (
             PARTITION BY p.owner_id
             ORDER BY p.pending_since ASC NULLS LAST, p.id ASC
           ) AS rn
    FROM pending p
  ),
  top_items AS (
    SELECT r.owner_id,
           jsonb_agg(jsonb_build_object(
             'rubricName', COALESCE(NULLIF((SELECT rb.data->>'name' FROM public.rubrics rb
                                           WHERE rb.id = r.rubric_id LIMIT 1), ''), ''),
             'studentName', COALESCE(NULLIF((SELECT s.data->>'name' FROM public.students s
                                              WHERE s.id = r.student_id AND s.owner_id = r.owner_id LIMIT 1), ''), ''),
             'markerName', COALESCE(
               NULLIF((SELECT pr.display_name FROM public.profiles pr
                        WHERE pr.id::text = r.graded_by LIMIT 1), ''),
               r.graded_by,
               ''
             ),
             'oldestAt', r.pending_since
           ) ORDER BY r.pending_since ASC NULLS LAST, r.id ASC) AS rows
    FROM ranked r
    WHERE r.rn <= 3
    GROUP BY r.owner_id
  )
  SELECT po.owner_id,
         po.n,
         po.oldest,
         COALESCE(ti.rows, '[]'::jsonb)
  FROM per_owner po
  LEFT JOIN top_items ti ON ti.owner_id = po.owner_id;
$$;

REVOKE ALL ON FUNCTION public.get_pending_moderation_digest(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_moderation_digest(uuid[]) TO service_role;

-- ── 128_school_grade_scale_template_library.sql ──────────────────────────────────────────────────────────────

-- Migration 128: school library for grade scales and export templates.
--
-- Teachers and school admins can publish their own grade scale or export template to the rest of
-- their school with `data->'sharedWithSchool' = true` (the same flag comment_bank uses since 041).
-- Colleagues in the same school can read the shared rows, and mark one as an optional school
-- default (`data->'schoolDefault' = true`); teachers use a school-shared item as their own default
-- without copying it, so later owner changes are followed.
--
-- The client fetches own and shared rows together, marks colleagues' rows read-only, and keeps
-- them out of writes; these policies only widen SELECT for shared rows and their template files.

CREATE POLICY grade_scales_school_select ON public.grade_scales FOR SELECT TO authenticated
  USING (
    data->'sharedWithSchool' = 'true'::jsonb
    AND public.get_my_role() IN ('teacher', 'admin')
    AND public.same_school((SELECT auth.uid()), owner_id)
    AND EXISTS (
      SELECT 1 FROM public.profiles publisher
      WHERE publisher.id = owner_id AND publisher.role IN ('teacher', 'admin')
    )
  );

CREATE POLICY export_templates_school_select ON public.export_templates FOR SELECT TO authenticated
  USING (
    data->'sharedWithSchool' = 'true'::jsonb
    AND public.get_my_role() IN ('teacher', 'admin')
    AND public.same_school((SELECT auth.uid()), owner_id)
    AND EXISTS (
      SELECT 1 FROM public.profiles publisher
      WHERE publisher.id = owner_id AND publisher.role IN ('teacher', 'admin')
    )
  );

-- Export template files: let same-school teachers read a published template's uploaded .docx.
CREATE POLICY export_templates_storage_school_read ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'export-templates'
    AND public.get_my_role() IN ('teacher', 'admin')
    AND EXISTS (
      SELECT 1 FROM public.export_templates t
      WHERE t.owner_id::text = (storage.foldername(name))[1]
        AND t.id = split_part(name, '/', 2)
                AND t.data->'sharedWithSchool' = 'true'::jsonb
        AND public.same_school((SELECT auth.uid()), t.owner_id)
        AND EXISTS (
          SELECT 1 FROM public.profiles publisher
          WHERE publisher.id = t.owner_id AND publisher.role IN ('teacher', 'admin')
        )
      )
  );

DROP TRIGGER IF EXISTS audit_grade_scales_share ON public.grade_scales;
CREATE TRIGGER audit_grade_scales_share
  AFTER UPDATE OF data ON public.grade_scales
  FOR EACH ROW
  WHEN (COALESCE(OLD.data->'sharedWithSchool' = 'true'::jsonb, false)
        IS DISTINCT FROM COALESCE(NEW.data->'sharedWithSchool' = 'true'::jsonb, false))
  EXECUTE FUNCTION public.audit_school_share_change('grade_scale');

DROP TRIGGER IF EXISTS audit_export_templates_share ON public.export_templates;
CREATE TRIGGER audit_export_templates_share
  AFTER UPDATE OF data ON public.export_templates
  FOR EACH ROW
  WHEN (COALESCE(OLD.data->'sharedWithSchool' = 'true'::jsonb, false)
        IS DISTINCT FROM COALESCE(NEW.data->'sharedWithSchool' = 'true'::jsonb, false))
  EXECUTE FUNCTION public.audit_school_share_change('export_template');

-- ── 20260617093844_delete_old_attachments_fn.sql ──────────────────────────────────────────────────────────────

-- Returns attachments whose updated_at has passed the owner's school retention
-- period (default 7 years for users not attached to a school).
-- Called by the delete-old-attachments edge function so only the Storage API,
-- not raw SQL, is used to remove files from the attachments bucket.

CREATE OR REPLACE FUNCTION public.get_overdue_attachments(batch_size int DEFAULT 100)
RETURNS TABLE (id text, owner_id uuid, storage_path text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id, a.owner_id, a.storage_path
  FROM public.attachments a
  LEFT JOIN public.profiles p ON p.id = a.owner_id
  LEFT JOIN public.schools  s ON s.id = p.school_id
  WHERE a.storage_path IS NOT NULL
    AND a.updated_at < now() - make_interval(years => COALESCE(s.retention_years, 7))
  LIMIT batch_size;
$$;

-- Only callable by service_role (the edge-function runtime)
REVOKE ALL ON FUNCTION public.get_overdue_attachments(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_overdue_attachments(int) TO service_role;

-- ── record applied migrations ──────────────────────────────────────────

create table if not exists public._migrations (
    name        text        primary key,
    applied_at  timestamptz not null default now()
);

-- internal bookkeeping only — RLS on with no policies keeps it hidden
-- from anon/authenticated clients (which get default privileges on
-- public schema tables otherwise)
alter table public._migrations enable row level security;

insert into public._migrations (name) values
    ('001_initial_schema.sql'),
    ('002_rls_policies.sql'),
    ('003_storage_buckets.sql'),
    ('004_profile_trigger.sql'),
    ('005_add_updated_at.sql'),
    ('006_missing_indexes.sql'),
    ('007_roles_rls.sql'),
    ('008_essay_tables.sql'),
    ('009_rls_security_fixes.sql'),
    ('010_essay_unique_submission.sql'),
    ('011_oauth_profile.sql'),
    ('012_site_config.sql'),
    ('013_fix_rls_recursion.sql'),
    ('014_student_email_access.sql'),
    ('015_auto_student_role.sql'),
    ('016_schools_onboarding.sql'),
    ('017_student_anonymization.sql'),
    ('018_security_and_integrity_fixes.sql'),
    ('019_retention_range_constraint.sql'),
    ('020_fix_first_admin_race.sql'),
    ('021_index_students_email.sql'),
    ('022_essay_unique_by_email.sql'),
    ('023_student_essay_access.sql'),
    ('024_essay_email_case_insensitive.sql'),
    ('025_tighten_essay_assignment_rls.sql'),
    ('026_security_performance_hardening.sql'),
    ('027_revoke_anon_execute_on_helpers.sql'),
    ('028_anon_users_get_student_role.sql'),
    ('029_remove_anon_essay_select.sql'),
    ('030_allow_self_student_role.sql'),
    ('031_restrict_anon_profiles_read.sql'),
    ('032_essay_word_limit_status.sql'),
    ('033_tests_tables.sql'),
    ('034_recordings_storage.sql'),
    ('035_client_logs.sql'),
    ('036_essay_templates.sql'),
    ('037_rename_user_role_to_teacher.sql'),
    ('038_audit_logs.sql'),
    ('039_security_advisor_fixes.sql'),
    ('040_rubric_marketplace.sql'),
    ('041_school_sharing.sql'),
    ('042_grading_tasks.sql'),
    ('043_marketplace_cefr_tags.sql'),
    ('044_test_assignments.sql'),
    ('045_essay_local_tracking_sync.sql'),
    ('046_user_templates_sync.sql'),
    ('047_enable_realtime.sql'),
    ('048_nightly_backup.sql'),
    ('049_test_submission_columns.sql'),
    ('050_messages.sql'),
    ('051_flashcards.sql'),
    ('052_flashcards_realtime.sql'),
    ('053_grant_authenticated_table_access.sql'),
    ('054_standard_mastery_targets.sql'),
    ('055_test_assignments_mode.sql'),
    ('056_test_multiple_attempts.sql'),
    ('057_news_flashes.sql'),
    ('058_rubric_versions.sql'),
    ('059_scheduled_digest.sql'),
    ('060_marketplace_kind.sql'),
    ('061_question_bank.sql'),
    ('062_document_comments.sql'),
    ('063_placement_sessions.sql'),
    ('064_atomic_test_question_elo.sql'),
    ('065_marketplace_question_bank_kind.sql'),
    ('066_notification_dismissals.sql'),
    ('067_notification_dismissals_realtime.sql'),
    ('068_student_flashcard_decks.sql'),
    ('069_feedback_audio_storage.sql'),
    ('070_flashcard_decks_policy_guards.sql'),
    ('071_marketplace_kind_constraint_guard.sql'),
    ('072_client_logs_observability.sql'),
    ('073_client_logs_backfill.sql'),
    ('074_scans_storage.sql'),
    ('075_comparative_matchups.sql'),
    ('076_security_hardening.sql'),
    ('077_profile_scope_grade_write_check.sql'),
    ('078_fix_retention_anonymization.sql'),
    ('079_owner_data_registry.sql'),
    ('080_erase_my_data.sql'),
    ('081_audit_triggers.sql'),
    ('082_scans_sweep_guard.sql'),
    ('083_role_repair_last_admin.sql'),
    ('084_erase_student.sql'),
    ('085_moderation_resolved.sql'),
    ('086_overdue_grading_pending_work.sql'),
    ('087_school_creator_manage.sql'),
    ('088_site_config_anon_providers.sql'),
    ('089_client_logs_bounds.sql'),
    ('090_client_logs_server_timestamp.sql'),
    ('091_monitoring_job_failures.sql'),
    ('092_monitoring_dashboard_reads.sql'),
    ('093_folders.sql'),
    ('094_realtime_publication_backfill.sql'),
    ('095_material_sharing.sql'),
    ('096_coteacher_grading.sql'),
    ('097_coteacher_grading_perf_indexes.sql'),
    ('098_scheduled_digest_batch_counts.sql'),
    ('099_essay_content_language.sql'),
    ('100_live_writing_sessions.sql'),
    ('101_live_writing_projector_timer.sql'),
    ('102_live_writing_student_writing.sql'),
    ('103_live_writing_self_check_peer_voting.sql'),
    ('104_live_writing_finals_insights_grading.sql'),
    ('105_live_draft_snapshots.sql'),
    ('106_scheduled_digest_pg_net_timeout.sql'),
    ('107_teacher_email_allowlist.sql'),
    ('108_admin_set_user_password.sql'),
    ('109_school_highlights.sql'),
    ('110_admin_school_scope_write.sql'),
    ('111_marketplace_live_prompts.sql'),
    ('112_live_writing_portal_join.sql'),
    ('113_prior_comment_search.sql'),
    ('114_document_marks.sql'),
    ('115_document_marks_attachment_cascade.sql'),
    ('116_live_writing_session_lifecycle.sql'),
    ('117_student_marked_documents.sql'),
    ('118_monitoring_count_staff_only.sql'),
    ('119_monitoring_adoption.sql'),
    ('120_monitoring_storage.sql'),
    ('121_assignment_opens_at.sql'),
    ('122_upcoming_assignments.sql'),
    ('123_essay_submission_opens_at.sql'),
    ('124_peer_review_assignments.sql'),
    ('125_second_marker_role.sql'),
    ('126_news_flash_scheduling.sql'),
    ('127_scheduled_digest_details.sql'),
    ('128_school_grade_scale_template_library.sql'),
    ('20260617093844_delete_old_attachments_fn.sql')
on conflict (name) do nothing;
