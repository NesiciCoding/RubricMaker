import { describe, it, expect } from 'vitest';
import { resultsDraftChanged } from './resultsDraft';
import type { Rubric, ScoreEntry, TestAnswer } from '../types';

const q = { points: 6 };
const saved = (over: Partial<TestAnswer> = {}): TestAnswer => ({ questionId: 'q', response: 'x', ...over });

describe('resultsDraftChanged', () => {
    it('is false for an untouched draft', () => {
        expect(
            resultsDraftChanged(q, saved({ pointsEarned: 3, feedback: 'ok' }), { pointsEarned: '3', feedback: 'ok' })
        ).toBe(false);
        expect(resultsDraftChanged(q, saved(), { pointsEarned: '', feedback: '' })).toBe(false);
    });

    it('detects an edited mark or feedback', () => {
        expect(resultsDraftChanged(q, saved({ pointsEarned: 3 }), { pointsEarned: '4', feedback: '' })).toBe(true);
        expect(resultsDraftChanged(q, saved(), { pointsEarned: '', feedback: 'note' })).toBe(true);
        expect(resultsDraftChanged(q, undefined, { pointsEarned: '2', feedback: '' })).toBe(true);
    });

    it('treats a mark that normalises to the saved value as unchanged', () => {
        expect(resultsDraftChanged(q, saved({ pointsEarned: 6 }), { pointsEarned: '9', feedback: '' })).toBe(false);
        expect(resultsDraftChanged(q, saved({ pointsEarned: 3 }), { pointsEarned: '3.0', feedback: '' })).toBe(false);
    });

    it('compares rubric entries by value, not by the key order a database returns them in', () => {
        const rubric = { id: 'r', criteria: [{ id: 'c' }] } as unknown as Rubric;
        const entry = { criterionId: 'c', levelId: 'l1', checkedSubItems: [], comment: '' } as ScoreEntry;
        const reordered = { comment: '', checkedSubItems: [], levelId: 'l1', criterionId: 'c' } as ScoreEntry;
        const base = saved({ rubricEntries: [entry] });
        expect(
            resultsDraftChanged(q, base, { pointsEarned: '', feedback: '', rubricEntries: [reordered] }, rubric)
        ).toBe(false);
        expect(
            resultsDraftChanged(
                q,
                base,
                { pointsEarned: '', feedback: '', rubricEntries: [{ ...reordered, levelId: 'l2' }] },
                rubric
            )
        ).toBe(true);
    });
});
