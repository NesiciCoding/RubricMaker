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
