import { describe, it, expect } from 'vitest';
import {
    buildReconciledEntries,
    getModerationQueue,
    isSecondMarkerEntry,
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
    };
}

describe('isSecondMarkerEntry', () => {
    it('treats a peer review as a co-grade when gradedBy is not a known student id', () => {
        expect(isSecondMarkerEntry(secondMarker('l1'), students)).toBe(true);
    });

    it('treats a peer review as a student peer review when gradedBy matches a student id', () => {
        const studentPeerReview: StudentRubric = { ...secondMarker('l1'), gradedBy: 'stu1' };
        expect(isSecondMarkerEntry(studentPeerReview, students)).toBe(false);
    });

    it('returns false when gradedBy is missing', () => {
        const entry: StudentRubric = { ...secondMarker('l1'), gradedBy: undefined };
        expect(isSecondMarkerEntry(entry, students)).toBe(false);
    });

    it('returns false for entries that are not peer reviews', () => {
        const entry: StudentRubric = { ...secondMarker('l1'), isPeerReview: false };
        expect(isSecondMarkerEntry(entry, students)).toBe(false);
    });

    it('returns false for a review written in the portal, even by a reviewer not on the list (#1521)', () => {
        const entry: StudentRubric = { ...secondMarker('l1'), gradedBy: 'classmate', peerAssignmentId: 'pa1' };
        expect(isSecondMarkerEntry(entry, students)).toBe(false);
        expect(isSecondMarkerEntry(entry, students, ['classmate'])).toBe(false);
    });

    describe('with a known colleague directory (exact id matching)', () => {
        const colleagueIds = ['colleague-uuid-1', 'colleague-uuid-2'];

        it('treats a peer review as a co-grade when gradedBy exactly matches a colleague id', () => {
            const entry: StudentRubric = { ...secondMarker('l1'), gradedBy: 'colleague-uuid-1' };
            expect(isSecondMarkerEntry(entry, students, colleagueIds)).toBe(true);
        });

        it('rejects a near-miss id that does not exactly match a colleague id', () => {
            const entry: StudentRubric = { ...secondMarker('l1'), gradedBy: 'colleague-uuid-1 ' };
            expect(isSecondMarkerEntry(entry, students, colleagueIds)).toBe(false);
        });

        it('does not misclassify a student peer review even if a colleague directory is provided', () => {
            const entry: StudentRubric = { ...secondMarker('l1'), gradedBy: 'stu1' };
            expect(isSecondMarkerEntry(entry, students, colleagueIds)).toBe(false);
        });

        it('rejects gradedBy values absent from the colleague directory, regardless of student list', () => {
            const entry: StudentRubric = { ...secondMarker('l1'), gradedBy: 'unknown-legacy-free-text' };
            expect(isSecondMarkerEntry(entry, students, colleagueIds)).toBe(false);
        });
    });
});

describe('getModerationQueue', () => {
    it('measures the disagreement as a percentage of the rubric maximum (#609)', () => {
        // Baseline 8 vs second marker 0 on a 10-point rubric: 8 points = 80%.
        const weighted: Rubric = { ...rubric, scoringMode: 'weighted-percentage' };
        const [item] = getModerationQueue([weighted], [baseline()], [secondMarker('l2')], students, 80);
        expect(item.deltaPercent).toBe(80);
        expect(getModerationQueue([weighted], [baseline()], [secondMarker('l2')], students, 81)).toHaveLength(0);
    });

    it('uses the configured maximum for total-points rubrics', () => {
        // Same 8-point disagreement, but the teacher configured 20 points as the maximum: 40%.
        const [item] = getModerationQueue([rubric], [baseline()], [secondMarker('l2')], students, 40);
        expect(item.deltaPercent).toBe(40);
        expect(getModerationQueue([rubric], [baseline()], [secondMarker('l2')], students, 41)).toHaveLength(0);
    });

    it('skips second-marker reviews that were already resolved', () => {
        const resolved = markModerationResolved(secondMarker('l2'), 'kept-baseline');
        expect(resolved.moderationResolution).toBe('kept-baseline');
        expect(resolved.moderationResolvedAt).toEqual(expect.any(String));
        expect(getModerationQueue([rubric], [baseline()], [resolved], students, 1)).toHaveLength(0);
    });

    it('flags a student when the two markers disagree above the threshold', () => {
        const queue = getModerationQueue([rubric], [baseline()], [secondMarker('l2')], students, 1);
        expect(queue).toHaveLength(1);
        expect(queue[0].studentId).toBe('stu1');
        expect(queue[0].secondMarkerId).toBe('teacher-b@school.org');
        expect(queue[0].totalAbsDelta).toBeGreaterThanOrEqual(1);
    });

    it('does not flag agreeing markers', () => {
        const queue = getModerationQueue([rubric], [baseline()], [secondMarker('l1')], students, 1);
        expect(queue).toHaveLength(0);
    });

    it('ignores real student peer reviews', () => {
        const studentPeerReview = { ...secondMarker('l2'), gradedBy: 'stu1' };
        const queue = getModerationQueue([rubric], [baseline()], [studentPeerReview], students, 1);
        expect(queue).toHaveLength(0);
    });

    it('uses exact colleague-id matching when a colleague directory is supplied', () => {
        const entry = { ...secondMarker('l2'), gradedBy: 'colleague-uuid-1' };
        const queue = getModerationQueue([rubric], [baseline()], [entry], students, 1, ['colleague-uuid-1']);
        expect(queue).toHaveLength(1);
        expect(queue[0].secondMarkerId).toBe('colleague-uuid-1');
    });

    it('ignores entries whose gradedBy is absent from a supplied colleague directory', () => {
        const entry = { ...secondMarker('l2'), gradedBy: 'colleague-uuid-1 typo' };
        const queue = getModerationQueue([rubric], [baseline()], [entry], students, 1, ['colleague-uuid-1']);
        expect(queue).toHaveLength(0);
    });

    it('skips second-marker entries whose rubric no longer exists', () => {
        const orphan = { ...secondMarker('l2'), rubricId: 'missing-rubric' };
        const queue = getModerationQueue([rubric], [baseline()], [orphan], students, 1);
        expect(queue).toHaveLength(0);
    });

    it('skips second-marker entries with no baseline grade to compare against', () => {
        const orphan = { ...secondMarker('l2'), studentId: 'no-baseline-student' };
        const queue = getModerationQueue([rubric], [baseline()], [orphan], students, 1);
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
            students,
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
        const queue = getModerationQueue(
            [rubric],
            [baselineStu1, baselineStu2],
            [secondStu1, secondStu2],
            [
                { id: 'stu1', name: 'A', classId: 'c1' },
                { id: 'stu2', name: 'B', classId: 'c1' },
            ] as Student[],
            1
        );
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
