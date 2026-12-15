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
