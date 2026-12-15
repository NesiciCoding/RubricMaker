import { useEffect, useState } from 'react';
import { loadDb } from '../services/database/lazyDb';
import type { MyPeerReviewAssignment, ReceivedPeerReview } from '../types';

interface PortalPeerReviews {
    toWrite: MyPeerReviewAssignment[];
    received: ReceivedPeerReview[];
    loading: boolean;
}

/**
 * The signed-in student's peer reviews (#1521): the ones they were asked to write, and the
 * released ones classmates wrote about their work. Both come from RPCs that need a cloud session;
 * without one (local mode, a teacher previewing the portal) the lists stay empty. A student can
 * hold several roster ids, so each list is narrowed to the portal's student.
 */
export function usePortalPeerReviews(studentId: string | undefined, enabled: boolean): PortalPeerReviews {
    const [state, setState] = useState<PortalPeerReviews>({ toWrite: [], received: [], loading: enabled });

    useEffect(() => {
        if (!enabled || !studentId) {
            setState({ toWrite: [], received: [], loading: false });
            return;
        }
        let current = true;
        setState((s) => ({ ...s, loading: true }));
        void loadDb()
            .then(async ({ PeerReviewAssignmentAdapter }) => {
                const adapter = PeerReviewAssignmentAdapter.connected();
                if (!adapter) return { toWrite: [], received: [] };
                const [toWrite, received] = await Promise.all([
                    adapter.listMine().catch(() => []),
                    adapter.listReceived().catch(() => []),
                ]);
                return {
                    toWrite: toWrite.filter((a) => a.reviewerStudentId === studentId),
                    received: received.filter((r) => r.studentId === studentId),
                };
            })
            .catch(() => ({ toWrite: [], received: [] }))
            .then((lists) => {
                if (current) setState({ ...lists, loading: false });
            });
        return () => {
            current = false;
        };
    }, [studentId, enabled]);

    return state;
}
