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
