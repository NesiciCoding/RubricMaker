import type { GradeScale, Student, StudentTest, Test, TestAnswer } from '../types';
import { calcGradeColor, calcLetterGrade, calcScoreStats, type ClassStats } from './gradeCalc';
import { countsTowardsProgress, testResultDate } from './assessmentTimeline';
import { scoreStudentTest } from './studentTestScore';
import { scoreTestAnswerInTest } from './testCalc';
import { effectiveTestQuestions } from './testSummaryAggregator';
import { clamp } from './clamp';

export interface TestStatsRow {
    studentTest: StudentTest;
    student: Student;
    percentage: number;
    totalPoints: number;
    maxPoints: number;
    letterGrade: string;
    gradeColor: string;
    date: string;
    /** Percentage earned per question the student was presented, keyed by question id; empty for a total-only result. */
    questionScores: Record<string, number>;
}

export interface TestStatsQuestion {
    id: string;
    /** 1-based position in the test, for a "Q3" label */
    number: number;
    prompt: string;
    average: number;
    sampleSize: number;
}

export interface TestStatistics {
    rows: TestStatsRow[];
    absentCount: number;
    questions: TestStatsQuestion[];
    stats: ClassStats;
}

export interface TestStatisticsInput {
    test: Test;
    studentTests: StudentTest[];
    /** Students in scope (already narrowed to a class when one is selected). */
    students: Student[];
    scale: GradeScale | null;
}

/** The tests the By Test view can analyse: graded assessments, the same set the progress trends and advanced query use. */
export function isStatisticsTest(test: Test): boolean {
    return countsTowardsProgress(test);
}

function isScored(st: StudentTest): boolean {
    return st.status === 'submitted' || st.status === 'graded';
}

/** A retake replaces the earlier attempt, as on the score sheet. */
function latestPerStudent(studentTests: StudentTest[]): StudentTest[] {
    const byStudent = new Map<string, StudentTest>();
    for (const st of studentTests) {
        const prev = byStudent.get(st.studentId);
        if (!prev || (st.attemptNumber ?? 1) >= (prev.attemptNumber ?? 1)) byStudent.set(st.studentId, st);
    }
    return [...byStudent.values()];
}

function round1(n: number): number {
    return parseFloat(n.toFixed(1));
}

export function buildTestStatistics({ test, studentTests, students, scale }: TestStatisticsInput): TestStatistics {
    const studentById = new Map(students.map((s) => [s.id, s]));
    const latest = latestPerStudent(
        studentTests.filter((st) => st.testId === test.id && studentById.has(st.studentId))
    );
    const absentCount = latest.filter((st) => st.absent).length;

    const rows: TestStatsRow[] = [];
    for (const studentTest of latest) {
        if (studentTest.absent || !isScored(studentTest)) continue;
        const score = scoreStudentTest(test, studentTest);
        // A test without any points has no meaningful percentage and would drag averages to 0.
        if (score.maxPoints <= 0) continue;
        const answers = new Map<string, TestAnswer>();
        for (const a of studentTest.answers) answers.set(a.questionId, a);
        const questionScores: Record<string, number> = {};
        // A total typed in without answers says nothing about the individual questions.
        for (const q of studentTest.answers.length > 0 ? score.pathQuestions : []) {
            if (q.points <= 0) continue;
            const answer = answers.get(q.id);
            const earned = answer ? scoreTestAnswerInTest(score.scoredTest, q, answer) : 0;
            questionScores[q.id] = round1(clamp((earned / q.points) * 100, 0, 100));
        }
        rows.push({
            studentTest,
            student: studentById.get(studentTest.studentId)!,
            percentage: score.percentage,
            totalPoints: score.totalPoints,
            maxPoints: score.maxPoints,
            letterGrade: scale ? calcLetterGrade(score.percentage, scale) : '—',
            gradeColor: scale ? calcGradeColor(score.percentage, scale) : '#6b7280',
            date: testResultDate(studentTest),
            questionScores,
        });
    }
    rows.sort((a, b) => a.student.name.toLowerCase().localeCompare(b.student.name.toLowerCase()));

    const questions: TestStatsQuestion[] = [];
    effectiveTestQuestions(
        null,
        rows.map((r) => r.studentTest),
        test
    ).forEach((q, index) => {
        const samples = rows.flatMap((r) => (q.id in r.questionScores ? [r.questionScores[q.id]] : []));
        if (samples.length === 0) return;
        questions.push({
            id: q.id,
            number: index + 1,
            prompt: q.prompt,
            average: round1(samples.reduce((a, b) => a + b, 0) / samples.length),
            sampleSize: samples.length,
        });
    });

    return {
        rows,
        absentCount,
        questions,
        stats: calcScoreStats(
            rows.map((r) => r.percentage),
            scale
        ),
    };
}
