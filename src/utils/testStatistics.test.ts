import { describe, it, expect } from 'vitest';
import type { GradeScale, Student, StudentTest, Test, TestQuestion } from '../types';
import { buildTestStatistics, isStatisticsTest } from './testStatistics';

const scale: GradeScale = {
    id: 'gs',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 80, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 79, label: 'B', color: '#eab308' },
    ],
};

const question = (id: string, points: number, prompt = id): TestQuestion =>
    ({ id, prompt, type: 'short-answer', points }) as TestQuestion;

const test: Test = {
    id: 't1',
    name: 'Unit test',
    questions: [question('q1', 4), question('q2', 6)],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00Z',
};

const students: Student[] = [
    { id: 's1', name: 'Bob', classId: 'c1' },
    { id: 's2', name: 'alice', classId: 'c1' },
    { id: 's3', name: 'Cleo', classId: 'c1' },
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

describe('buildTestStatistics', () => {
    it('scores each student, sorts by name and averages per question', () => {
        const data = buildTestStatistics({
            test,
            studentTests: [result('a', 's1', { q1: 4, q2: 6 }), result('b', 's2', { q1: 2, q2: 0 })],
            students,
            scale,
        });
        expect(data.rows.map((r) => r.student.name)).toEqual(['alice', 'Bob']);
        expect(data.rows.map((r) => r.percentage)).toEqual([20, 100]);
        expect(data.rows[0]).toMatchObject({ totalPoints: 2, maxPoints: 10, letterGrade: 'B' });
        expect(data.rows[1].questionScores).toEqual({ q1: 100, q2: 100 });
        expect(data.questions).toEqual([
            { id: 'q1', number: 1, prompt: 'q1', average: 75, sampleSize: 2 },
            { id: 'q2', number: 2, prompt: 'q2', average: 50, sampleSize: 2 },
        ]);
        expect(data.stats).toMatchObject({ average: 60, median: 60, highest: 100, lowest: 20 });
        expect(data.stats.distribution).toEqual([
            { label: 'A', color: '#22c55e', count: 1 },
            { label: 'B', color: '#eab308', count: 1 },
        ]);
    });

    it('counts absentees apart and leaves out unsubmitted work and students out of scope', () => {
        const data = buildTestStatistics({
            test,
            studentTests: [
                result('a', 's1', { q1: 4 }),
                result('b', 's2', {}, { absent: true, status: 'in_progress' }),
                result('c', 's3', { q1: 1 }, { status: 'in_progress' }),
                result('d', 'someone-else', { q1: 4 }),
            ],
            students,
            scale: null,
        });
        expect(data.rows.map((r) => r.student.id)).toEqual(['s1']);
        expect(data.rows[0].letterGrade).toBe('—');
        expect(data.rows[0].questionScores).toEqual({ q1: 100, q2: 0 });
        expect(data.absentCount).toBe(1);
        expect(data.stats.distribution).toEqual([]);
    });

    it('uses the latest attempt per student', () => {
        const data = buildTestStatistics({
            test,
            studentTests: [
                result('second', 's1', { q1: 4, q2: 6 }, { attemptNumber: 2 }),
                result('first', 's1', { q1: 0, q2: 0 }, { attemptNumber: 1 }),
            ],
            students,
            scale,
        });
        expect(data.rows.map((r) => r.studentTest.id)).toEqual(['second']);
    });

    it('skips a test without points', () => {
        const data = buildTestStatistics({
            test: { ...test, questions: [question('q1', 0)] },
            studentTests: [result('a', 's1', { q1: 0 })],
            students,
            scale,
        });
        expect(data.rows).toEqual([]);
        expect(data.questions).toEqual([]);
    });
});

describe('isStatisticsTest', () => {
    it('keeps graded assessments and drops practice and placement tests', () => {
        expect(isStatisticsTest(test)).toBe(true);
        expect(isStatisticsTest({ ...test, mode: 'assessment' })).toBe(true);
        expect(isStatisticsTest({ ...test, mode: 'practice' })).toBe(false);
        expect(isStatisticsTest({ ...test, mode: 'placement' })).toBe(false);
    });
});
