-- Migration 128: school library for grade scales and export templates.
--
-- Teachers and school admins can publish their own grade scale or export template to the rest of
-- their school with `data->'sharedWithSchool' = true` (the same flag comment_bank uses since 041).
-- Colleagues in the same school can read the shared rows, and mark one as an optional school
-- default (`data->'schoolDefault' = true`); teachers use a school-shared item as their own default
-- without copying it, so later owner changes are followed.
--
-- The client fetches own and shared rows together, marks colleagues' rows read-only, and keeps
-- them out of writes; these policies only widen SELECT for shared rows and their template files.

CREATE POLICY grade_scales_school_select ON public.grade_scales FOR SELECT TO authenticated
  USING (
    data->'sharedWithSchool' = 'true'::jsonb
    AND public.get_my_role() IN ('teacher', 'admin')
    AND public.same_school((SELECT auth.uid()), owner_id)
    AND EXISTS (
      SELECT 1 FROM public.profiles publisher
      WHERE publisher.id = owner_id AND publisher.role IN ('teacher', 'admin')
    )
  );

CREATE POLICY export_templates_school_select ON public.export_templates FOR SELECT TO authenticated
  USING (
    data->'sharedWithSchool' = 'true'::jsonb
    AND public.get_my_role() IN ('teacher', 'admin')
    AND public.same_school((SELECT auth.uid()), owner_id)
    AND EXISTS (
      SELECT 1 FROM public.profiles publisher
      WHERE publisher.id = owner_id AND publisher.role IN ('teacher', 'admin')
    )
  );

-- Export template files: let same-school teachers read a published template's uploaded .docx.
CREATE POLICY export_templates_storage_school_read ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'export-templates'
    AND public.get_my_role() IN ('teacher', 'admin')
    AND EXISTS (
      SELECT 1 FROM public.export_templates t
      WHERE t.owner_id::text = (storage.foldername(name))[1]
        AND t.id = split_part(name, '/', 2)
                AND t.data->'sharedWithSchool' = 'true'::jsonb
        AND public.same_school((SELECT auth.uid()), t.owner_id)
        AND EXISTS (
          SELECT 1 FROM public.profiles publisher
          WHERE publisher.id = t.owner_id AND publisher.role IN ('teacher', 'admin')
        )
      )
  );

DROP TRIGGER IF EXISTS audit_grade_scales_share ON public.grade_scales;
CREATE TRIGGER audit_grade_scales_share
  AFTER UPDATE OF data ON public.grade_scales
  FOR EACH ROW
  WHEN (COALESCE(OLD.data->'sharedWithSchool' = 'true'::jsonb, false)
        IS DISTINCT FROM COALESCE(NEW.data->'sharedWithSchool' = 'true'::jsonb, false))
  EXECUTE FUNCTION public.audit_school_share_change('grade_scale');

DROP TRIGGER IF EXISTS audit_export_templates_share ON public.export_templates;
CREATE TRIGGER audit_export_templates_share
  AFTER UPDATE OF data ON public.export_templates
  FOR EACH ROW
  WHEN (COALESCE(OLD.data->'sharedWithSchool' = 'true'::jsonb, false)
        IS DISTINCT FROM COALESCE(NEW.data->'sharedWithSchool' = 'true'::jsonb, false))
  EXECUTE FUNCTION public.audit_school_share_change('export_template');
