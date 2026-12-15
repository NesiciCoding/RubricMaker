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

/**
 * A second-marker grade is stored as a StudentRubric with isPeerReview=true (reusing the
 * peer-review model end to end), distinguished from a real student peer review only by
 * `gradedBy` — there is no dedicated field for this.
 *
 * `gradedBy` is a colleague profile id (UUID, picked from the school directory) when one is
 * available, or free text (legacy entries / offline mode without a Supabase school) otherwise.
 * `colleagueIds`, when provided, lets callers do exact matching against the known directory
 * instead of the student-id heuristic. Without it (e.g. no Supabase session) this falls back
 * to "not a known student id", same as before. A review written in the student portal answers a
 * peer review assignment and is never a second marker's, even when the reviewer is a student the
 * caller can't see.
 */
export function isSecondMarkerEntry(entry: StudentRubric, students: Student[], colleagueIds?: string[]): boolean {
    if (!entry.isPeerReview || !entry.gradedBy || entry.peerAssignmentId) return false;
    if (colleagueIds) return colleagueIds.includes(entry.gradedBy);
    return !students.some((s) => s.id === entry.gradedBy);
}

export function getModerationQueue(
    rubrics: Rubric[],
    studentRubrics: StudentRubric[],
    peerReviews: StudentRubric[],
    students: Student[],
    thresholdPercent: number,
    colleagueIds?: string[]
): ModerationQueueItem[] {
    const queue: ModerationQueueItem[] = [];

    for (const secondMarkerEntry of peerReviews) {
        if (!isSecondMarkerEntry(secondMarkerEntry, students, colleagueIds)) continue;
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
