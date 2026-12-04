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
