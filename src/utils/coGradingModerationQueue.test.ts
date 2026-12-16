import { describe, it, expect } from 'vitest';
import {
    buildReconciledEntries,
    getModerationQueue,
    isSecondMarkerEntry,
    isStudentPeerReview,
    markLegacySecondMarks,
    markModerationResolved,
} from './coGradingModerationQueue';
import type { Rubric, Student, StudentRubric } from '../types';

const rubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    gradeScaleId: '1',
    format: {} as Rubric['format'],
    attachmentIds: [],
    createdAt: '',
    updatedAt: '',
    totalMaxPoints: 20,
    scoringMode: 'total-points',
    criteria: [
        {
            id: 'c1',
            title: 'Structure',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Good', minPoints: 8, maxPoints: 10, description: '', subItems: [] },
                { id: 'l2', label: 'Weak', minPoints: 0, maxPoints: 5, description: '', subItems: [] },
            ],
        },
    ],
};

const students: Student[] = [{ id: 'stu1', name: 'Alice', classId: 'c1' } as Student];

function baseline(): StudentRubric {
    return {
        id: 'sr1',
        rubricId: 'r1',
        studentId: 'stu1',
        entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
        overallComment: '',
        isPeerReview: false,
        gradedBy: 'teacher-a@school.org',
    };
}

function secondMarker(levelId: string): StudentRubric {
    return {
        id: 'sr2',
        rubricId: 'r1',
        studentId: 'stu1',
        entries: [{ criterionId: 'c1', levelId, comment: '', checkedSubItems: [] }],
        overallComment: '',
        isPeerReview: true,
        gradedBy: 'teacher-b@school.org',
        markerRole: 'second',
    };
}

describe('isSecondMarkerEntry / isStudentPeerReview', () => {
    it('knows a second mark by its marker role, not by who wrote it', () => {
        expect(isSecondMarkerEntry(secondMarker('l1'))).toBe(true);
        expect(isStudentPeerReview(secondMarker('l1'))).toBe(false);
        // A student id as the reviewer does not change what the row says it is.
        expect(isSecondMarkerEntry({ ...secondMarker('l1'), gradedBy: 'stu1' })).toBe(true);
    });

    it('treats a peer review without the marker role as a student review', () => {
        const review: StudentRubric = { ...secondMarker('l1'), markerRole: undefined };
        expect(isSecondMarkerEntry(review)).toBe(false);
        expect(isStudentPeerReview(review)).toBe(true);
    });

    it('is neither for a grade', () => {
        const grade: StudentRubric = { ...secondMarker('l1'), isPeerReview: false };
        expect(isSecondMarkerEntry(grade)).toBe(false);
        expect(isStudentPeerReview(grade)).toBe(false);
    });
});

describe('markLegacySecondMarks', () => {
    const unmarked = (fields: Partial<StudentRubric>): StudentRubric => ({
        ...secondMarker('l1'),
        markerRole: undefined,
        ...fields,
    });

    it('marks an old peer review whose reviewer is no known student', () => {
        const [marked] = markLegacySecondMarks([unmarked({})], students);
        expect(marked.markerRole).toBe('second');
    });

    it('leaves student reviews, portal reviews, reviewer-less rows and grades alone', () => {
        const rows = [
            unmarked({ id: 'a', gradedBy: 'stu1' }),
            unmarked({ id: 'b', gradedBy: 'classmate', peerAssignmentId: 'pa1' }),
            unmarked({ id: 'c', gradedBy: undefined }),
            unmarked({ id: 'd', isPeerReview: false }),
        ];
        expect(markLegacySecondMarks(rows, students)).toBe(rows);
    });

    it('returns the same array when every second mark is already marked', () => {
        const rows = [secondMarker('l1')];
        expect(markLegacySecondMarks(rows, students)).toBe(rows);
    });
});

describe('getModerationQueue', () => {
    it('measures the disagreement as a percentage of the rubric maximum (#609)', () => {
        // Baseline 8 vs second marker 0 on a 10-point rubric: 8 points = 80%.
        const weighted: Rubric = { ...rubric, scoringMode: 'weighted-percentage' };
        const [item] = getModerationQueue([weighted], [baseline()], [secondMarker('l2')], 80);
        expect(item.deltaPercent).toBe(80);
        expect(getModerationQueue([weighted], [baseline()], [secondMarker('l2')], 81)).toHaveLength(0);
    });

    it('uses the configured maximum for total-points rubrics', () => {
        // Same 8-point disagreement, but the teacher configured 20 points as the maximum: 40%.
        const [item] = getModerationQueue([rubric], [baseline()], [secondMarker('l2')], 40);
        expect(item.deltaPercent).toBe(40);
        expect(getModerationQueue([rubric], [baseline()], [secondMarker('l2')], 41)).toHaveLength(0);
    });

    it('skips second-marker reviews that were already resolved', () => {
        const resolved = markModerationResolved(secondMarker('l2'), 'kept-baseline');
        expect(resolved.moderationResolution).toBe('kept-baseline');
        expect(resolved.moderationResolvedAt).toEqual(expect.any(String));
        expect(getModerationQueue([rubric], [baseline()], [resolved], 1)).toHaveLength(0);
    });

    it('flags a student when the two markers disagree above the threshold', () => {
        const queue = getModerationQueue([rubric], [baseline()], [secondMarker('l2')], 1);
        expect(queue).toHaveLength(1);
        expect(queue[0].studentId).toBe('stu1');
        expect(queue[0].secondMarkerId).toBe('teacher-b@school.org');
        expect(queue[0].totalAbsDelta).toBeGreaterThanOrEqual(1);
    });

    it('does not flag agreeing markers', () => {
        const queue = getModerationQueue([rubric], [baseline()], [secondMarker('l1')], 1);
        expect(queue).toHaveLength(0);
    });

    it('ignores real student peer reviews', () => {
        const studentPeerReview = { ...secondMarker('l2'), gradedBy: 'stu1', markerRole: undefined };
        const queue = getModerationQueue([rubric], [baseline()], [studentPeerReview], 1);
        expect(queue).toHaveLength(0);
    });

    it('names the second marker by the id stored on the mark', () => {
        const entry = { ...secondMarker('l2'), gradedBy: 'colleague-uuid-1' };
        const queue = getModerationQueue([rubric], [baseline()], [entry], 1);
        expect(queue).toHaveLength(1);
        expect(queue[0].secondMarkerId).toBe('colleague-uuid-1');
    });

    it('skips second-marker entries whose rubric no longer exists', () => {
        const orphan = { ...secondMarker('l2'), rubricId: 'missing-rubric' };
        const queue = getModerationQueue([rubric], [baseline()], [orphan], 1);
        expect(queue).toHaveLength(0);
    });

    it('skips second-marker entries with no baseline grade to compare against', () => {
        const orphan = { ...secondMarker('l2'), studentId: 'no-baseline-student' };
        const queue = getModerationQueue([rubric], [baseline()], [orphan], 1);
        expect(queue).toHaveLength(0);
    });
});

describe('getModerationQueue edge cases', () => {
    it('skips criteria that a marker entry did not grade', () => {
        const twoCriterionRubric: Rubric = {
            ...rubric,
            criteria: [
                ...rubric.criteria,
                {
                    id: 'c2',
                    title: 'Language',
                    description: '',
                    weight: 100,
                    levels: [{ id: 'l1', label: 'OK', minPoints: 0, maxPoints: 5, description: '', subItems: [] }],
                },
            ],
        };
        const queue = getModerationQueue(
            [twoCriterionRubric],
            [baseline()], // only c1
            [secondMarker('l2')], // only c1
            1
        );
        expect(queue).toHaveLength(1);
        expect(queue[0].criteria).toHaveLength(1);
    });

    it('sorts multiple disputed items by total absolute delta, descending', () => {
        const baselineStu1 = baseline();
        const secondStu1 = secondMarker('l2'); // 10 -> 5 points
        const baselineStu2 = { ...baseline(), id: 'sr3', studentId: 'stu2' };
        const secondStu2 = { ...secondMarker('l2'), id: 'sr4', studentId: 'stu2' };
        const queue = getModerationQueue([rubric], [baselineStu1, baselineStu2], [secondStu1, secondStu2], 1);
        expect(queue).toHaveLength(2);
        expect(queue[0].totalAbsDelta).toBeGreaterThanOrEqual(queue[1].totalAbsDelta);
    });
});

describe('buildReconciledEntries', () => {
    it('averages the two markers per criterion', () => {
        const item = {
            baseline: baseline(),
            criteria: [{ criterionId: 'c1', title: 'Structure', baselinePoints: 10, secondMarkerPoints: 6, delta: -4 }],
        } as never;
        const reconciled = buildReconciledEntries(item);
        expect(reconciled[0].overridePoints).toBe(8);
    });

    it('leaves entries untouched when they have no second-marker delta', () => {
        const item = {
            baseline: {
                ...baseline(),
                entries: [
                    { criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] },
                    { criterionId: 'c2', levelId: 'l1', comment: '', checkedSubItems: [] },
                ],
            },
            criteria: [{ criterionId: 'c1', title: 'Structure', baselinePoints: 10, secondMarkerPoints: 6, delta: -4 }],
        } as never;
        const reconciled = buildReconciledEntries(item);
        expect(reconciled).toHaveLength(2);
        expect(reconciled[0].overridePoints).toBe(8);
        expect(reconciled[1]).not.toHaveProperty('overridePoints');
    });
});
