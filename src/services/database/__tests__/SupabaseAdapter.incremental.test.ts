import { describe, it, expect, vi } from 'vitest';
import { adapterWithClient } from './supabaseTestUtils';
import { INCREMENTAL_SPECS } from '../incrementalSpecs';

type Op = { op: string; args: unknown[] };
const spec = (id: string) => INCREMENTAL_SPECS.find((s) => s.id === id)!;

/** Records the builder calls of each query and answers with `respond`. */
function recordingClient(
    respond: (call: { table: string; ops: Op[] }) => { data?: unknown; count?: number | null; error?: unknown }
) {
    const calls: Array<{ table: string; ops: Op[] }> = [];
    const from = vi.fn((table: string) => {
        const call = { table, ops: [] as Op[] };
        calls.push(call);
        const builder: Record<string, unknown> = {};
        for (const op of ['select', 'eq', 'gt', 'lte', 'in', 'order', 'limit']) {
            builder[op] = (...args: unknown[]) => {
                call.ops.push({ op, args });
                return builder;
            };
        }
        const settle = () => ({ error: null, ...respond(call) });
        builder.range = async (a: number, b: number) => {
            call.ops.push({ op: 'range', args: [a, b] });
            return settle();
        };
        builder.then = (resolve: (v: unknown) => void) => resolve(settle());
        return builder;
    });
    return { client: { from }, calls };
}
const ops = (call: { ops: Op[] }, name: string) => call.ops.filter((o) => o.op === name).map((o) => o.args);

describe('incremental specs', () => {
    it('only name trigger-maintained tables, and each grade/peer-review pair is told apart by its flag', () => {
        expect(INCREMENTAL_SPECS.map((s) => s.table).sort()).toEqual(
            [
                'analysis_results',
                'attachments',
                'classes',
                'self_assessments',
                'speaking_sessions',
                'student_rubrics',
                'student_rubrics',
                'students',
            ].sort()
        );
        expect(spec('studentRubrics').filter).toEqual({ column: 'is_peer_review', value: false });
        expect(spec('peerReviews').filter).toEqual({ column: 'is_peer_review', value: true });
    });
});

describe('SupabaseAdapter incremental reads', () => {
    it('reads the newest updated_at, scoped to the collection', async () => {
        const { client, calls } = recordingClient(() => ({ data: [{ updated_at: '2026-12-01T10:00:00Z' }] }));
        const max = await adapterWithClient(client).fetchMaxUpdatedAt(spec('peerReviews'));
        expect(max).toBe('2026-12-01T10:00:00Z');
        expect(calls[0].table).toBe('student_rubrics');
        expect(ops(calls[0], 'select')).toEqual([['updated_at', undefined]]);
        expect(ops(calls[0], 'eq')).toEqual([['is_peer_review', true]]);
        expect(ops(calls[0], 'order')).toEqual([['updated_at', { ascending: false }]]);
        expect(ops(calls[0], 'limit')).toEqual([[1]]);
    });

    it('reports no high-water mark for an empty collection', async () => {
        const { client } = recordingClient(() => ({ data: [] }));
        expect(await adapterWithClient(client).fetchMaxUpdatedAt(spec('students'))).toBeNull();
    });

    it('reads the rows changed after a time, oldest first, with a stable tiebreak', async () => {
        const { client, calls } = recordingClient(() => ({ data: [{ id: 'a' }] }));
        const rows = await adapterWithClient(client).fetchChangedRows(spec('studentRubrics'), '2026-12-01T09:00:00Z');
        expect(rows).toEqual([{ id: 'a' }]);
        expect(ops(calls[0], 'select')).toEqual([['id, data, is_peer_review, updated_at', undefined]]);
        expect(ops(calls[0], 'gt')).toEqual([['updated_at', '2026-12-01T09:00:00Z']]);
        expect(ops(calls[0], 'eq')).toEqual([['is_peer_review', false]]);
        expect(ops(calls[0], 'order')).toEqual([['updated_at'], ['id']]);
    });

    it('pages a long delta past the row cap', async () => {
        const all = Array.from({ length: 2300 }, (_, i) => ({ id: `r${i}` }));
        const { client } = recordingClient((call) => {
            const [from, to] = call.ops.find((o) => o.op === 'range')!.args as [number, number];
            return { data: all.slice(from, Math.min(to + 1, from + 1000)) };
        });
        expect(await adapterWithClient(client).fetchChangedRows(spec('students'), 'x')).toHaveLength(2300);
    });

    it('counts the rows up to the horizon on the server without downloading them', async () => {
        const { client, calls } = recordingClient(() => ({ count: 42 }));
        expect(await adapterWithClient(client).countRows(spec('classes'), '2026-12-01T10:00:00Z')).toBe(42);
        expect(ops(calls[0], 'select')).toEqual([['id', { count: 'exact', head: true }]]);
        expect(ops(calls[0], 'lte')).toEqual([['updated_at', '2026-12-01T10:00:00Z']]);
    });

    it('refuses to guess when the server gives no count', async () => {
        const { client } = recordingClient(() => ({ count: null }));
        await expect(adapterWithClient(client).countRows(spec('classes'), 'x')).rejects.toThrow(/no row count/);
    });

    it('lists the ids of a collection in order', async () => {
        const { client, calls } = recordingClient(() => ({ data: [{ id: 'a' }, { id: 'b' }] }));
        expect(await adapterWithClient(client).fetchRowIds(spec('students'))).toEqual(['a', 'b']);
        expect(ops(calls[0], 'order')).toEqual([['id']]);
    });

    it('fetches specific rows by id in chunks', async () => {
        const { client, calls } = recordingClient((call) => {
            const [, ids] = call.ops.find((o) => o.op === 'in')!.args as [string, string[]];
            return { data: ids.map((id) => ({ id })) };
        });
        const ids = Array.from({ length: 250 }, (_, i) => `r${i}`);
        const rows = await adapterWithClient(client).fetchRowsByIds(spec('students'), ids);
        expect(rows).toHaveLength(250);
        expect(calls).toHaveLength(3);
        expect(ops(calls[0], 'select')).toEqual([['id, data, owner_id, updated_at', undefined]]);
    });

    it('surfaces a server error instead of returning partial data', async () => {
        const { client } = recordingClient(() => ({ error: { message: 'rls' } }));
        await expect(adapterWithClient(client).fetchMaxUpdatedAt(spec('students'))).rejects.toEqual({ message: 'rls' });
        await expect(adapterWithClient(client).countRows(spec('students'), 'x')).rejects.toEqual({ message: 'rls' });
    });
});
