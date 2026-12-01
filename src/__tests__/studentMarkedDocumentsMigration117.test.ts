import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
    resolve(__dirname, '../../supabase/migrations/117_student_marked_documents.sql'),
    'utf8'
);
const bootstrap = readFileSync(resolve(__dirname, '../../supabase/bootstrap.sql'), 'utf8');
const body = migration.slice(migration.indexOf('CREATE OR REPLACE FUNCTION'));
// Comments explain the strip; only executable SQL decides what leaves the database.
const sql = body.replace(/--.*$/gm, '');

describe('migration 117: student view of marked documents', () => {
    it('is a SECURITY DEFINER function scoped to the caller’s own student ids', () => {
        expect(sql).toContain('SECURITY DEFINER');
        expect(sql).toContain('SET search_path = public');
        expect(sql).toMatch(/IN \(SELECT public\.get_my_student_ids\(\)\)/);
    });

    it('never selects the teacher-only note or the author', () => {
        expect(sql).not.toMatch(/'note'/);
        expect(sql).not.toMatch(/authorId/);
        expect(sql).not.toMatch(/owner_id\s*,/);
    });

    it('returns only the payload text, not the whole payload', () => {
        expect(sql).toContain("m.data #>> '{payload,text}'");
        expect(sql).not.toMatch(/m\.data\s*->\s*'payload'/);
    });

    it('leaves out rejected marks and documents with nothing to show', () => {
        expect(sql).toMatch(/<> 'rejected'/);
        expect(sql).toMatch(/EXISTS \(/);
    });

    it('is not callable by anonymous visitors and does not touch the owner-only table policy', () => {
        expect(migration).toMatch(/REVOKE ALL ON FUNCTION public\.get_my_marked_documents\(\) FROM PUBLIC, anon/);
        expect(migration).toMatch(/GRANT EXECUTE ON FUNCTION public\.get_my_marked_documents\(\) TO authenticated/);
        expect(migration).not.toMatch(/CREATE POLICY/i);
    });

    it('is in the generated bootstrap', () => {
        expect(bootstrap).toContain('get_my_marked_documents');
    });
});
