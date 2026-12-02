import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { BATCH_ENTITIES, type BatchSpec } from '../batchEntities';
import { adapterWithClient } from './supabaseTestUtils';

type Op = { op: string; args: unknown[] };

/** Records every builder call, then resolves like a successful PostgREST write. */
function recordingClient() {
    const calls: Array<{ table: string; ops: Op[] }> = [];
    const from = vi.fn((table: string) => {
        const call = { table, ops: [] as Op[] };
        calls.push(call);
        const builder: Record<string, unknown> = {};
        for (const op of ['select', 'upsert', 'delete', 'eq', 'in', 'order']) {
            builder[op] = (...args: unknown[]) => {
                call.ops.push({ op, args });
                return builder;
            };
        }
        builder.then = (resolve: (v: unknown) => void) => resolve({ data: [{ id: 'x1' }], error: null });
        return builder;
    });
    return { client: { from }, calls };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const sample = {
    id: 'x1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    rubricId: 'r1',
    studentId: 's1',
    deckId: 'd1',
    flashId: 'f1',
    teacherKey: 'k1',
};
const entities = Object.keys(BATCH_ENTITIES);
const spec = (entity: string) => BATCH_ENTITIES[entity] as unknown as BatchSpec<typeof sample>;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T00:00:00.000Z'));
});
afterEach(() => vi.useRealTimers());

describe('batch entity shapes match the per-row writes', () => {
    it.each(entities)('%s: upsert row and conflict target', async (entity) => {
        const { client, calls } = recordingClient();
        const adapter = adapterWithClient(client, 'user1') as unknown as Record<string, (...a: unknown[]) => unknown>;
        const perRow = adapter[`upsert${cap(entity)}`];
        if (entity === 'essayBatchAssignment') await perRow.call(adapter, spec(entity).id(sample), sample);
        else await perRow.call(adapter, sample);

        const upsert = calls[0].ops.find((o) => o.op === 'upsert')!;
        const s = spec(entity);
        expect(calls[0].table).toBe(s.table);
        expect(upsert.args[0]).toEqual(s.row(sample, 'user1'));
        expect(upsert.args[1]).toEqual({ onConflict: s.onConflict });
    });

    it.each(entities.filter((e) => spec(e).deletable))('%s: delete scope', async (entity) => {
        const { client, calls } = recordingClient();
        const adapter = adapterWithClient(client, 'user1') as unknown as Record<string, (...a: unknown[]) => unknown>;
        await adapter[`delete${cap(entity)}`].call(adapter, 'x1');
        const perRow = calls.at(-1)!;

        const batch = recordingClient();
        await adapterWithClient(batch.client, 'user1').deleteBatch(entity, ['x1', 'x2']);
        const batched = batch.calls[0];

        const s = spec(entity);
        expect(batched.table).toBe(perRow.table);
        expect(perRow.ops.filter((o) => o.op === 'eq').map((o) => o.args)).toEqual([
            [s.idColumn, 'x1'],
            [s.ownerColumn, 'user1'],
        ]);
        expect(batched.ops.find((o) => o.op === 'in')!.args).toEqual([s.idColumn, ['x1', 'x2']]);
        expect(batched.ops.find((o) => o.op === 'eq')!.args).toEqual([s.ownerColumn, 'user1']);
    });
});

describe('SupabaseAdapter.upsertBatch / deleteBatch', () => {
    it('sends one request for a few rows, chunking only past the cap', async () => {
        const { client, calls } = recordingClient();
        const adapter = adapterWithClient(client, 'user1');
        const items = Array.from({ length: 450 }, (_, i) => ({ ...sample, id: `t${i}` }));
        expect((await adapter.upsertBatch('studentTest', items.slice(0, 5))).success).toBe(true);
        expect(calls).toHaveLength(1);
        expect((await adapter.upsertBatch('studentTest', items)).success).toBe(true);
        expect(calls).toHaveLength(1 + 3);
        expect((calls[1].ops[0].args[0] as unknown[]).length).toBe(200);
    });

    it('folds duplicate ids to the last item, which Postgres requires', async () => {
        const { client, calls } = recordingClient();
        await adapterWithClient(client, 'user1').upsertBatch('studentTest', [
            { ...sample, id: 'a', v: 1 },
            { ...sample, id: 'b' },
            { ...sample, id: 'a', v: 2 },
        ]);
        const rows = calls[0].ops[0].args[0] as Array<{ id: string; data: { v?: number } }>;
        expect(rows.map((r) => r.id)).toEqual(['a', 'b']);
        expect(rows[0].data.v).toBe(2);
    });

    it('reports a failed chunk and stops', async () => {
        const from = vi.fn(() => {
            const b: Record<string, unknown> = {};
            b.upsert = () => b;
            b.then = (resolve: (v: unknown) => void) => resolve({ error: { message: 'rls' } });
            return b;
        });
        const result = await adapterWithClient({ from }, 'user1').upsertBatch('studentTest', [sample]);
        expect(result).toEqual({ success: false, error: 'rls' });
    });

    it('refuses an unregistered entity and a write-only delete', async () => {
        const adapter = adapterWithClient(recordingClient().client, 'user1');
        expect((await adapter.upsertBatch('nope', [sample])).success).toBe(false);
        expect((await adapter.deleteBatch('newsFlashRead', ['x'])).success).toBe(false);
        expect(adapter.canBatch('newsFlashRead', 'delete')).toBe(false);
        expect(adapter.canBatch('newsFlashRead', 'upsert')).toBe(true);
        expect(adapter.canBatch('speakingSession', 'upsert')).toBe(false);
    });
});
