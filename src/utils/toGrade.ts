import type { EssayAssignment, Rubric, Student, StudentRubric } from '../types';
import { getModerationQueue, type ModerationQueueItem } from './coGradingModerationQueue';
import { FROM_QUEUE_PARAM, gradeStudentPath } from './gradingQueue';
import { essaySubmissionAwaitsGrading, testAttemptAwaitsGrading, type PendingGradingInput } from './pendingGrading';

export interface ToGradeItem {
    kind: 'essay' | 'test';
    /** `essay:<teacherKey>` or `test:<testId>`, one per assignment. */
    groupKey: string;
    groupTitle: string;
    studentId: string;
    /** The latest hand-in, which is the one to grade. */
    submittedAt: string;
    rubricId?: string;
    testId?: string;
    studentTestId?: string;
}

export interface ToGradeGroup {
    key: string;
    kind: ToGradeItem['kind'];
    title: string;
    items: ToGradeItem[];
    oldestSubmittedAt: string;
}

type ToGradeInput = Omit<PendingGradingInput, 'essayAssignments'> & {
    essayAssignments: Pick<EssayAssignment, 'teacherKey' | 'title'>[];
    rubrics: Pick<Rubric, 'id' | 'name'>[];
};

/**
 * Everything handed in and not yet graded, whatever its age (#1507): one item per student per essay
 * assignment or test attempt. Unlike the overdue reminders, nothing is held back until it is old.
 * Work whose rubric or test no longer exists is left out, since there is no screen to grade it in.
 */
export function findToGrade({
    students,
    tests,
    studentTests,
    essayAssignments,
    essaySubmissions,
    studentRubrics,
    rubrics,
}: ToGradeInput): ToGradeItem[] {
    const active = new Set(students.filter((s) => !s.archivedAt).map((s) => s.id));
    const items: ToGradeItem[] = [];

    for (const st of studentTests) {
        if (!active.has(st.studentId)) continue;
        const test = tests.find((t) => t.id === st.testId);
        if (!test || !testAttemptAwaitsGrading(st, test)) continue;
        items.push({
            kind: 'test',
            groupKey: `test:${test.id}`,
            groupTitle: test.name,
            studentId: st.studentId,
            submittedAt: st.submittedAt!,
            testId: test.id,
            studentTestId: st.id,
        });
    }

    const essays = new Map<string, ToGradeItem>();
    for (const sub of essaySubmissions) {
        const studentId = sub.assignmentStudentId;
        if (!active.has(studentId) || !rubrics.some((r) => r.id === sub.assignmentRubricId)) continue;
        if (!essaySubmissionAwaitsGrading(sub, studentRubrics)) continue;
        const key = `${sub.teacherKey}\u0000${sub.assignmentRubricId}\u0000${studentId}`;
        const existing = essays.get(key);
        if (existing && existing.submittedAt >= sub.submittedAt) continue;
        const assignment = essayAssignments.find((a) => a.teacherKey === sub.teacherKey);
        essays.set(key, {
            kind: 'essay',
            groupKey: `essay:${sub.teacherKey}`,
            groupTitle:
                assignment?.title ?? rubrics.find((r) => r.id === sub.assignmentRubricId)?.name ?? sub.teacherKey,
            studentId,
            submittedAt: sub.submittedAt,
            rubricId: sub.assignmentRubricId,
        });
    }
    items.push(...essays.values());

    return items.sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
}

/** Items per assignment, the assignment waiting longest first. */
export function groupToGrade(items: ToGradeItem[]): ToGradeGroup[] {
    const groups = new Map<string, ToGradeGroup>();
    for (const item of items) {
        const group = groups.get(item.groupKey);
        if (group) {
            group.items.push(item);
            if (item.submittedAt < group.oldestSubmittedAt) group.oldestSubmittedAt = item.submittedAt;
        } else {
            groups.set(item.groupKey, {
                key: item.groupKey,
                kind: item.kind,
                title: item.groupTitle,
                items: [item],
                oldestSubmittedAt: item.submittedAt,
            });
        }
    }
    return [...groups.values()].sort((a, b) => a.oldestSubmittedAt.localeCompare(b.oldestSubmittedAt));
}

/** The screen that grades an item; `origin` is where its Back button returns. */
export function toGradePath(item: ToGradeItem, origin: string): string {
    if (item.kind === 'essay') return gradeStudentPath(item.rubricId!, item.studentId, origin);
    return `/tests/${item.testId}/results/${item.studentTestId}?${FROM_QUEUE_PARAM}=${encodeURIComponent(origin)}`;
}

export interface ToGradeWork {
    items: ToGradeItem[];
    /** Second marks that disagree with the first grade by at least the moderation threshold. */
    disputes: ModerationQueueItem[];
    total: number;
}

type ToGradeWorkInput = Omit<ToGradeInput, 'students' | 'studentRubrics' | 'rubrics'> & {
    students: Student[];
    studentRubrics: StudentRubric[];
    peerReviews: StudentRubric[];
    rubrics: Rubric[];
    moderationThresholdPercent: number;
};

/**
 * All grading work, the one list behind To grade, its sidebar badge, the bell and the Dashboard's
 * Needs grading tile (#1528), so they cannot disagree on the count. `includeStudent` narrows the
 * result (To grade's class filter) without narrowing the roster that tells a student's peer
 * review from a colleague's second mark.
 */
export function findToGradeWork(
    { peerReviews, moderationThresholdPercent, ...input }: ToGradeWorkInput,
    includeStudent: (studentId: string) => boolean = () => true
): ToGradeWork {
    const students = input.students.filter((s) => !s.archivedAt);
    const studentRubrics = input.studentRubrics.filter((sr) => !sr.deletedAt);
    const items = findToGrade({ ...input, students, studentRubrics }).filter((item) => includeStudent(item.studentId));
    const disputes = getModerationQueue(
        input.rubrics,
        studentRubrics,
        peerReviews,
        students,
        moderationThresholdPercent
    ).filter((item) => includeStudent(item.studentId));
    return { items, disputes, total: items.length + disputes.length };
}

/** Items handed in at least `thresholdDays` ago: the ones the bell's reminder is about. */
export function overdueToGrade(items: ToGradeItem[], thresholdDays: number, now = Date.now()): ToGradeItem[] {
    return items.filter((item) => now - new Date(item.submittedAt).getTime() >= thresholdDays * 86_400_000);
}
