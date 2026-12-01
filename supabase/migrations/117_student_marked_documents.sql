-- Migration 117: a student's read-only view of the proofreading marks on their own work
-- (roadmap PM-13, epic #1346). Feedback only: nothing here lets a student write a mark, edit a
-- document or see the teacher's corrected copy.
--
-- document_marks (114) and the attachments bucket stay owner-only. A student reaches exactly two
-- things, both through narrow SECURITY DEFINER functions rather than a widened table policy:
--
--   * get_my_marked_documents() — the marks on the caller's own HTML documents, and only for a
--     document the teacher released (`attachments.data->>'marksSharedAt'`, set from the grading
--     view). A policy on the tables would expose the whole jsonb row, including the teacher's
--     corrected copy and a mark's suggested replacement.
--   * a storage read policy for the original file of those same documents, so the page can render
--     the words the marks are anchored on. The path list comes from the same function, so the two
--     can never disagree about what is released.
--
-- What a mark carries out of the function is chosen field by field. Left out on purpose: the
-- author, `payload` (the suggested replacement — a feedback view asks the student to find the fix),
-- `appliedEdit` and anything unknown a later client version adds. Withdrawn (`rejected`) marks are
-- never returned. A mark only counts when its row has the same owner as the attachment, so a
-- teacher cannot attach marks to a colleague's document by writing an attachmentId.

CREATE OR REPLACE FUNCTION public.try_numeric(p_value text)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  RETURN p_value::numeric;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- Internal helper (the SECURITY DEFINER function below runs as its owner): not callable by clients.
REVOKE ALL ON FUNCTION public.try_numeric(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_marked_documents()
RETURNS TABLE (attachment_id text, student_id text, name text, storage_path text, shared_at text, marks jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id,
         a.data ->> 'studentId',
         a.data ->> 'name',
         a.storage_path,
         a.data ->> 'marksSharedAt',
         jsonb_agg(
           jsonb_build_object(
             'id',          m.id,
             'attachmentId', a.id,
             'symbolId',    m.data -> 'symbolId',
             'anchor',      m.data -> 'anchor',
             'extraAnchor', m.data -> 'extraAnchor',
             'status',      m.data -> 'status',
             'note',        m.data -> 'note',
             'snippetHash', m.data -> 'snippetHash',
             'createdAt',   m.data -> 'createdAt'
           )
           ORDER BY public.try_numeric(m.data -> 'anchor' ->> 'from') NULLS LAST, m.id
         )
  FROM   public.attachments a
  JOIN   public.document_marks m
           ON  m.data ->> 'attachmentId' = a.id
           AND m.owner_id = a.owner_id
  WHERE  a.data ->> 'studentId' IN (SELECT public.get_my_student_ids())
    AND  a.data ->> 'marksSharedAt' IS NOT NULL
    AND  a.storage_path IS NOT NULL
    AND  (a.data ->> 'mimeType' = 'text/html' OR lower(a.data ->> 'name') LIKE '%.html')
    AND  coalesce(m.data ->> 'status', 'noted') <> 'rejected'
  GROUP BY a.id, a.data ->> 'studentId', a.data ->> 'name', a.storage_path, a.data ->> 'marksSharedAt'
$$;

REVOKE ALL ON FUNCTION public.get_my_marked_documents() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_marked_documents() TO authenticated;

-- Storage paths of the released documents, for the policy below. A separate function so the
-- policy's subquery is a plain set of text and not a jsonb-building query per object.
CREATE OR REPLACE FUNCTION public.get_my_marked_document_paths()
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.storage_path FROM public.get_my_marked_documents() d
$$;

REVOKE ALL ON FUNCTION public.get_my_marked_document_paths() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_my_marked_document_paths() TO authenticated;

DROP POLICY IF EXISTS "attachments_storage_student_marked_select" ON storage.objects;
CREATE POLICY "attachments_storage_student_marked_select"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'attachments'
    AND name IN (SELECT public.get_my_marked_document_paths())
  );
