import { calcEntryPoints, calcGradeColor, calcGradeSummary, calcLetterGrade, criterionMaxPoints } from './gradeCalc';
import { getCefrStudentOverview, skillLevelStatus, type CefrLevelStatus } from './cefrStudentAggregator';
import { stripCommentHtml } from './exportDataPrep';
import { getEffectiveSchoolYear } from '../data/schoolYears';
import { getEffectiveVoTrack } from '../data/voTracks';
import type {
    Class,
    DocumentAnalysisResult,
    GradeScale,
    Rubric,
    SelfAssessment,
    Student,
    StudentRubric,
    StudentTest,
    Test,
} from '../types';

/** Build a plain-text rubric summary for one student, suitable for pasting into a tracking system. */
export function buildStudentSummary(
    studentName: string,
    srs: StudentRubric[],
    rubrics: Rubric[],
    gradeScales: GradeScale[],
    defaultGradeScaleId: string
): string {
    const blocks = srs
        .map((sr) => {
            const liveR = rubrics.find((r) => r.id === sr.rubricId);
            const r = sr.rubricSnapshot || liveR;
            if (!r) return null;
            const scaleId = r.gradeScaleId ?? defaultGradeScaleId;
            const scale = scaleId === 'none' ? null : (gradeScales.find((g) => g.id === scaleId) ?? gradeScales[0]);
            const summary = calcGradeSummary(sr, r.criteria, scale, r);

            const lines: string[] = [];
            lines.push(`Rubric: ${r.name}`);
            if (scale) {
                lines.push(
                    `Score: ${summary.modifiedPercentage.toFixed(1)}% (${summary.letterGrade}) — ${summary.rawScore}/${summary.configuredMaxPoints} pts`
                );
            } else {
                lines.push(`Score: ${summary.rawScore}/${summary.configuredMaxPoints} pts`);
            }
            lines.push('');

            r.criteria.forEach((c) => {
                const entry = sr.entries.find((e) => e.criterionId === c.id);
                if (!entry) {
                    lines.push(`  ${c.title}: —`);
                    return;
                }
                const level = entry.levelId ? c.levels.find((l) => l.id === entry.levelId) : null;
                const pts = calcEntryPoints(entry, c);
                const max = criterionMaxPoints(c);
                const levelLabel = level ? `${level.label} (${pts}/${max} pts)` : `${pts}/${max} pts`;
                lines.push(`  ${c.title}: ${levelLabel}`);
                if (entry.comment) {
                    const plain = stripCommentHtml(entry.comment);
                    if (plain) lines.push(`    → ${plain}`);
                }
            });

            if (sr.overallComment) {
                const plain = stripCommentHtml(sr.overallComment);
                if (plain) {
                    lines.push('');
                    lines.push(`Feedback: ${plain}`);
                }
            }

            return lines.join('\n');
        })
        .filter((b): b is string => b !== null);

    if (blocks.length === 0) return `${studentName}\n\n(No graded rubrics yet)`;
    return `${studentName}\n${'─'.repeat(studentName.length)}\n\n${blocks.join('\n\n---\n\n')}`;
}

function calcGradedPercentages(
    srs: StudentRubric[],
    rubrics: Rubric[],
    gradeScales: GradeScale[],
    defaultGradeScaleId: string
): number[] {
    return srs
        .map((sr) => {
            const liveR = rubrics.find((r) => r.id === sr.rubricId);
            const r = sr.rubricSnapshot || liveR;
            if (!r) return null;
            const scaleId = r.gradeScaleId ?? defaultGradeScaleId;
            const scale = scaleId === 'none' ? null : (gradeScales.find((g) => g.id === scaleId) ?? gradeScales[0]);
            const summary = calcGradeSummary(sr, r.criteria, scale, r);
            return summary.gradedCount > 0 ? summary.modifiedPercentage : null;
        })
        .filter((p): p is number => p !== null);
}

export function calcStudentOverall(
    pcts: number[],
    gradeScales: GradeScale[],
    defaultGradeScaleId: string
): { pct: number; letter: string; color: string } | null {
    if (pcts.length === 0) return null;
    const avg = pcts.reduce((sum, p) => sum + p, 0) / pcts.length;
    const scale = gradeScales.find((g) => g.id === defaultGradeScaleId) ?? gradeScales[0] ?? null;
    return {
        pct: avg,
        letter: scale ? calcLetterGrade(avg, scale) : `${Math.round(avg)}%`,
        color: scale ? calcGradeColor(avg, scale) : 'var(--text)',
    };
}

/** Per-student roster extras (CEFR writing level, score trend, last-active date, graded percentages). */
export interface StudentDerivedValue {
    writing: CefrLevelStatus | null;
    trend: 'up' | 'down' | 'flat' | null;
    lastActive: string | null;
    pcts: number[];
}

/**
 * Identity-keyed fingerprint of everything one student's derived row depends on. When the fingerprint
 * is unchanged, the expensive per-student aggregation is skipped entirely — so e.g. grading one student
 * only recomputes that student instead of the whole roster. All per-student arrays arrive pre-sliced;
 * rubrics/tests stay whole because the aggregator indexes them by id (only the ones this student
 * references are fingerprinted, so edits to unrelated records don't invalidate this entry).
 */
export type StudentDerivedKey = (object | string | null)[];

export function studentDerivedKey(
    s: Student,
    cls: Class | null,
    srs: StudentRubric[],
    sas: SelfAssessment[],
    ars: DocumentAnalysisResult[],
    sts: StudentTest[],
    rubricsById: Map<string, Rubric>,
    testsById: Map<string, Test>,
    gradeScales: GradeScale[],
    defaultGradeScaleId: string,
    cefrAchieveThreshold: number | undefined
): StudentDerivedKey {
    const key: StudentDerivedKey = [s, cls];
    for (const sr of srs) key.push(sr);
    for (const sa of sas) key.push(sa);
    for (const ar of ars) key.push(ar);
    for (const st of sts) key.push(st);
    for (const id of [...new Set(srs.map((sr) => sr.rubricId))].sort()) key.push(rubricsById.get(id) ?? null);
    for (const id of [...new Set(sts.map((st) => st.testId))].sort()) key.push(testsById.get(id) ?? null);
    key.push(gradeScales, defaultGradeScaleId, String(cefrAchieveThreshold));
    return key;
}

export function sameStudentDerivedKey(a: StudentDerivedKey, b: StudentDerivedKey): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

/** Compute the derived row for ONE student. The aggregator re-filters by studentId internally, so passing
 *  the pre-sliced arrays is behavior-identical to passing the full collections. */
export function computeStudentDerived(
    s: Student,
    cls: Class | null,
    srs: StudentRubric[],
    sas: SelfAssessment[],
    ars: DocumentAnalysisResult[],
    sts: StudentTest[],
    rubrics: Rubric[],
    gradeScales: GradeScale[],
    defaultGradeScaleId: string,
    tests: Test[],
    cefrAchieveThreshold: number | undefined
): StudentDerivedValue {
    const gradedTimed = srs.filter((sr) => sr.gradedAt).sort((a, b) => a.gradedAt!.localeCompare(b.gradedAt!));
    const lastActive = gradedTimed.length ? gradedTimed[gradedTimed.length - 1].gradedAt! : null;

    const pcts = calcGradedPercentages(gradedTimed, rubrics, gradeScales, defaultGradeScaleId);
    let trend: 'up' | 'down' | 'flat' | null = null;
    if (pcts.length >= 2) {
        const recent = pcts[pcts.length - 1];
        const baseline = pcts.slice(0, -1).reduce((a, b) => a + b, 0) / (pcts.length - 1);
        const delta = recent - baseline;
        trend = delta > 3 ? 'up' : delta < -3 ? 'down' : 'flat';
    }

    const ov = getCefrStudentOverview(
        s.id,
        srs,
        rubrics,
        sas,
        ars,
        getEffectiveSchoolYear(s, cls ?? undefined),
        getEffectiveVoTrack(s, cls ?? undefined),
        tests,
        sts,
        cefrAchieveThreshold
    );
    return { writing: skillLevelStatus(ov.cells, 'writing'), trend, lastActive, pcts };
}
