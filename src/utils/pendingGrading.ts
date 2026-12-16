import type { EssayAssignment, EssaySubmission, Student, StudentRubric, StudentTest, Test } from '../types';
import { attemptNeedsReview } from './testAutoConfirm';

export interface PendingGradingInput {
    students: Pick<Student, 'id' | 'archivedAt'>[];
    tests: (Pick<Test, 'id' | 'name' | 'mode'> & Partial<Pick<Test, 'questions' | 'autoConfirmScores'>>)[];
    studentTests: (Pick<StudentTest, 'id' | 'testId' | 'studentId' | 'status' | 'submittedAt'> &
        Partial<Pick<StudentTest, 'answers'>>)[];
    essayAssignments: Pick<EssayAssignment, 'teacherKey' | 'title'>[];
    essaySubmissions: Pick<
        EssaySubmission,
        'teacherKey' | 'assignmentStudentId' | 'assignmentRubricId' | 'submittedAt'
    >[];
    studentRubrics: Pick<StudentRubric, 'studentId' | 'rubricId' | 'gradedAt' | 'isPeerReview' | 'deletedAt'>[];
}

type AttemptLike = PendingGradingInput['studentTests'][number];
type TestLike = PendingGradingInput['tests'][number];

/** A handed-in, non-practice attempt with something left that a teacher has to mark. */
export function testAttemptAwaitsGrading(st: AttemptLike, test: TestLike | undefined): boolean {
    if (st.status !== 'submitted' || !st.submittedAt) return false;
    // Practice attempts are self-checked and never move to 'graded', so they'd sit here forever.
    if (test?.mode === 'practice') return false;
    // Everything in it was auto-confirmed, so there is nothing left for a teacher to grade.
    if (test?.questions && st.answers && !attemptNeedsReview({ ...test, questions: test.questions }, st as StudentTest))
        return false;
    return true;
}

/** No teacher grade for the essay's rubric since it was handed in (a resubmission needs grading again). */
export function essaySubmissionAwaitsGrading(
    sub: Pick<EssaySubmission, 'assignmentStudentId' | 'assignmentRubricId' | 'submittedAt'>,
    studentRubrics: PendingGradingInput['studentRubrics']
): boolean {
    return !studentRubrics.some(
        (sr) =>
            sr.studentId === sub.assignmentStudentId &&
            sr.rubricId === sub.assignmentRubricId &&
            !sr.isPeerReview &&
            !sr.deletedAt &&
            !!sr.gradedAt &&
            sr.gradedAt >= sub.submittedAt
    );
}
