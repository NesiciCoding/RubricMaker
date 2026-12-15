import { describe, expect, it } from 'vitest';
import type { Rubric, StudentRubric } from '../types';
import { rubricSelfAssessment } from './rubricSelfAssessment';

const rubric = {
    criteria: [
        { id: 'c1', title: 'Content', levels: [{ id: 'l1', label: 'Good' }] },
        { id: 'c2', title: 'Style', levels: [{ id: 'l2', label: 'Fair' }] },
    ],
} as unknown as Pick<Rubric, 'criteria'>;

const sr = (fields: Partial<StudentRubric>) => ({ id: 'sr', ...fields }) as StudentRubric;

describe('rubricSelfAssessment', () => {
    it('lists the levels the student chose that still exist on the rubric', () => {
        const result = rubricSelfAssessment(sr({ selfAssessmentLevels: { c1: 'l1', c2: 'gone' } }), rubric);
        expect(result.entries.map((e) => [e.criterion.id, e.level.label])).toEqual([['c1', 'Good']]);
        expect(result.hasAny).toBe(true);
    });

    it('counts a reflection or a submission date on their own', () => {
        expect(rubricSelfAssessment(sr({ selfAssessmentReflection: '  ' }), rubric).hasAny).toBe(false);
        expect(rubricSelfAssessment(sr({ selfAssessmentReflection: 'Hard' }), rubric).reflection).toBe('Hard');
        expect(rubricSelfAssessment(sr({ selfAssessedAt: '2024-01-01' }), rubric).hasAny).toBe(true);
        expect(rubricSelfAssessment(undefined, rubric).hasAny).toBe(false);
    });
});
