-- Migration 126: Honor news flash scheduling, expiry and class targeting for portal students.
--
-- 057 returned every flash from the student's teacher(s) to any linked student. Flash data now
-- carries optional publishAt / expiresAt timestamps and classIds (unset or empty = all classes);
-- keep this filter in step with src/utils/newsFlashVisibility.ts.

CREATE OR REPLACE FUNCTION public.get_my_news_flash_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT nf.id
  FROM   public.news_flashes nf
  JOIN   public.students s
    ON   s.owner_id = nf.owner_id
   AND   s.id IN (SELECT get_my_student_ids())
  WHERE  (NULLIF(nf.data->>'publishAt', '') IS NULL
          OR public.try_timestamptz(nf.data->>'publishAt') IS NULL
          OR public.try_timestamptz(nf.data->>'publishAt') <= now())
    AND  (NULLIF(nf.data->>'expiresAt', '') IS NULL
          OR public.try_timestamptz(nf.data->>'expiresAt') IS NULL
          OR public.try_timestamptz(nf.data->>'expiresAt') > now())
    AND  (jsonb_typeof(nf.data->'classIds') IS DISTINCT FROM 'array'
          OR jsonb_array_length(nf.data->'classIds') = 0
          OR s.class_id IN (SELECT jsonb_array_elements_text(nf.data->'classIds')))
$$;
