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
