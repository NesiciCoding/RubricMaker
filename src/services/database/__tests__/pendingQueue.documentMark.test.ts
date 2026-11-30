import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';
import { addToPendingQueue, loadPendingQueue } from '../../../store/storage';
import type { DocumentMark } from '../../../types';

const adapter = storageSync.adapter;

function mark(overrides: Partial<DocumentMark> = {}): DocumentMark {
    return {
        id: 'dm1',
        attachmentId: 'att-1',
        authorId: 'teacher-1',
        symbolId: 'sp',
        anchor: { from: 1, to: 5 },
        snippetHash: 'hash',
        status: 'noted',
        createdAt: '2024-01-01T00:00:00Z',
        ...overrides,
    };
}

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('documentMark pending-sync queue', () => {
    it('retries a queued mark upsert through the mark adapter and drains it', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const upsert = vi.spyOn(adapter, 'upsertDocumentMark').mockResolvedValue({ success: true });
        const queued = mark();
        addToPendingQueue({ entity: 'documentMark', action: 'upsert', payload: queued, entityId: queued.id });

        await storageSync.flushPendingQueue();

        expect(upsert).toHaveBeenCalledWith(queued);
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('retries a queued mark delete through the mark adapter and drains it', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const remove = vi.spyOn(adapter, 'deleteDocumentMark').mockResolvedValue({ success: true });
        addToPendingQueue({ entity: 'documentMark', action: 'delete', payload: null, entityId: 'dm2' });

        await storageSync.flushPendingQueue();

        expect(remove).toHaveBeenCalledWith('dm2');
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('keeps a mark queued when the write does not land', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'upsertDocumentMark').mockResolvedValue({ success: false, error: 'rls' });
        const queued = mark({ id: 'dm3' });
        addToPendingQueue({ entity: 'documentMark', action: 'upsert', payload: queued, entityId: queued.id });

        await storageSync.flushPendingQueue();

        expect(loadPendingQueue().map((op) => op.entityId)).toEqual(['dm3']);
    });

    it('drops a stale queued edit once a newer direct push for the same mark lands', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const upsert = vi.spyOn(adapter, 'upsertDocumentMark').mockResolvedValue({ success: true });

        // An earlier edit failed and sits in the queue...
        const stale = mark({ id: 'dm4', note: 'first draft', updatedAt: '2026-01-01T00:00:00.000Z' });
        addToPendingQueue({ entity: 'documentMark', action: 'upsert', payload: stale, entityId: stale.id });

        // ...then a later edit to the same mark pushes straight through.
        const fresh = mark({ id: 'dm4', note: 'final', updatedAt: '2026-01-02T00:00:00.000Z' });
        await storageSync.pushOne('documentMark', 'upsert', fresh, fresh.id);

        expect(upsert).toHaveBeenCalledWith(fresh);
        // The stale queue entry must be gone, or a later reconnect-flush would replay it
        // and overwrite the newer, already-confirmed server state.
        expect(loadPendingQueue()).toHaveLength(0);
    });

    it('keeps a queued edit that is newer than a since-landed push for the same mark', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const upsert = vi.spyOn(adapter, 'upsertDocumentMark').mockResolvedValue({ success: true });

        const newerQueued = mark({ id: 'dm5', note: 'actually newer', updatedAt: '2026-01-03T00:00:00.000Z' });
        addToPendingQueue({ entity: 'documentMark', action: 'upsert', payload: newerQueued, entityId: newerQueued.id });

        const older = mark({ id: 'dm5', note: 'older', updatedAt: '2026-01-02T00:00:00.000Z' });
        await storageSync.pushOne('documentMark', 'upsert', older, older.id);

        expect(upsert).toHaveBeenCalledWith(older);
        expect(loadPendingQueue().map((op) => op.entityId)).toEqual(['dm5']);
    });

    it('drops any queued write for a mark once a direct delete for it lands', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        const remove = vi.spyOn(adapter, 'deleteDocumentMark').mockResolvedValue({ success: true });

        const queued = mark({ id: 'dm6' });
        addToPendingQueue({ entity: 'documentMark', action: 'upsert', payload: queued, entityId: queued.id });

        await storageSync.pushOne('documentMark', 'delete', null, 'dm6');

        expect(remove).toHaveBeenCalledWith('dm6');
        expect(loadPendingQueue()).toHaveLength(0);
    });
});
