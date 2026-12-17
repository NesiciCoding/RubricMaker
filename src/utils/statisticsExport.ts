import Papa from 'papaparse';
import { CSV_UNPARSE_OPTIONS } from './csvOptions';
import { uniqueColumnLabels } from './csvDownload';
import { calcEntryPoints, type GradeSummary } from './gradeCalc';
import type { TestStatistics, TestStatsQuestion } from './testStatistics';
import type { Rubric, Student, StudentRubric } from '../types';

interface RubricStatisticsCsvRow {
    sr: StudentRubric;
    student: Student;
    summary: GradeSummary;
}

/** CSV rows for the By Rubric view: student totals plus per-criterion score and comment columns. */
export function buildRubricStatisticsCsv(rubric: Rubric, tableData: RubricStatisticsCsvRow[]): string {
    const rows = tableData.map(({ student, summary, sr }) => {
        const base: Record<string, string | number> = {
            Name: student.name,
            'Score (%)': Math.round(summary.modifiedPercentage),
            Grade: summary.letterGrade,
            'Raw Points': summary.rawScore,
            'Max Points': summary.maxRawScore,
        };
        const snap = sr.rubricSnapshot || rubric;
        const criterionLabels = uniqueColumnLabels(
            snap.criteria.map((c) => c.title),
            (position) => `#${position}`
        );
        snap.criteria.forEach((c, ci) => {
            const entry = sr.entries.find((e) => e.criterionId === c.id);
            const pts = entry ? calcEntryPoints(entry, c) : 0;
            base[`Criterion: ${criterionLabels[ci]} (Score)`] = pts;
            base[`Criterion: ${criterionLabels[ci]} (Comment)`] = entry?.comment ?? '';
        });
        return base;
    });
    return Papa.unparse(rows, CSV_UNPARSE_OPTIONS);
}

/** CSV rows for the By Test view: totals, sections and per-question percentages. */
export function buildTestStatisticsCsv(
    testStatistics: TestStatistics,
    classNamesMap: Record<string, string>,
    questionLabel: (question: TestStatsQuestion) => string
): string {
    const questionLabels = uniqueColumnLabels(
        testStatistics.questions.map((q) => questionLabel(q)),
        (position) => `#${position}`
    );
    const rows = testStatistics.rows.map((row) => {
        const base: Record<string, string | number> = {
            Name: row.student.name,
            Class: classNamesMap[row.student.classId] ?? '',
            'Score (%)': Math.round(row.percentage),
            Grade: row.grade.label,
            Passed: row.passed ? 'yes' : 'no',
            Points: row.totalPoints,
            'Max Points': row.maxPoints,
            Date: row.date.slice(0, 10),
        };
        testStatistics.sections.forEach((section) => {
            base[`Section: ${section.label} (%)`] = row.sectionScores[section.id] ?? '';
        });
        testStatistics.questions.forEach((q, qi) => {
            base[`Question: ${questionLabels[qi]} (%)`] = row.questionScores[q.id] ?? '';
        });
        return base;
    });
    return Papa.unparse(rows, CSV_UNPARSE_OPTIONS);
}
