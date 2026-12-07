import { describe, it, expect, vi } from 'vitest';
import { adapterWithClient } from './supabaseTestUtils';

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, data: { id: `r${i}` } }));

/** A table that serves `.range()` slices, honouring the 1000-row cap, and logs each page requested. */
function pagedTable(all: Array<Record<string, unknown>>) {
    const ranges: Array<[number, number]> = [];
    const from = vi.fn(() => {
        const builder: Record<string, unknown> = {};
        const chain = () => builder;
        for (const op of ['select', 'eq', 'in', 'order']) builder[op] = vi.fn(chain);
        builder.range = vi.fn(async (a: number, b: number) => {
            ranges.push([a, b]);
            await new Promise((r) => setTimeout(r, 1));
            return { data: all.slice(a, Math.min(b + 1, a + 1000)), error: null };
        });
        return builder;
    });
    return { client: { from }, ranges };
}

describe('SupabaseAdapter paged fetches', () => {
    it('returns every row of a collection past the 1000-row cap, in order', async () => {
        const { client } = pagedTable(rows(2500));
        const result = await adapterWithClient(client).fetchFlashcardReviews();
        expect(result).toHaveLength(2500);
        expect(result.map((r) => (r as unknown as { id: string }).id)).toEqual(rows(2500).map((r) => r.id));
    });

    it('stops after a short page without asking for more than the first small wave', async () => {
        const { client, ranges } = pagedTable(rows(1500));
        await adapterWithClient(client).fetchStudentTests();
        expect(ranges.map(([a]) => a)).toEqual([0, 1000, 2000]);
    });

    it('costs a single request for a table that fits in one page', async () => {
        const { client, ranges } = pagedTable(rows(40));
        expect(await adapterWithClient(client).fetchTests()).toHaveLength(40);
        expect(ranges).toHaveLength(1);
    });

    it('still returns every row when the table length is an exact multiple of the page size', async () => {
        const { client } = pagedTable(rows(3000));
        expect(await adapterWithClient(client).fetchStudentTests()).toHaveLength(3000);
    });

    it('throws when any page errors, so the caller keeps its local copy', async () => {
        let page = 0;
        const from = vi.fn(() => {
            const b: Record<string, unknown> = {};
            for (const op of ['select', 'eq', 'order']) b[op] = () => b;
            b.range = async () =>
                page++ === 0 ? { data: rows(1000), error: null } : { data: null, error: { message: 'boom' } };
            return b;
        });
        await expect(adapterWithClient({ from }).fetchStudentTests()).rejects.toEqual({ message: 'boom' });
    });

    it("reads every student's assignment window past the cap, and throws on a failed read", async () => {
        const windows = Array.from({ length: 1200 }, (_, i) => ({
            student_id: `s${i}`,
            opens_at: '2026-03-02T08:30:00Z',
            expires_at: null,
        }));
        const result = await adapterWithClient(pagedTable(windows).client).fetchTestAssignmentWindows('t1');
        expect(Object.keys(result)).toHaveLength(1200);
        expect(result.s1199).toEqual({ opensAt: '2026-03-02T08:30:00Z', expiresAt: null });

        const from = vi.fn(() => {
            const b: Record<string, unknown> = {};
            for (const op of ['select', 'eq', 'order']) b[op] = () => b;
            b.range = async () => ({ data: null, error: { message: 'boom' } });
            return b;
        });
        await expect(adapterWithClient({ from }).fetchTestAssignmentWindows('t1')).rejects.toEqual({ message: 'boom' });
    });
});
