import { ModerationResolution, Rubric, ScoreEntry, Student, StudentRubric } from '../types';
import { calcEntryPoints, calcMaxRawScore } from './gradeCalc';

// Shared with StudentPortalPage.tsx so the student-facing "under review" notice and the
// teacher-facing moderation queue agree on what counts as a dispute by default. The teacher can
// still raise/lower this per-session via the number input on /second-marking (local UI state, not
// persisted), so full agreement isn't guaranteed once they do — only the shared starting point is.
// A percentage of the rubric's maximum rather than raw points, so a rounding difference on a
// 100-point rubric isn't a dispute while a 2-point gap on a 10-point rubric still is.
export const DEFAULT_MODERATION_THRESHOLD_PERCENT = 10;

interface ModerationCriterionDelta {
    criterionId: string;
    title: string;
    baselinePoints: number;
    secondMarkerPoints: number;
    delta: number;
}

export interface ModerationQueueItem {
    rubricId: string;
    studentId: string;
    secondMarkerId: string;
    round: number;
    baseline: StudentRubric;
    secondMarkerEntry: StudentRubric;
    criteria: ModerationCriterionDelta[];
    totalAbsDelta: number;
    /** totalAbsDelta as a percentage of the rubric's maximum raw score */
    deltaPercent: number;
}

/** A colleague's second marking of a teacher's grade, as opposed to a student's peer review. */
export function isSecondMarkerEntry(entry: StudentRubric): boolean {
    return entry.isPeerReview && entry.markerRole === 'second';
}

/** A review a student wrote of a classmate's work (or, in older data, of their own). */
export function isStudentPeerReview(entry: StudentRubric): boolean {
    return entry.isPeerReview && entry.markerRole !== 'second';
}

/**
 * Second marks saved before `markerRole` existed carried no marker: they were told apart from
 * student reviews only by `gradedBy` not naming a known student. Migration 125 marks the cloud
 * copies; this does the same once for data kept on this device. A portal review always answers
 * a peer review assignment, so it is never a second mark.
 */
export function markLegacySecondMarks(peerReviews: StudentRubric[], students: Pick<Student, 'id'>[]): StudentRubric[] {
    const studentIds = new Set(students.map((s) => s.id));
    let changed = false;
    const next = peerReviews.map((entry) => {
        if (entry.markerRole || !entry.isPeerReview || !entry.gradedBy || entry.peerAssignmentId) return entry;
        if (studentIds.has(entry.gradedBy)) return entry;
        changed = true;
        return { ...entry, markerRole: 'second' as const };
    });
    return changed ? next : peerReviews;
}

export function getModerationQueue(
    rubrics: Rubric[],
    studentRubrics: StudentRubric[],
    peerReviews: StudentRubric[],
    thresholdPercent: number
): ModerationQueueItem[] {
    const queue: ModerationQueueItem[] = [];

    for (const secondMarkerEntry of peerReviews) {
        if (!isSecondMarkerEntry(secondMarkerEntry) || !secondMarkerEntry.gradedBy) continue;
        if (secondMarkerEntry.moderationResolvedAt) continue;
        const rubric = rubrics.find((r) => r.id === secondMarkerEntry.rubricId);
        if (!rubric) continue;
        const baseline = studentRubrics.find(
            (sr) =>
                !sr.isPeerReview &&
                sr.rubricId === secondMarkerEntry.rubricId &&
                sr.studentId === secondMarkerEntry.studentId
        );
        if (!baseline) continue;

        const criteria: ModerationCriterionDelta[] = [];
        let totalAbsDelta = 0;
        for (const criterion of rubric.criteria) {
            const baselineEntry = baseline.entries.find((e) => e.criterionId === criterion.id);
            const secondEntry = secondMarkerEntry.entries.find((e) => e.criterionId === criterion.id);
            if (!baselineEntry || !secondEntry) continue;
            const baselinePoints = calcEntryPoints(baselineEntry, criterion);
            const secondMarkerPoints = calcEntryPoints(secondEntry, criterion);
            const delta = secondMarkerPoints - baselinePoints;
            totalAbsDelta += Math.abs(delta);
            criteria.push({
                criterionId: criterion.id,
                title: criterion.title,
                baselinePoints,
                secondMarkerPoints,
                delta,
            });
        }

        const maxPoints =
            rubric.scoringMode === 'total-points' && rubric.totalMaxPoints > 0
                ? rubric.totalMaxPoints
                : calcMaxRawScore(rubric.criteria);
        const deltaPercent = maxPoints > 0 ? (totalAbsDelta / maxPoints) * 100 : 0;
        if (deltaPercent >= thresholdPercent) {
            queue.push({
                rubricId: secondMarkerEntry.rubricId,
                studentId: secondMarkerEntry.studentId,
                secondMarkerId: secondMarkerEntry.gradedBy!,
                round: secondMarkerEntry.round ?? 1,
                baseline,
                secondMarkerEntry,
                criteria,
                totalAbsDelta,
                deltaPercent,
            });
        }
    }

    return queue.sort((a, b) => b.deltaPercent - a.deltaPercent);
}

/** The second marker's review, kept for the record and taken out of the moderation queue. */
export function markModerationResolved(entry: StudentRubric, resolution: ModerationResolution): StudentRubric {
    return { ...entry, moderationResolution: resolution, moderationResolvedAt: new Date().toISOString() };
}

/**
 * Merges a baseline grade and a second-marker grade into a single agreed score —
 * for each criterion, averages the two markers' points and sets it as an override,
 * keeping the rest of the baseline entry (comment, attachment, etc.) untouched.
 */
export function buildReconciledEntries(item: ModerationQueueItem): ScoreEntry[] {
    const deltaByCriterion = new Map(item.criteria.map((c) => [c.criterionId, c]));
    return item.baseline.entries.map((entry) => {
        const delta = deltaByCriterion.get(entry.criterionId);
        if (!delta) return entry;
        return {
            ...entry,
            overridePoints: (delta.baselinePoints + delta.secondMarkerPoints) / 2,
        };
    });
}
