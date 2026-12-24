import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
    resolve(__dirname, '../../supabase/migrations/127_scheduled_digest_details.sql'),
    'utf8'
);
const bootstrap = readFileSync(resolve(__dirname, '../../supabase/bootstrap.sql'), 'utf8');
const sql = migration.replace(/--.*$/gm, '');

const FUNCTIONS = ['get_overdue_grading_digest', 'get_unread_messages_digest', 'get_pending_moderation_digest'];

describe('migration 127: scheduled digest detail RPCs', () => {
    it.each(FUNCTIONS)('%s returns count, oldest_at and items scoped to the target owners', (fn) => {
        expect(sql).toMatch(
            new RegExp(
                `CREATE OR REPLACE FUNCTION public\\.${fn}\\(target_owners uuid\\[\\]\\)\\s+RETURNS TABLE \\(owner_id uuid, count int, oldest_at timestamptz, items jsonb\\)`
            )
        );
        expect(sql).toContain('SECURITY DEFINER');
        expect(sql).toContain('SET search_path = public');
    });

    it.each(FUNCTIONS)('%s is service_role-only', (fn) => {
        expect(sql).toMatch(
            new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\(uuid\\[\\]\\) FROM PUBLIC, anon, authenticated;`)
        );
        expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\(uuid\\[\\]\\) TO service_role;`));
        expect(sql).not.toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}[^;]*authenticated`));
    });

    it.each(FUNCTIONS)('%s ships in the generated bootstrap schema', (fn) => {
        expect(bootstrap).toContain(`CREATE OR REPLACE FUNCTION public.${fn}(target_owners uuid[])`);
    });

    it('keeps the same overdue threshold and practice/archived exclusions as the count RPC', () => {
        expect(sql).toContain("settings->>'overdueReminderThreshold' ~ '^\\d{1,4}$'");
        expect(sql).toContain("st.data->>'status' = 'submitted'");
        expect(sql).toContain("t2.data->>'mode' = 'practice'");
        expect(sql).toContain("COALESCE(s.data->>'archivedAt', '') = ''");
        expect(sql).toContain("sr.data->>'moderationResolvedAt' IS NULL");
        expect(sql).toContain('m.read_by_teacher = false');
    });
});
