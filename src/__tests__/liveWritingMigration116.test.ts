import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(
    resolve(__dirname, '../../supabase/migrations/116_live_writing_session_lifecycle.sql'),
    'utf8'
);
const bootstrap = readFileSync(resolve(__dirname, '../../supabase/bootstrap.sql'), 'utf8');

describe('migration 116: live writing session lifecycle', () => {
    it('ships in the generated bootstrap', () => {
        expect(bootstrap).toContain('function public.clear_live_writing_grading_handoff');
        expect(bootstrap).toContain("RAISE EXCEPTION 'session_closed'");
    });

    it('limits the unsend RPC to the session owner', () => {
        const fn = sql.slice(sql.indexOf('function public.clear_live_writing_grading_handoff'));
        expect(fn).toContain('owner_id = auth.uid()');
        expect(fn).toContain("RAISE EXCEPTION 'not_session_owner'");
        expect(fn).toContain('grading_assignment_id = NULL');
        expect(fn).toContain('grading_submission_id = NULL');
    });

    it('reports a closed session only once the code is known to be real', () => {
        const join = sql.slice(sql.indexOf('function public.join_live_writing_session'));
        expect(join.indexOf("RAISE EXCEPTION 'invalid_code'")).toBeLessThan(
            join.indexOf("RAISE EXCEPTION 'session_closed'")
        );
        // A locked session that is already writing still reads as an unusable code, as before.
        expect(join).toContain('lock_after_start');
    });

    it('keeps portal join signed-in only', () => {
        expect(bootstrap).toContain('revoke all on function public.join_live_writing_portal(text) from anon;');
    });
});
