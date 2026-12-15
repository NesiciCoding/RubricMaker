import { seededShuffle } from './seededShuffle';
import { nanoid } from './nanoid';
import type { PeerReviewAssignment } from '../types';

interface PairingOptions {
    rubricId: string;
    round: number;
    /** Reviews each student writes (and receives); capped at group size - 1. */
    reviewersPerStudent: number;
    anonymous: boolean;
    instructions?: string;
    dueAt?: string;
}

/**
 * Pairs reviewers within each group (a class): every student reviews `reviewersPerStudent`
 * classmates and is reviewed by as many, never themselves. The order is shuffled with a seed
 * from the rubric and round, so neighbours on the roster don't always review each other, and a
 * later round shifts the offsets so the same pairs don't repeat while the group is big enough.
 * Pairs that already exist for this rubric and round are left out.
 */
export function pairPeerReviewers(
    groups: string[][],
    options: PairingOptions,
    existing: PeerReviewAssignment[] = []
): PeerReviewAssignment[] {
    const taken = new Set(
        existing
            .filter((a) => a.rubricId === options.rubricId && a.round === options.round)
            .map((a) => `${a.reviewerStudentId}>${a.revieweeStudentId}`)
    );
    const out: PeerReviewAssignment[] = [];
    for (const group of groups) {
        const ids = seededShuffle([...new Set(group)].sort(), `${options.rubricId}:${options.round}`);
        const n = ids.length;
        if (n < 2) continue;
        const perStudent = Math.max(1, Math.min(options.reviewersPerStudent, n - 1));
        for (let k = 1; k <= perStudent; k++) {
            const shift = ((k - 1 + (options.round - 1) * perStudent) % (n - 1)) + 1;
            for (let i = 0; i < n; i++) {
                const reviewer = ids[i];
                const reviewee = ids[(i + shift) % n];
                const key = `${reviewer}>${reviewee}`;
                if (taken.has(key)) continue;
                taken.add(key);
                out.push({
                    id: nanoid(),
                    rubricId: options.rubricId,
                    reviewerStudentId: reviewer,
                    revieweeStudentId: reviewee,
                    round: options.round,
                    anonymous: options.anonymous,
                    instructions: options.instructions?.trim() || undefined,
                    dueAt: options.dueAt,
                });
            }
        }
    }
    return out;
}
