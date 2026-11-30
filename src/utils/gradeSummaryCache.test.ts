import { describe, expect, it } from 'vitest';
import { createGradeSummaryCache } from './gradeSummaryCache';
import type { GradeScale, Rubric, RubricCriterion, ScoreEntry, StudentRubric } from '../types';

const criteria: RubricCriterion[] = Array.from({ length: 8 }, (_, c) => ({
    id: `c${c}`,
    title: `Criterion ${c + 1}`,
    description: '',
    weight: 100 / 8,
    levels: [
        { id: `c${c}-l0`, label: 'Good', minPoints: 4, maxPoints: 5, description: '', subItems: [] },
        { id: `c${c}-l1`, label: 'Weak', minPoints: 0, maxPoints: 3, description: '', subItems: [] },
    ],
}));

const rubric: Rubric = {
    id: 'r1',
    name: 'Writing task',
    subject: 'English',
    description: '',
    criteria,
    gradeScaleId: 's1',
    format: { levelOrder: 'best-first' } as Rubric['format'],
    attachmentIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    totalMaxPoints: 40,
    scoringMode: 'weighted-percentage',
};

const scale: GradeScale = {
    id: 's1',
    name: 'Report grades',
    type: 'letter',
    ranges: [
        { min: 0, max: 54, label: 'F', color: '#dc2626' },
        { min: 55, max: 100, label: 'A', color: '#16a34a' },
    ],
};

function grade(studentId: string): StudentRubric {
    const entries: ScoreEntry[] = criteria.map((c) => ({
        criterionId: c.id,
        levelId: `${c.id}-l0`,
        comment: '',
        checkedSubItems: [],
    }));
    return {
        id: `sr-${studentId}`,
        rubricId: rubric.id,
        studentId,
        entries,
        overallComment: '',
        isPeerReview: false,
        updatedAt: `2026-02-01T00:00:${studentId.padStart(2, '0')}.000Z`,
    };
}

/** A roster-sized fixture: the benchmark shape from the queue issue. */
function roster(size: number): StudentRubric[] {
    return Array.from({ length: size }, (_, i) => grade(String(i)));
}

describe('createGradeSummaryCache', () => {
    it('returns the same summary for repeated reads of unchanged state', () => {
        const cache = createGradeSummaryCache(rubric, scale);
        const record = grade('1');

        const first = cache.get(record);
        const second = cache.get(record);

        expect(first).toBe(second);
        expect(cache.computed).toBe(1);
        expect(first?.totalCriteria).toBe(criteria.length);
    });

    it('does not recompute when a search keystroke leaves the records untouched', () => {
        const cache = createGradeSummaryCache(rubric, scale);
        const records = roster(500);

        records.forEach((record) => cache.get(record));
        expect(cache.computed).toBe(500);

        // A new filter/search re-render reads the same records again: no recalculating.
        records.forEach((record) => cache.get(record));
        expect(cache.computed).toBe(500);
    });

    it('only computes summaries for the records a filtered view actually shows', () => {
        const cache = createGradeSummaryCache(rubric, scale);
        const records = roster(500);
        // 40 visible rows of a 500-student roster.
        records.slice(0, 40).forEach((record) => cache.get(record));

        expect(cache.computed).toBe(40);
    });

    it('recomputes when the rubric or the grade scale is replaced', () => {
        const record = grade('1');
        const first = createGradeSummaryCache(rubric, scale);
        first.get(record);

        const editedRubric: Rubric = { ...rubric, updatedAt: '2026-03-01T00:00:00.000Z' };
        const afterRubricEdit = createGradeSummaryCache(editedRubric, scale);
        afterRubricEdit.get(record);
        expect(afterRubricEdit.computed).toBe(1);

        const editedScale: GradeScale = { ...scale, name: 'New scale' };
        const afterScaleEdit = createGradeSummaryCache(editedRubric, editedScale);
        afterScaleEdit.get(record);
        expect(afterScaleEdit.computed).toBe(1);
    });

    it('recomputes when the grade record itself is replaced', () => {
        const cache = createGradeSummaryCache(rubric, scale);
        const before = grade('1');
        cache.get(before);

        const after = { ...before, updatedAt: '2026-04-01T00:00:00.000Z' };
        cache.get(after);

        expect(cache.computed).toBe(2);
    });

    it('returns undefined for a student with no grade or without a rubric', () => {
        const cache = createGradeSummaryCache(rubric, scale);
        expect(cache.get(undefined)).toBeUndefined();
        expect(createGradeSummaryCache(undefined, scale).get(grade('1'))).toBeUndefined();
        expect(cache.computed).toBe(0);
    });

    it('produces the same summary as calcGradeSummary for a real record', async () => {
        const { calcGradeSummary } = await import('./gradeCalc');
        const record = grade('7');
        const cache = createGradeSummaryCache(rubric, scale);
        expect(cache.get(record)).toEqual(calcGradeSummary(record, rubric.criteria, scale, rubric));
    });
});
