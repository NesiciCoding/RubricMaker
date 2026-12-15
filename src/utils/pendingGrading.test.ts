import { describe, expect, it } from 'vitest';
import { essaySubmissionAwaitsGrading, testAttemptAwaitsGrading } from './pendingGrading';

const submittedAt = '2026-10-02T12:00:00Z';

describe('testAttemptAwaitsGrading (#665)', () => {
    const test = { id: 't1', name: 'Unit 3 test', mode: 'assessment' as const };

    it('waits only for a handed-in attempt', () => {
        expect(
            testAttemptAwaitsGrading({ id: 'a', testId: 't1', studentId: 's1', status: 'submitted', submittedAt }, test)
        ).toBe(true);
        expect(
            testAttemptAwaitsGrading({ id: 'a', testId: 't1', studentId: 's1', status: 'graded', submittedAt }, test)
        ).toBe(false);
        expect(testAttemptAwaitsGrading({ id: 'a', testId: 't1', studentId: 's1', status: 'in_progress' }, test)).toBe(
            false
        );
    });

    it('leaves practice-mode tests out', () => {
        expect(
            testAttemptAwaitsGrading(
                { id: 'a', testId: 't1', studentId: 's1', status: 'submitted', submittedAt },
                { ...test, mode: 'practice' }
            )
        ).toBe(false);
    });
});

describe('essaySubmissionAwaitsGrading', () => {
    const submission = { assignmentStudentId: 's1', assignmentRubricId: 'r1', submittedAt };
    const pending = (studentRubrics: Parameters<typeof essaySubmissionAwaitsGrading>[1]) =>
        essaySubmissionAwaitsGrading(submission, studentRubrics);

    it('treats an essay as graded only by a live, non-peer grade given after it was handed in', () => {
        expect(pending([])).toBe(true);
        expect(
            pending([{ studentId: 's1', rubricId: 'r1', gradedAt: '2026-10-01T00:00:00Z', isPeerReview: false }])
        ).toBe(true);
        expect(
            pending([{ studentId: 's1', rubricId: 'r1', gradedAt: '2026-10-03T00:00:00Z', isPeerReview: true }])
        ).toBe(true);
        expect(
            pending([
                {
                    studentId: 's1',
                    rubricId: 'r1',
                    gradedAt: '2026-10-03T00:00:00Z',
                    isPeerReview: false,
                    deletedAt: '2026-10-04T00:00:00Z',
                },
            ])
        ).toBe(true);
        expect(
            pending([{ studentId: 's1', rubricId: 'r1', gradedAt: '2026-10-03T00:00:00Z', isPeerReview: false }])
        ).toBe(false);
    });
});
