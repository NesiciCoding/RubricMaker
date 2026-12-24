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
