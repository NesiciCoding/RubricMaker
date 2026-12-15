import { describe, expect, it } from 'vitest';
import { pairPeerReviewers } from './peerReviewPairing';
import type { PeerReviewAssignment } from '../types';

const base = { rubricId: 'r1', round: 1, reviewersPerStudent: 1, anonymous: true };

function count(list: PeerReviewAssignment[], key: 'reviewerStudentId' | 'revieweeStudentId') {
    const m = new Map<string, number>();
    for (const a of list) m.set(a[key], (m.get(a[key]) ?? 0) + 1);
    return m;
}

describe('pairPeerReviewers', () => {
    it('gives every student one review to write and one to receive, never their own', () => {
        const out = pairPeerReviewers([['a', 'b', 'c', 'd', 'e']], base);
        expect(out).toHaveLength(5);
        expect(out.every((a) => a.reviewerStudentId !== a.revieweeStudentId)).toBe(true);
        expect([...count(out, 'reviewerStudentId').values()]).toEqual([1, 1, 1, 1, 1]);
        expect([...count(out, 'revieweeStudentId').values()]).toEqual([1, 1, 1, 1, 1]);
    });

    it('gives distinct classmates when a student reviews several', () => {
        const out = pairPeerReviewers([['a', 'b', 'c', 'd']], { ...base, reviewersPerStudent: 2 });
        expect(out).toHaveLength(8);
        const pairs = new Set(out.map((a) => `${a.reviewerStudentId}>${a.revieweeStudentId}`));
        expect(pairs.size).toBe(8);
        expect([...count(out, 'revieweeStudentId').values()].every((n) => n === 2)).toBe(true);
    });

    it('caps reviews per student at the size of the group minus one', () => {
        const out = pairPeerReviewers([['a', 'b']], { ...base, reviewersPerStudent: 3 });
        expect(out.map((a) => `${a.reviewerStudentId}>${a.revieweeStudentId}`).sort()).toEqual(['a>b', 'b>a']);
    });

    it('pairs only within a group and skips groups of one', () => {
        const out = pairPeerReviewers([['a', 'b', 'c'], ['x', 'y'], ['solo']], base);
        const groupOf = (id: string) => (['a', 'b', 'c'].includes(id) ? 1 : ['x', 'y'].includes(id) ? 2 : 3);
        expect(out).toHaveLength(5);
        expect(out.every((a) => groupOf(a.reviewerStudentId) === groupOf(a.revieweeStudentId))).toBe(true);
        expect(out.some((a) => a.reviewerStudentId === 'solo')).toBe(false);
    });

    it('is stable for the same rubric and round, whatever the roster order', () => {
        const key = (list: PeerReviewAssignment[]) =>
            list.map((a) => `${a.reviewerStudentId}>${a.revieweeStudentId}`).sort();
        expect(key(pairPeerReviewers([['a', 'b', 'c', 'd', 'e']], base))).toEqual(
            key(pairPeerReviewers([['e', 'd', 'c', 'b', 'a']], base))
        );
    });

    it('pairs differently in the next round', () => {
        const key = (list: PeerReviewAssignment[]) =>
            new Set(list.map((a) => `${a.reviewerStudentId}>${a.revieweeStudentId}`));
        const first = key(pairPeerReviewers([['a', 'b', 'c', 'd', 'e']], base));
        const second = key(pairPeerReviewers([['a', 'b', 'c', 'd', 'e']], { ...base, round: 2 }));
        expect([...second].some((p) => first.has(p))).toBe(false);
    });

    it('leaves out pairs that already exist for the rubric and round', () => {
        const first = pairPeerReviewers([['a', 'b', 'c']], base);
        expect(pairPeerReviewers([['a', 'b', 'c']], base, first)).toEqual([]);
        expect(pairPeerReviewers([['a', 'b', 'c']], { ...base, rubricId: 'r2' }, first)).toHaveLength(3);
    });

    it('carries the options onto every assignment', () => {
        const [a] = pairPeerReviewers([['a', 'b']], {
            ...base,
            round: 2,
            anonymous: false,
            instructions: '  Look at the structure  ',
            dueAt: '2026-12-20T10:00:00.000Z',
        });
        expect(a).toMatchObject({
            rubricId: 'r1',
            round: 2,
            anonymous: false,
            instructions: 'Look at the structure',
            dueAt: '2026-12-20T10:00:00.000Z',
        });
        expect(a.id).toBeTruthy();
    });
});
