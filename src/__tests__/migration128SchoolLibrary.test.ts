import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';
const STUDENT = '44444444-4444-4444-4444-444444444444';
const ADMIN = '55555555-5555-5555-5555-555555555555';
const SCHOOL_1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const SCHOOL_2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const SETUP_SQL = `
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE ROLE authenticated NOLOGIN;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text, school_id uuid);
CREATE TABLE public.schools (id uuid PRIMARY KEY, name text);
CREATE TABLE public.school_members (school_id uuid, profile_id uuid);
CREATE TABLE public.grade_scales (id text PRIMARY KEY, owner_id uuid NOT NULL, data jsonb NOT NULL);
CREATE TABLE public.export_templates (
  id text PRIMARY KEY,
  owner_id uuid NOT NULL,
  storage_path text,
  data jsonb NOT NULL
);
CREATE TABLE public.audit_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid,
  category text,
  action text,
  entity_type text,
  entity_id text,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE storage.objects (id bigserial PRIMARY KEY, bucket_id text, name text);

CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE FUNCTION public.get_my_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid()
$$;

CREATE FUNCTION public.same_school(p_a uuid, p_b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.school_members a JOIN public.school_members b ON a.school_id = b.school_id
    WHERE a.profile_id = p_a AND b.profile_id = p_b
  ) OR EXISTS (
    SELECT 1 FROM public.profiles a JOIN public.profiles b ON a.school_id = b.school_id
    WHERE a.id = p_a AND b.id = p_b AND a.school_id IS NOT NULL
  )
$$;

-- Supabase's storage.foldername(name) drops the final path component (the file name).
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

CREATE FUNCTION public.write_audit_entry(
  p_category text,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_details jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.audit_logs (actor_id, category, action, entity_type, entity_id, details)
  VALUES (
    (SELECT p.id FROM public.profiles p WHERE p.id = auth.uid()),
    p_category, p_action, p_entity_type, p_entity_id, p_details
  );
EXCEPTION WHEN others THEN
  RAISE WARNING 'audit entry % failed: %', p_action, SQLERRM;
END;
$$;

CREATE FUNCTION public.audit_school_share_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_shared boolean := COALESCE(NEW.data->'sharedWithSchool' = 'true'::jsonb, false);
BEGIN
  PERFORM public.write_audit_entry(
    'admin',
    CASE WHEN v_shared THEN 'school_share' ELSE 'school_unshare' END,
    TG_ARGV[0],
    NEW.id::text,
    jsonb_build_object('owner_id', NEW.owner_id)
  );
  RETURN NULL;
END;
$$;

ALTER TABLE public.grade_scales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE POLICY grade_scales_own ON public.grade_scales FOR ALL TO authenticated
  USING (owner_id = auth.uid());
CREATE POLICY export_templates_own ON public.export_templates FOR ALL TO authenticated
  USING (owner_id = auth.uid());
CREATE POLICY export_templates_storage_owner ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'export-templates' AND (storage.foldername(name))[1] = auth.uid()::text);

GRANT USAGE ON SCHEMA public, auth, storage TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON storage.objects TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

INSERT INTO public.schools VALUES
  ('${SCHOOL_1}', 'School one'),
  ('${SCHOOL_2}', 'School two');

INSERT INTO public.profiles VALUES
  ('${A}', 'teacher', '${SCHOOL_1}'),
  ('${B}', 'teacher', '${SCHOOL_1}'),
  ('${C}', 'teacher', '${SCHOOL_2}'),
  ('${STUDENT}', 'student', '${SCHOOL_1}'),
  ('${ADMIN}', 'admin', '${SCHOOL_1}');

INSERT INTO public.school_members VALUES
  ('${SCHOOL_1}', '${A}'),
  ('${SCHOOL_1}', '${B}'),
  ('${SCHOOL_2}', '${C}'),
  ('${SCHOOL_1}', '${STUDENT}'),
  ('${SCHOOL_1}', '${ADMIN}');

INSERT INTO public.grade_scales (id, owner_id, data) VALUES
  ('a-shared', '${A}', '{"name":"A shared","sharedWithSchool":true}'),
  ('a-private', '${A}', '{"name":"A private","sharedWithSchool":false}'),
  ('admin-shared', '${ADMIN}', '{"name":"Admin shared","sharedWithSchool":true}'),
  ('b-shared', '${B}', '{"name":"B shared","sharedWithSchool":true}'),
  ('c-shared', '${C}', '{"name":"C shared","sharedWithSchool":true}'),
  ('student-shared', '${STUDENT}', '{"name":"Student shared","sharedWithSchool":true}');

INSERT INTO public.export_templates (id, owner_id, storage_path, data) VALUES
  ('a-tpl-shared', '${A}', '${A}/a-tpl-shared', '{"name":"A shared","sharedWithSchool":true}'),
  ('a-tpl-private', '${A}', '${A}/a-tpl-private', '{"name":"A private","sharedWithSchool":false}'),
  ('admin-tpl-shared', '${ADMIN}', '${ADMIN}/admin-tpl-shared', '{"name":"Admin shared","sharedWithSchool":true}'),
  ('b-tpl-shared', '${B}', '${B}/b-tpl-shared', '{"name":"B shared","sharedWithSchool":true}'),
  ('c-tpl-shared', '${C}', '${C}/c-tpl-shared', '{"name":"C shared","sharedWithSchool":true}'),
  ('student-tpl', '${STUDENT}', '${STUDENT}/student-tpl', '{"name":"Student","sharedWithSchool":true}');

INSERT INTO storage.objects (bucket_id, name) VALUES
  ('export-templates', '${A}/a-tpl-shared'),
  ('export-templates', '${A}/a-tpl-private'),
  ('export-templates', '${ADMIN}/admin-tpl-shared'),
  ('export-templates', '${B}/b-tpl-shared'),
  ('export-templates', '${C}/c-tpl-shared'),
  ('export-templates', '${STUDENT}/student-tpl');
`;

describe('migration 128 school grade scale and template library', () => {
    let db: PGlite;

    async function asUser(id: string) {
        await db.exec('RESET ROLE');
        await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
        await db.exec('SET ROLE authenticated');
    }

    async function asSuperuser() {
        await db.exec('RESET ROLE');
    }

    beforeAll(async () => {
        db = new PGlite();
        const migration = readFileSync(
            resolve(__dirname, '../../supabase/migrations/128_school_grade_scale_template_library.sql'),
            'utf8'
        );
        await db.exec(SETUP_SQL);
        await db.exec(migration);
    });

    it('lets same-school teachers read shared grade scales but not private or other-school rows', async () => {
        await asUser(B);
        const teacherRows = await db.query<{ id: string }>('SELECT id FROM public.grade_scales ORDER BY id');
        expect(teacherRows.rows.map((r) => r.id)).toEqual(['a-shared', 'admin-shared', 'b-shared']);

        await asUser(C);
        const otherSchool = await db.query<{ id: string }>('SELECT id FROM public.grade_scales ORDER BY id');
        expect(otherSchool.rows.map((r) => r.id)).toEqual(['c-shared']);

        await asUser(ADMIN);
        const adminRows = await db.query<{ id: string }>('SELECT id FROM public.grade_scales ORDER BY id');
        expect(adminRows.rows.map((r) => r.id)).toEqual(['a-shared', 'admin-shared', 'b-shared']);

        await asUser(STUDENT);
        const studentRows = await db.query<{ id: string }>('SELECT id FROM public.grade_scales ORDER BY id');
        expect(studentRows.rows.map((r) => r.id)).toEqual(['student-shared']);
    });

    it('lets same-school teachers read shared export templates but not private or other-school rows', async () => {
        await asUser(B);
        const rows = await db.query<{ id: string }>('SELECT id FROM public.export_templates ORDER BY id');
        expect(rows.rows.map((r) => r.id)).toEqual(['a-tpl-shared', 'admin-tpl-shared', 'b-tpl-shared']);

        await asUser(C);
        const otherSchool = await db.query<{ id: string }>('SELECT id FROM public.export_templates ORDER BY id');
        expect(otherSchool.rows.map((r) => r.id)).toEqual(['c-tpl-shared']);

        await asUser(STUDENT);
        const studentRows = await db.query<{ id: string }>('SELECT id FROM public.export_templates ORDER BY id');
        expect(studentRows.rows.map((r) => r.id)).toEqual(['student-tpl']);
    });

    it('does not let a colleague update a shared row', async () => {
        await asUser(B);
        await db.query('UPDATE public.grade_scales SET data = \'{"name":"hacked"}\' WHERE id = \'a-shared\'');
        await db.query('UPDATE public.export_templates SET data = \'{"name":"hacked"}\' WHERE id = \'a-tpl-shared\'');
        await asSuperuser();
        const scale = await db.query<{ name: string }>(
            "SELECT data->>'name' AS name FROM public.grade_scales WHERE id = 'a-shared'"
        );
        const template = await db.query<{ name: string }>(
            "SELECT data->>'name' AS name FROM public.export_templates WHERE id = 'a-tpl-shared'"
        );
        expect(scale.rows[0].name).toBe('A shared');
        expect(template.rows[0].name).toBe('A shared');
    });

    it('lets same-school teachers read only the published template files', async () => {
        await asUser(B);
        const sharedFiles = await db.query<{ name: string }>('SELECT name FROM storage.objects ORDER BY name');
        expect(sharedFiles.rows.map((r) => r.name)).toEqual([
            `${A}/a-tpl-shared`,
            `${B}/b-tpl-shared`,
            `${ADMIN}/admin-tpl-shared`,
        ]);

        await asUser(C);
        const otherSchoolFiles = await db.query<{ name: string }>('SELECT name FROM storage.objects ORDER BY name');
        expect(otherSchoolFiles.rows.map((r) => r.name)).toEqual([`${C}/c-tpl-shared`]);

        await asUser(STUDENT);
        const studentFiles = await db.query<{ name: string }>('SELECT name FROM storage.objects ORDER BY name');
        expect(studentFiles.rows.map((r) => r.name)).toEqual([`${STUDENT}/student-tpl`]);
    });

    it('audits sharing changes for grade scales and export templates', async () => {
        await asUser(A);
        await db.query(
            'UPDATE public.grade_scales SET data = data || \'{"name":"A renamed"}\'::jsonb WHERE id = \'a-shared\''
        );
        await db.query(
            "UPDATE public.grade_scales SET data = data || '{\"sharedWithSchool\":false}'::jsonb WHERE id = 'a-shared'"
        );
        await db.query(
            "UPDATE public.grade_scales SET data = data || '{\"sharedWithSchool\":true}'::jsonb WHERE id = 'a-shared'"
        );
        await db.query(
            "UPDATE public.export_templates SET data = data || '{\"sharedWithSchool\":false}'::jsonb WHERE id = 'a-tpl-shared'"
        );
        await asSuperuser();
        const logs = await db.query<{ action: string; entity_type: string; entity_id: string }>(
            'SELECT action, entity_type, entity_id FROM public.audit_logs ORDER BY id'
        );
        expect(logs.rows).toEqual([
            { action: 'school_unshare', entity_type: 'grade_scale', entity_id: 'a-shared' },
            { action: 'school_share', entity_type: 'grade_scale', entity_id: 'a-shared' },
            { action: 'school_unshare', entity_type: 'export_template', entity_id: 'a-tpl-shared' },
        ]);
    });
});
