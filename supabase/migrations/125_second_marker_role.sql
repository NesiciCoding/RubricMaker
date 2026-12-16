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
