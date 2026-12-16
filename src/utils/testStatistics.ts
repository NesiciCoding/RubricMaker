import type { Class, GradeScale, Student, StudentTest, Test, TestAnswer } from '../types';
import { calcScoreStats, type ClassStats } from './gradeCalc';
import { countsTowardsProgress, testResultDate } from './assessmentTimeline';
import { scoreStudentTest } from './studentTestScore';
import { scoreTestAnswerInTest } from './testCalc';
import { effectiveTestQuestions, skillGroupsForTest } from './testSummaryAggregator';
import {
    DEFAULT_PASS_GRADE,
    FAIL_COLOR,
    PASS_COLOR,
    labelDistribution,
    resolveTestGrade,
    testNorm,
    type TestGradeResult,
} from './testGradingNorm';
import { clamp } from './clamp';

export interface TestStatsRow {
    studentTest: StudentTest;
    student: Student;
    percentage: number;
    totalPoints: number;
    maxPoints: number;
    /** The grade under the test's own norm (scale letter, 1–10 grade or norm-table label), as the score sheet shows it. */
    grade: TestGradeResult;
    /** The norm's verdict when it gives one, else the percentage against the teacher's pass mark. */
    passed: boolean;
    date: string;
    /** Percentage earned per question the student was presented, keyed by question id; empty for a total-only result. */
    questionScores: Record<string, number>;
    /** Percentage earned per test section, over the questions of it the student was presented. */
    sectionScores: Record<string, number>;
}

export interface TestStatsQuestion {
    id: string;
    /** 1-based position in the test, for a "Q3" label */
    number: number;
    prompt: string;
    average: number;
    sampleSize: number;
}

export interface TestStatsGroup {
    id: string;
    label: string;
    average: number;
    /** Scored answers (skills) or students (sections, classes) behind the average. */
    sampleSize: number;
}

export interface TestStatsClass extends TestStatsGroup {
    passRate: number;
}

/** How the grade distribution is bucketed: the scale's letters, 1–10 grades, or a norm table's labels. */
export type TestDistributionKind = 'scale' | 'grades' | 'labels';

export interface TestStatistics {
    rows: TestStatsRow[];
    absentCount: number;
    questions: TestStatsQuestion[];
    stats: Omit<ClassStats, 'distribution'>;
    distribution: { label: string; count: number; color: string }[];
    distributionKind: TestDistributionKind;
    /** Share of results that passed, 0–100; null without results. */
    passRate: number | null;
    /** Mean of the numeric grades, for a numeric norm; null otherwise. */
    meanGrade: number | null;
    classes: TestStatsClass[];
    skills: TestStatsGroup[];
    sections: TestStatsGroup[];
}

export interface TestStatisticsInput {
    test: Test;
    studentTests: StudentTest[];
    /** Students in scope (already narrowed to a class when one is selected). */
    students: Student[];
    classes: Class[];
    /** The grade scale of a 'scale' norm. */
    scale: GradeScale | null;
    /** Pass mark in percent, used when the test's norm gives no pass/fail verdict. */
    passThreshold: number;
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

function mean(values: number[]): number {
    return values.reduce((a, b) => a + b, 0) / values.length;
}

function passRateOf(rows: TestStatsRow[]): number {
    return round1((rows.filter((r) => r.passed).length / rows.length) * 100);
}

function gradeDistribution(
    test: Test,
    rows: TestStatsRow[],
    scaleDistribution: ClassStats['distribution']
): Pick<TestStatistics, 'distribution' | 'distributionKind'> {
    const numeric = rows.map((r) => r.grade.numeric).filter((g): g is number => g !== null);
    if (numeric.length > 0) {
        const passGrade = test.passGrade ?? DEFAULT_PASS_GRADE;
        return {
            distributionKind: 'grades',
            distribution: Array.from({ length: 10 }, (_, i) => ({
                label: String(i + 1),
                count: numeric.filter((g) => clamp(Math.round(g), 1, 10) === i + 1).length,
                color: i + 1 >= passGrade ? PASS_COLOR : FAIL_COLOR,
            })),
        };
    }
    if (testNorm(test).type === 'table') {
        return {
            distributionKind: 'labels',
            distribution: labelDistribution(
                test,
                rows.map((r) => r.grade)
            ).map((l) => ({
                label: l.label,
                count: l.count,
                color: l.passed === null ? '#6b7280' : l.passed ? PASS_COLOR : FAIL_COLOR,
            })),
        };
    }
    return { distributionKind: 'scale', distribution: scaleDistribution };
}

export function buildTestStatistics({
    test,
    studentTests,
    students,
    classes,
    scale,
    passThreshold,
}: TestStatisticsInput): TestStatistics {
    const studentById = new Map(students.map((s) => [s.id, s]));
    const classById = new Map(classes.map((c) => [c.id, c]));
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
        const student = studentById.get(studentTest.studentId)!;
        const answers = new Map<string, TestAnswer>();
        for (const a of studentTest.answers) answers.set(a.questionId, a);
        const questionScores: Record<string, number> = {};
        const sectionTotals = new Map<string, { earned: number; max: number }>();
        // A total typed in without answers says nothing about the individual questions.
        for (const q of studentTest.answers.length > 0 ? score.pathQuestions : []) {
            if (q.points <= 0) continue;
            const answer = answers.get(q.id);
            const earned = clamp(answer ? scoreTestAnswerInTest(score.scoredTest, q, answer) : 0, 0, q.points);
            questionScores[q.id] = round1((earned / q.points) * 100);
            if (q.sectionId) {
                const totals = sectionTotals.get(q.sectionId) ?? { earned: 0, max: 0 };
                totals.earned += earned;
                totals.max += q.points;
                sectionTotals.set(q.sectionId, totals);
            }
        }
        const grade = resolveTestGrade(test, {
            points: score.totalPoints,
            maxPoints: score.maxPoints,
            percentage: score.percentage,
            scale,
            student,
            cls: classById.get(student.classId),
        });
        rows.push({
            studentTest,
            student,
            percentage: score.percentage,
            totalPoints: score.totalPoints,
            maxPoints: score.maxPoints,
            grade,
            passed: grade.passed ?? score.percentage >= passThreshold,
            date: testResultDate(studentTest),
            questionScores,
            sectionScores: Object.fromEntries(
                [...sectionTotals].map(([id, { earned, max }]) => [id, round1((earned / max) * 100)])
            ),
        });
    }
    rows.sort((a, b) => a.student.name.toLowerCase().localeCompare(b.student.name.toLowerCase()));

    const testQuestions = effectiveTestQuestions(
        null,
        rows.map((r) => r.studentTest),
        test
    );
    const questions: TestStatsQuestion[] = [];
    testQuestions.forEach((q, index) => {
        const samples = rows.flatMap((r) => (q.id in r.questionScores ? [r.questionScores[q.id]] : []));
        if (samples.length === 0) return;
        questions.push({
            id: q.id,
            number: index + 1,
            prompt: q.prompt,
            average: round1(mean(samples)),
            sampleSize: samples.length,
        });
    });

    const skills: TestStatsGroup[] = skillGroupsForTest(testQuestions).flatMap((group) => {
        const samples = rows.flatMap((r) =>
            group.questionIds.flatMap((id) => (id in r.questionScores ? [r.questionScores[id]] : []))
        );
        return samples.length === 0
            ? []
            : [{ id: group.groupId, label: group.label, average: round1(mean(samples)), sampleSize: samples.length }];
    });

    const sections: TestStatsGroup[] = (test.sections ?? []).flatMap((section) => {
        const samples = rows.flatMap((r) => (section.id in r.sectionScores ? [r.sectionScores[section.id]] : []));
        return samples.length === 0
            ? []
            : [{ id: section.id, label: section.title, average: round1(mean(samples)), sampleSize: samples.length }];
    });

    const rowsByClass = new Map<string, TestStatsRow[]>();
    for (const row of rows) {
        const list = rowsByClass.get(row.student.classId) ?? [];
        list.push(row);
        rowsByClass.set(row.student.classId, list);
    }
    const classStats: TestStatsClass[] = [...rowsByClass]
        .map(([classId, classRows]) => ({
            id: classId,
            label: classById.get(classId)?.name ?? '',
            average: round1(mean(classRows.map((r) => r.percentage))),
            sampleSize: classRows.length,
            passRate: passRateOf(classRows),
        }))
        .sort((a, b) => a.label.localeCompare(b.label));

    const { distribution: scaleDistribution, ...stats } = calcScoreStats(
        rows.map((r) => r.percentage),
        scale
    );
    const numericGrades = rows.map((r) => r.grade.numeric).filter((g): g is number => g !== null);

    return {
        rows,
        absentCount,
        questions,
        stats,
        ...gradeDistribution(test, rows, scaleDistribution),
        passRate: rows.length > 0 ? passRateOf(rows) : null,
        meanGrade: numericGrades.length > 0 ? round1(mean(numericGrades)) : null,
        classes: classStats,
        skills,
        sections: sections.length > 1 ? sections : [],
    };
}
