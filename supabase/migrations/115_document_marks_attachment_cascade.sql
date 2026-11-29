-- Migration 112: cascade attachment deletion to its document marks (roadmap PM-03).
--
-- document_marks.data->>'attachmentId' is a reference embedded in the jsonb doc, not a real FK
-- column (111 only indexes it) — the same shape document_comments (062) uses, and the same gap:
-- deleting an attachment left its marks behind. An orphaned mark survives erase_student() (084,
-- which already deletes marks for a student's attachments before deleting the attachments
-- themselves, so this trigger is a no-op there) and attachment retention sweeps
-- (delete-old-attachments), and keeps showing up in the owner's nightly backup
-- (export_owner_backup) long after the document it was drawn on is gone.
--
-- A trigger is the only way to clean this up without promoting attachmentId to a real column.
-- Not SECURITY DEFINER: a plain client delete should clean up under the deleting user's own RLS
-- (marks on an attachment share its owner_id, so the policy below already allows it), and a
-- SECURITY DEFINER caller (erase_student, erase_my_data) already runs as an elevated role that
-- bypasses RLS for the whole transaction, so the trigger inherits that automatically.

CREATE OR REPLACE FUNCTION public.delete_document_marks_for_attachment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.document_marks WHERE data ->> 'attachmentId' = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS attachments_delete_document_marks ON public.attachments;
CREATE TRIGGER attachments_delete_document_marks
  AFTER DELETE ON public.attachments
  FOR EACH ROW
  EXECUTE FUNCTION public.delete_document_marks_for_attachment();
