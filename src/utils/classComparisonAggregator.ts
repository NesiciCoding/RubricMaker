import type { StudentRubric, Student, Rubric, RubricCriterion, GradeScale, Class, StudentTest, Test } from '../types';
import { calcGradeSummary, calcClassStats, calcEntryPoints, criterionMaxPointsOrOne } from './gradeCalc';
import { buildAssessmentTrend, type AssessmentKind } from './assessmentTimeline';
import { DEFAULT_PASS_THRESHOLD } from './passThreshold';

export interface ClassComparisonResult {
    classId: string;
    className: string;
    average: number;
    median: number;
    highest: number;
    lowest: number;
    studentCount: number;
    criterionAvgs: Record<string, number>; // criterionId → avg %
}

export interface MultiTrendPoint {
    name: string;
    kind: AssessmentKind;
    date: string;
    [classId: string]: number | string;
}

export interface Insight {
    kind: 'struggling' | 'weak_criterion' | 'divergence';
    messageKey: string;
    messageParams: Record<string, string | number>;
}

export function compareClasses(
    classIds: string[],
    rubricId: string,
    studentRubrics: StudentRubric[],
    students: Student[],
    classes: Class[],
    rubric: Rubric,
    scale: GradeScale | null
): ClassComparisonResult[] {
    const studentClassById = new Map(students.map((s) => [s.id, s.classId]));
    return classIds
        .map((classId) => {
            const cls = classes.find((c) => c.id === classId);
            const srs = studentRubrics.filter(
                (sr) => sr.rubricId === rubricId && studentClassById.get(sr.studentId) === classId
            );
            const summaries = srs.map((sr) => calcGradeSummary(sr, rubric.criteria, scale, rubric));
            const stats = calcClassStats(summaries, scale);

            const criterionAvgs: Record<string, number> = {};
            for (const c of rubric.criteria) {
                const scores = srs.map((sr) => {
                    const entry = sr.entries.find((e) => e.criterionId === c.id);
                    return entry ? calcEntryPoints(entry, c) : 0;
                });
                const maxPts = criterionMaxPointsOrOne(c);
                const avg = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
                criterionAvgs[c.id] = parseFloat(((avg / maxPts) * 100).toFixed(1));
            }

            return {
                classId,
                className: cls?.name ?? classId,
                average: summaries.length > 0 ? parseFloat(stats.average.toFixed(1)) : 0,
                median: summaries.length > 0 ? parseFloat(stats.median.toFixed(1)) : 0,
                highest: summaries.length > 0 ? parseFloat(stats.highest.toFixed(1)) : 0,
                lowest: summaries.length > 0 ? parseFloat(stats.lowest.toFixed(1)) : 0,
                studentCount: summaries.length,
                criterionAvgs,
            };
        })
        .filter((r) => r.studentCount > 0);
}

export function buildMultiClassTrend(
    classIds: string[],
    classes: Class[],
    studentRubrics: StudentRubric[],
    students: Student[],
    rubrics: Rubric[],
    gradeScales: GradeScale[],
    tests: Test[] = [],
    studentTests: StudentTest[] = []
): MultiTrendPoint[] {
    const studentClassById = new Map(students.map((s) => [s.id, s.classId]));
    const pointsByKey = new Map<string, MultiTrendPoint>();
    for (const classId of classIds) {
        const trend = buildAssessmentTrend((studentId) => studentClassById.get(studentId) === classId, {
            studentRubrics,
            rubrics,
            gradeScales,
            studentTests,
            tests,
        });
        for (const p of trend) {
            const key = `${p.kind}:${p.id}`;
            const point = pointsByKey.get(key) ?? { name: p.name, kind: p.kind, date: p.date };
            point[classId] = p.avg;
            pointsByKey.set(key, point);
        }
    }

    const points = [...pointsByKey.values()].sort((a, b) => a.date.localeCompare(b.date));
    // Also carry class names as metadata for the legend (not rendered as a Line)
    for (const point of points) {
        for (const classId of classIds) {
            const cls = classes.find((c) => c.id === classId);
            point[`__name_${classId}`] = cls?.name ?? classId;
        }
    }
    return points;
}

/** A class average over fewer students is one or two people, not a class, so it raises no insight. */
export const MIN_INSIGHT_STUDENTS = 5;

export function getInsights(
    results: ClassComparisonResult[],
    criteria: RubricCriterion[],
    passThreshold: number = DEFAULT_PASS_THRESHOLD
): Insight[] {
    const insights: Insight[] = [];

    for (const r of results) {
        if (r.studentCount < MIN_INSIGHT_STUDENTS) continue;
        if (r.average < passThreshold) {
            insights.push({
                kind: 'struggling',
                messageKey: 'statistics.insights.struggling',
                messageParams: { className: r.className, average: r.average.toFixed(1) },
            });
        }
        for (const c of criteria) {
            const cAvg = r.criterionAvgs[c.id] ?? 0;
            if (r.average - cAvg >= 15) {
                insights.push({
                    kind: 'weak_criterion',
                    messageKey: 'statistics.insights.weak_criterion',
                    messageParams: {
                        criterion: c.title,
                        className: r.className,
                        criterionAvg: cAvg.toFixed(1),
                        classAvg: r.average.toFixed(1),
                    },
                });
            }
        }
    }

    const nonEmptyResults = results.filter((r) => r.studentCount >= MIN_INSIGHT_STUDENTS);
    if (nonEmptyResults.length >= 2) {
        let maxGap = 0;
        let maxGapCritTitle = '';
        let maxGapHigh = '';
        let maxGapLow = '';
        for (const c of criteria) {
            const avgs = nonEmptyResults.map((r) => ({ name: r.className, avg: r.criterionAvgs[c.id] ?? 0 }));
            const sorted = [...avgs].sort((a, b) => a.avg - b.avg);
            const gap = sorted[sorted.length - 1].avg - sorted[0].avg;
            if (gap > maxGap) {
                maxGap = gap;
                maxGapCritTitle = c.title;
                maxGapHigh = sorted[sorted.length - 1].name;
                maxGapLow = sorted[0].name;
            }
        }
        if (maxGap >= 20) {
            insights.push({
                kind: 'divergence',
                messageKey: 'statistics.insights.divergence',
                messageParams: {
                    criterion: maxGapCritTitle,
                    highClass: maxGapHigh,
                    gap: maxGap.toFixed(0),
                    lowClass: maxGapLow,
                },
            });
        }
    }

    return insights;
}
