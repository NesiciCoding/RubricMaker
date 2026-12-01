import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMyMarkedDocuments } from '../useMyMarkedDocuments';

const mocks = vi.hoisted(() => ({ connected: true, rows: [] as unknown[], fetch: vi.fn() }));

vi.mock('../../services/database/lazyDb', () => ({
    loadDb: () =>
        Promise.resolve({
            storageSync: { isConnected: () => mocks.connected, fetchMyMarkedDocuments: mocks.fetch },
        }),
}));

const row = (studentId: string) => ({
    attachment_id: `a-${studentId}`,
    student_id: studentId,
    name: 'Essay.html',
    storage_path: 'u/a',
    shared_at: '2026-12-01T00:00:00Z',
    marks: [{ id: 'm', symbolId: 'sp', anchor: { from: 1, to: 2 }, status: 'noted' }],
});

describe('useMyMarkedDocuments', () => {
    beforeEach(() => {
        mocks.connected = true;
        mocks.fetch.mockReset();
    });

    it('returns only the documents of the portal’s own student', async () => {
        mocks.fetch.mockResolvedValue([row('s1'), row('s2')]);
        const { result } = renderHook(() => useMyMarkedDocuments('s1'));
        await waitFor(() => expect(result.current).toHaveLength(1));
        expect(result.current[0]!.studentId).toBe('s1');
    });

    it('asks for nothing without a live session', async () => {
        mocks.connected = false;
        const { result } = renderHook(() => useMyMarkedDocuments('s1'));
        await new Promise((r) => setTimeout(r, 20));
        expect(mocks.fetch).not.toHaveBeenCalled();
        expect(result.current).toEqual([]);
    });

    it('stays empty when the request fails', async () => {
        mocks.fetch.mockRejectedValue(new Error('network'));
        const { result } = renderHook(() => useMyMarkedDocuments('s1'));
        await new Promise((r) => setTimeout(r, 20));
        expect(result.current).toEqual([]);
    });
});
