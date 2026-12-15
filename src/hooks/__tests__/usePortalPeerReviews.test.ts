import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { usePortalPeerReviews } from '../usePortalPeerReviews';
import type { MyPeerReviewAssignment, ReceivedPeerReview } from '../../types';

const listMine = vi.fn<() => Promise<MyPeerReviewAssignment[]>>();
const listReceived = vi.fn<() => Promise<ReceivedPeerReview[]>>();
let connected = true;
vi.mock('../../services/database/lazyDb', () => ({
    loadDb: () =>
        Promise.resolve({
            PeerReviewAssignmentAdapter: { connected: () => (connected ? { listMine, listReceived } : null) },
        }),
}));

const mine = (id: string, reviewer: string) =>
    ({
        id,
        reviewerStudentId: reviewer,
        criteria: [],
        rubricName: '',
        revieweeName: '',
        round: 1,
        anonymous: true,
    }) as MyPeerReviewAssignment;
const got = (id: string, student: string) =>
    ({
        id,
        studentId: student,
        rubricId: 'r1',
        rubricName: '',
        round: 1,
        entries: [],
        overallComment: '',
    }) as ReceivedPeerReview;

describe('usePortalPeerReviews', () => {
    beforeEach(() => {
        listMine.mockReset();
        listReceived.mockReset();
        connected = true;
    });

    it('keeps only the portal student’s rows when the account holds several roster ids', async () => {
        listMine.mockResolvedValue([mine('pa1', 's1'), mine('pa2', 'other')]);
        listReceived.mockResolvedValue([got('pr1', 'other'), got('pr2', 's1')]);
        const { result } = renderHook(() => usePortalPeerReviews('s1', true));
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.toWrite.map((a) => a.id)).toEqual(['pa1']);
        expect(result.current.received.map((r) => r.id)).toEqual(['pr2']);
    });

    it('keeps one list when the other request fails', async () => {
        listMine.mockRejectedValue(new Error('down'));
        listReceived.mockResolvedValue([got('pr2', 's1')]);
        const { result } = renderHook(() => usePortalPeerReviews('s1', true));
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.toWrite).toEqual([]);
        expect(result.current.received).toHaveLength(1);
    });

    it('asks nothing when disabled or without a cloud session', async () => {
        const disabled = renderHook(() => usePortalPeerReviews('s1', false));
        expect(disabled.result.current).toEqual({ toWrite: [], received: [], loading: false });
        connected = false;
        const offline = renderHook(() => usePortalPeerReviews('s1', true));
        await waitFor(() => expect(offline.result.current.loading).toBe(false));
        expect(listMine).not.toHaveBeenCalled();
        expect(listReceived).not.toHaveBeenCalled();
    });
});
