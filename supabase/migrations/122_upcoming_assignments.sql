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
