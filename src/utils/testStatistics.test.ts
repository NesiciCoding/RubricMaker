import { describe, it, expect } from 'vitest';
import type { Class, GradeScale, Student, StudentTest, Test, TestQuestion } from '../types';
import { buildTestStatistics, isStatisticsTest, type TestStatisticsInput } from './testStatistics';

const scale: GradeScale = {
    id: 'gs',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 80, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 79, label: 'B', color: '#eab308' },
    ],
};

const question = (id: string, points: number, extra: Partial<TestQuestion> = {}): TestQuestion =>
    ({ id, prompt: id, type: 'short-answer', points, ...extra }) as TestQuestion;

const test: Test = {
    id: 't1',
    name: 'Unit test',
    questions: [question('q1', 4), question('q2', 6)],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00Z',
};

const classes: Class[] = [
    { id: 'c1', name: '3H1' },
    { id: 'c2', name: '3H2' },
];

const students: Student[] = [
    { id: 's1', name: 'Bob', classId: 'c1' },
    { id: 's2', name: 'alice', classId: 'c1' },
    { id: 's3', name: 'Cleo', classId: 'c2' },
];

const result = (id: string, studentId: string, points: Record<string, number>, extra: Partial<StudentTest> = {}) =>
    ({
        id,
        testId: 't1',
        studentId,
        answers: Object.entries(points).map(([questionId, pointsEarned]) => ({
            questionId,
            response: 'x',
            pointsEarned,
        })),
        status: 'graded',
        startedAt: '2026-01-02T00:00:00Z',
        gradedAt: '2026-01-03T00:00:00Z',
        ...extra,
    }) as StudentTest;

function build(overrides: Partial<TestStatisticsInput> & Pick<TestStatisticsInput, 'studentTests'>) {
    return buildTestStatistics({ test, students, classes, scale, passThreshold: 55, ...overrides });
}

describe('buildTestStatistics', () => {
    it('scores each student, sorts by name and averages per question', () => {
        const data = build({
            studentTests: [result('a', 's1', { q1: 4, q2: 6 }), result('b', 's2', { q1: 2, q2: 0 })],
        });
        expect(data.rows.map((r) => r.student.name)).toEqual(['alice', 'Bob']);
        expect(data.rows.map((r) => r.percentage)).toEqual([20, 100]);
        expect(data.rows[0]).toMatchObject({ totalPoints: 2, maxPoints: 10, passed: false });
        expect(data.rows[0].grade.label).toBe('B');
        expect(data.rows[1].questionScores).toEqual({ q1: 100, q2: 100 });
        expect(data.questions).toEqual([
            { id: 'q1', number: 1, prompt: 'q1', average: 75, sampleSize: 2 },
            { id: 'q2', number: 2, prompt: 'q2', average: 50, sampleSize: 2 },
        ]);
        expect(data.stats).toEqual({ average: 60, median: 60, highest: 100, lowest: 20 });
        expect(data.distributionKind).toBe('scale');
        expect(data.distribution).toEqual([
            { label: 'A', color: '#22c55e', count: 1 },
            { label: 'B', color: '#eab308', count: 1 },
        ]);
        // A scale norm gives no verdict, so the teacher's pass mark decides.
        expect(data.passRate).toBe(50);
        expect(data.meanGrade).toBeNull();
    });

    it('counts absentees apart and leaves out unsubmitted work and students out of scope', () => {
        const data = build({
            studentTests: [
                result('a', 's1', { q1: 4 }),
                result('b', 's2', {}, { absent: true, status: 'in_progress' }),
                result('c', 's3', { q1: 1 }, { status: 'in_progress' }),
                result('d', 'someone-else', { q1: 4 }),
            ],
            scale: null,
        });
        expect(data.rows.map((r) => r.student.id)).toEqual(['s1']);
        expect(data.rows[0].grade.label).toBe('—');
        expect(data.rows[0].questionScores).toEqual({ q1: 100, q2: 0 });
        expect(data.absentCount).toBe(1);
        expect(data.distribution).toEqual([]);
    });

    it('uses the latest attempt per student', () => {
        const data = build({
            studentTests: [
                result('second', 's1', { q1: 4, q2: 6 }, { attemptNumber: 2 }),
                result('first', 's1', { q1: 0, q2: 0 }, { attemptNumber: 1 }),
            ],
        });
        expect(data.rows.map((r) => r.studentTest.id)).toEqual(['second']);
    });

    it('skips a test without points', () => {
        const data = build({
            test: { ...test, questions: [question('q1', 0)] },
            studentTests: [result('a', 's1', { q1: 0 })],
        });
        expect(data.rows).toEqual([]);
        expect(data.questions).toEqual([]);
        expect(data.passRate).toBeNull();
    });

    it('leaves a total-only result out of the per-question figures', () => {
        const data = build({
            studentTests: [result('a', 's1', {}, { rawTotalPoints: 7 }), result('b', 's2', { q1: 4, q2: 3 })],
        });
        expect(data.rows.find((r) => r.student.id === 's1')).toMatchObject({ percentage: 70, questionScores: {} });
        expect(data.questions.map((q) => q.sampleSize)).toEqual([1, 1]);
    });

    it('grades with a numeric norm: 1–10 buckets, pass verdicts and the mean grade', () => {
        const data = build({
            test: { ...test, gradingNorm: { type: 'caesura', passPoints: 5 }, passGrade: 5.5 },
            studentTests: [result('a', 's1', { q1: 4, q2: 6 }), result('b', 's2', { q1: 2, q2: 0 })],
        });
        expect(data.distributionKind).toBe('grades');
        expect(data.distribution).toHaveLength(10);
        expect(data.distribution.find((d) => d.label === '10')).toMatchObject({ count: 1 });
        expect(data.distribution.find((d) => d.label === '5')!.color).not.toBe(
            data.distribution.find((d) => d.label === '6')!.color
        );
        expect(data.rows.map((r) => r.passed)).toEqual([false, true]);
        expect(data.passRate).toBe(50);
        expect(data.meanGrade).toBe(round1(mean(data.rows.map((r) => r.grade.numeric!))));
    });

    it('grades with a label table: distribution by label, lowest first', () => {
        const data = build({
            test: {
                ...test,
                gradingNorm: {
                    type: 'table',
                    tiers: [{ id: 'all', passFrom: 'V' }],
                    rows: [
                        { minPoints: 0, grades: { all: 'O' } },
                        { minPoints: 5, grades: { all: 'V' } },
                        { minPoints: 9, grades: { all: 'G' } },
                    ],
                },
            },
            studentTests: [
                result('a', 's1', { q1: 4, q2: 6 }),
                result('b', 's2', { q1: 2, q2: 0 }),
                result('c', 's3', { q1: 4, q2: 2 }),
            ],
        });
        expect(data.distributionKind).toBe('labels');
        expect(data.distribution.map((d) => [d.label, d.count])).toEqual([
            ['O', 1],
            ['V', 1],
            ['G', 1],
        ]);
        expect(data.passRate).toBe(66.7);
        expect(data.meanGrade).toBeNull();
    });

    it('breaks the results down per class, linked skill and section', () => {
        const data = build({
            test: {
                ...test,
                sections: [
                    { id: 'sa', title: 'Reading' },
                    { id: 'sb', title: 'Grammar' },
                ],
                questions: [
                    question('q1', 4, {
                        sectionId: 'sa',
                        linkedCefrDescriptors: [{ descriptorId: 'd1', descriptionEn: 'Can read' }],
                    } as Partial<TestQuestion>),
                    question('q2', 6, { sectionId: 'sb' }),
                ],
            } as Test,
            studentTests: [
                result('a', 's1', { q1: 4, q2: 6 }),
                result('b', 's2', { q1: 2, q2: 0 }),
                result('c', 's3', { q1: 0, q2: 3 }),
            ],
        });
        expect(data.classes).toEqual([
            { id: 'c1', label: '3H1', average: 60, sampleSize: 2, passRate: 50 },
            { id: 'c2', label: '3H2', average: 30, sampleSize: 1, passRate: 0 },
        ]);
        expect(data.skills).toEqual([{ id: 'd1', label: 'Can read', average: 50, sampleSize: 3 }]);
        expect(data.sections).toEqual([
            { id: 'sa', label: 'Reading', average: 50, sampleSize: 3 },
            { id: 'sb', label: 'Grammar', average: 50, sampleSize: 3 },
        ]);
        expect(data.rows.find((r) => r.student.id === 's3')!.sectionScores).toEqual({ sa: 0, sb: 50 });
    });

    it('drops a single section, which would only repeat the total', () => {
        const data = build({
            test: {
                ...test,
                sections: [{ id: 'sa', title: 'All' }],
                questions: [question('q1', 4, { sectionId: 'sa' })],
            },
            studentTests: [result('a', 's1', { q1: 4 })],
        });
        expect(data.sections).toEqual([]);
    });

    it('scores only the variant each student was given', () => {
        const data = build({
            test: { ...test, questions: [question('q1', 4), question('q1b', 4, { variantOfQuestionId: 'q1' })] },
            studentTests: [
                result('a', 's1', { q1: 4 }, { deliveredVariantIds: ['q1'] }),
                result('b', 's2', { q1b: 2 }, { deliveredVariantIds: ['q1b'] }),
            ],
        });
        expect(data.rows.map((r) => r.questionScores)).toEqual([{ q1b: 50 }, { q1: 100 }]);
        expect(data.questions.map((q) => [q.id, q.sampleSize])).toEqual([
            ['q1', 1],
            ['q1b', 1],
        ]);
    });
});

function mean(values: number[]) {
    return values.reduce((a, b) => a + b, 0) / values.length;
}

function round1(n: number) {
    return parseFloat(n.toFixed(1));
}

describe('isStatisticsTest', () => {
    it('keeps graded assessments and drops practice and placement tests', () => {
        expect(isStatisticsTest(test)).toBe(true);
        expect(isStatisticsTest({ ...test, mode: 'assessment' })).toBe(true);
        expect(isStatisticsTest({ ...test, mode: 'practice' })).toBe(false);
        expect(isStatisticsTest({ ...test, mode: 'placement' })).toBe(false);
    });
});
