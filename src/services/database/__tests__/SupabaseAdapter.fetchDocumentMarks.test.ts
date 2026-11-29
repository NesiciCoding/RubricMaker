import { describe, it, expect } from 'vitest';
import { makePagedClient, adapterWithClient } from './supabaseTestUtils';

function makeRow(i: number) {
    return {
        data: {
            id: `m${i}`,
            attachmentId: `a${i}`,
            authorId: 'user1',
            symbolId: 'caps',
            anchor: { from: 0, to: 1 },
            status: 'noted',
            createdAt: '2026-01-01T00:00:00.000Z',
        },
    };
}

describe('SupabaseAdapter.fetchDocumentMarks', () => {
    it('pages past PostgREST default 1000-row cap instead of treating unfetched rows as deleted', async () => {
        const rows = Array.from({ length: 2500 }, (_, i) => makeRow(i));
        const client = makePagedClient('document_marks', rows);
        const adapter = adapterWithClient(client);

        const result = await adapter.fetchDocumentMarks();

        expect(result).toHaveLength(2500);
        expect(result[0]).toEqual(rows[0].data);
        expect(result[2499]).toEqual(rows[2499].data);
    });
});
