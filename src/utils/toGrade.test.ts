import { describe, it, expect } from 'vitest';
import type { Rubric, Student, StudentRubric } from '../types';
import { findToGrade, findToGradeWork, groupToGrade, overdueToGrade, toGradePath } from './toGrade';

type Input = Parameters<typeof findToGrade>[0];

const base: Input = {
    students: [
        { id: 's1', archivedAt: undefined },
        { id: 's2', archivedAt: undefined },
        { id: 'gone', archivedAt: '2026-01-01T00:00:00Z' },
    ],
    tests: [
        { id: 't1', name: 'Quiz', mode: 'assessment' },
        { id: 'tp', name: 'Practice', mode: 'practice' },
    ],
    studentTests: [],
    essayAssignments: [{ teacherKey: 'k1', title: 'Argument essay' }],
    essaySubmissions: [],
    studentRubrics: [],
    rubrics: [{ id: 'r1', name: 'Essay rubric' }],
};

const run = (overrides: Partial<Input>) => findToGrade({ ...base, ...overrides });

const essay = (studentId: string, submittedAt: string, rubricId = 'r1', teacherKey = 'k1') => ({
    teacherKey,
    assignmentStudentId: studentId,
    assignmentRubricId: rubricId,
    submittedAt,
});

describe('findToGrade', () => {
    it('lists submitted test attempts regardless of age, but not practice, missing tests or archived students', () => {
        const items = run({
            studentTests: [
                {
                    id: 'a1',
                    testId: 't1',
                    studentId: 's1',
                    status: 'submitted' as const,
                    submittedAt: '2026-12-14T00:00:00Z',
                },
                {
                    id: 'a2',
                    testId: 't1',
                    studentId: 's2',
                    status: 'graded' as const,
                    submittedAt: '2026-12-01T00:00:00Z',
                },
                {
                    id: 'a3',
                    testId: 'tp',
                    studentId: 's2',
                    status: 'submitted' as const,
                    submittedAt: '2026-12-01T00:00:00Z',
                },
                {
                    id: 'a4',
                    testId: 'gone',
                    studentId: 's2',
                    status: 'submitted' as const,
                    submittedAt: '2026-12-01T00:00:00Z',
                },
                {
                    id: 'a5',
                    testId: 't1',
                    studentId: 'gone',
                    status: 'submitted' as const,
                    submittedAt: '2026-12-01T00:00:00Z',
                },
            ],
        });
        expect(items).toEqual([
            {
                kind: 'test',
                groupKey: 'test:t1',
                groupTitle: 'Quiz',
                studentId: 's1',
                submittedAt: '2026-12-14T00:00:00Z',
                testId: 't1',
                studentTestId: 'a1',
            },
        ]);
    });

    it('lists the latest ungraded essay per student, and a resubmission after a grade', () => {
        const items = run({
            essaySubmissions: [
                essay('s1', '2026-12-01T00:00:00Z'),
                essay('s1', '2026-12-03T00:00:00Z'),
                essay('s2', '2026-12-05T00:00:00Z'),
                essay('s2', '2026-12-02T00:00:00Z', 'r-deleted'),
            ],
            studentRubrics: [
                { studentId: 's2', rubricId: 'r1', gradedAt: '2026-12-04T00:00:00Z', isPeerReview: false },
                { studentId: 's1', rubricId: 'r1', gradedAt: '2026-12-09T00:00:00Z', isPeerReview: true },
            ],
        });
        expect(items.map((i) => [i.studentId, i.submittedAt, i.groupTitle])).toEqual([
            ['s1', '2026-12-03T00:00:00Z', 'Argument essay'],
            ['s2', '2026-12-05T00:00:00Z', 'Argument essay'],
        ]);
    });

    it('leaves out an essay graded since it was handed in', () => {
        const items = run({
            essaySubmissions: [essay('s1', '2026-12-01T00:00:00Z')],
            studentRubrics: [
                { studentId: 's1', rubricId: 'r1', gradedAt: '2026-12-02T00:00:00Z', isPeerReview: false },
            ],
        });
        expect(items).toEqual([]);
    });

    it('falls back to the rubric name for an essay without an assignment', () => {
        const [item] = run({ essaySubmissions: [essay('s1', '2026-12-01T00:00:00Z', 'r1', 'k-x')] });
        expect(item.groupTitle).toBe('Essay rubric');
    });
});

describe('groupToGrade', () => {
    it('groups per assignment, the one waiting longest first', () => {
        const items = run({
            essaySubmissions: [essay('s1', '2026-12-05T00:00:00Z'), essay('s2', '2026-12-06T00:00:00Z')],
            studentTests: [
                {
                    id: 'a1',
                    testId: 't1',
                    studentId: 's1',
                    status: 'submitted' as const,
                    submittedAt: '2026-12-02T00:00:00Z',
                },
            ],
        });
        const groups = groupToGrade(items);
        expect(groups.map((g) => [g.key, g.items.length, g.oldestSubmittedAt])).toEqual([
            ['test:t1', 1, '2026-12-02T00:00:00Z'],
            ['essay:k1', 2, '2026-12-05T00:00:00Z'],
        ]);
    });
});

describe('toGradePath', () => {
    it('opens essays in rubric grading and tests in their results, both returning to the origin', () => {
        const [testItem] = run({
            studentTests: [
                {
                    id: 'a1',
                    testId: 't1',
                    studentId: 's1',
                    status: 'submitted' as const,
                    submittedAt: '2026-12-02T00:00:00Z',
                },
            ],
        });
        const [essayItem] = run({ essaySubmissions: [essay('s1', '2026-12-01T00:00:00Z')] });
        expect(toGradePath(testItem, '/to-grade')).toBe('/tests/t1/results/a1?from=%2Fto-grade');
        expect(toGradePath(essayItem, '/to-grade')).toBe('/rubrics/r1/grade/s1?from=%2Fto-grade');
    });
});

describe('findToGradeWork (#1528)', () => {
    const rubric = {
        id: 'r1',
        name: 'Essay rubric',
        criteria: [
            {
                id: 'c1',
                title: 'Argument',
                description: '',
                weight: 100,
                levels: [
                    { id: 'low', label: 'Low', minPoints: 1, maxPoints: 1, description: '', subItems: [] },
                    { id: 'high', label: 'High', minPoints: 4, maxPoints: 4, description: '', subItems: [] },
                ],
            },
        ],
        totalMaxPoints: 4,
        scoringMode: 'weighted-percentage',
    } as unknown as Rubric;
    const grade = (
        id: string,
        studentId: string,
        levelId: string,
        extra: Partial<StudentRubric> = {}
    ): StudentRubric => ({
        id,
        rubricId: 'r1',
        studentId,
        entries: [{ criterionId: 'c1', levelId, checkedSubItems: [], comment: '' }],
        overallComment: '',
        gradedAt: '2026-10-01T00:00:00Z',
        isPeerReview: false,
        ...extra,
    });
    const students: Student[] = [
        { id: 's1', name: 'Ann', classId: 'a' },
        { id: 's2', name: 'Bo', classId: 'b' },
    ];
    const input = {
        ...base,
        students,
        rubrics: [rubric],
        studentRubrics: [grade('g1', 's1', 'low'), grade('g2', 's2', 'low')],
        peerReviews: [
            grade('p1', 's1', 'high', { isPeerReview: true, gradedBy: 'colleague', markerRole: 'second' }),
            grade('p2', 's2', 'high', { isPeerReview: true, gradedBy: 'colleague', markerRole: 'second' }),
        ],
        essaySubmissions: [essay('s1', '2026-10-05T00:00:00Z')],
        moderationThresholdPercent: 10,
    };

    it('counts hand-ins and disputed second marks together', () => {
        const work = findToGradeWork(input);
        expect(work.items).toHaveLength(1);
        expect(work.disputes.map((d) => d.studentId)).toEqual(['s1', 's2']);
        expect(work.total).toBe(3);
    });

    it('narrows to a class without mistaking another class’s students for colleagues', () => {
        const work = findToGradeWork(input, (id) => id === 's2');
        expect(work.items).toEqual([]);
        expect(work.disputes.map((d) => d.studentId)).toEqual(['s2']);
        expect(work.total).toBe(1);
    });

    it('leaves a second mark below the threshold out', () => {
        expect(findToGradeWork({ ...input, moderationThresholdPercent: 90 }).disputes).toEqual([]);
    });
});

describe('overdueToGrade', () => {
    it('keeps the items waiting at least the threshold', () => {
        const now = Date.parse('2026-10-12T00:00:00Z');
        const items = findToGrade({
            ...base,
            essaySubmissions: [essay('s1', '2026-10-01T00:00:00Z'), essay('s2', '2026-10-10T00:00:00Z')],
        });
        expect(overdueToGrade(items, 7, now).map((item) => item.studentId)).toEqual(['s1']);
    });
});
