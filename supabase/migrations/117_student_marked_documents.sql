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
