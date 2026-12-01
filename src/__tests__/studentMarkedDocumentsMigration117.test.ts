import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(resolve(__dirname, '../../supabase/migrations/117_student_marked_documents.sql'), 'utf8');
const bootstrap = readFileSync(resolve(__dirname, '../../supabase/bootstrap.sql'), 'utf8');
const fn = sql.slice(
    sql.indexOf('FUNCTION public.get_my_marked_documents()'),
    sql.indexOf('FUNCTION public.get_my_marked_document_paths')
);

describe('migration 117: student read-only view of proofreading marks', () => {
    it('ships in the generated bootstrap', () => {
        expect(bootstrap).toContain('FUNCTION public.get_my_marked_documents()');
        expect(bootstrap).toContain('attachments_storage_student_marked_select');
    });

    it('only reaches the caller’s own students, through the verified-email helper', () => {
        expect(fn).toContain('public.get_my_student_ids()');
    });

    it('requires the teacher to have released the document', () => {
        expect(fn).toContain("a.data ->> 'marksSharedAt' IS NOT NULL");
    });

    it('never returns withdrawn marks, or marks written by a different owner', () => {
        expect(fn).toContain("<> 'rejected'");
        expect(fn).toContain('m.owner_id = a.owner_id');
    });

    it('builds each mark field by field, leaving out the answer, the author and the corrected copy', () => {
        expect(fn).toContain('jsonb_build_object');
        for (const leaked of ['payload', 'authorId', 'appliedEdit', 'correctedHtml']) {
            expect(fn).not.toContain(leaked);
        }
        expect(fn).not.toMatch(/\bm\.data\s*\)/);
        expect(fn).not.toMatch(/to_jsonb\(m\)|row_to_json/i);
    });

    it('is SECURITY DEFINER with a pinned search_path and closed to anon', () => {
        expect(fn).toContain('SECURITY DEFINER');
        expect(fn).toContain('SET search_path = public');
        expect(sql).toContain('REVOKE ALL ON FUNCTION public.get_my_marked_documents() FROM PUBLIC, anon;');
        expect(sql).toContain('GRANT  EXECUTE ON FUNCTION public.get_my_marked_documents() TO authenticated;');
    });

    it('grants storage reads only for the released documents’ own files, and no write policy', () => {
        const policy = sql.slice(sql.indexOf('CREATE POLICY'));
        expect(policy).toContain('FOR SELECT');
        expect(policy).toContain("bucket_id = 'attachments'");
        expect(policy).toContain('get_my_marked_document_paths()');
        expect(sql).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)/);
    });

    it('does not widen the owner-only policy on document_marks', () => {
        expect(sql).not.toMatch(/CREATE POLICY[^;]*ON public\.document_marks/);
        expect(sql).not.toMatch(/CREATE POLICY[^;]*ON public\.attachments/);
    });
});
