import type {
    RubricCriterion,
    RubricLevel,
    RubricFormat,
    ScoreEntry,
    GradeScale,
    GradeRange,
    StudentRubric,
    Modifier,
    Rubric,
    SubItemMode,
} from '../types';
import { scoresSubItems, subItemEarned } from './subItems';
import { DEFAULT_BAND_COLOR, tieredVerdict, type TieredVerdict } from './tieredRubric';

// ─── Score Calculation ─────────────────────────────────────────────────────────

/** A criterion's levels in display order — reversed when the rubric format is 'worst-first'. */
export function orderedLevels(criterion: RubricCriterion, format: Pick<RubricFormat, 'levelOrder'>): RubricLevel[] {
    return format.levelOrder === 'worst-first' ? [...criterion.levels].reverse() : criterion.levels;
}

function clamp(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
}

/** A criterion's weight, treating NaN, infinite and negative weights as 0. */
export function effectiveWeight(criterion: RubricCriterion): number {
    return Number.isFinite(criterion.weight) && criterion.weight > 0 ? criterion.weight : 0;
}

/**
 * Points earned for a single criterion entry.
 * Priority: overridePoints > sub-items sum + selected range points > level minimum
 */
export function calcEntryPoints(entry: ScoreEntry, criterion: RubricCriterion): number {
    // Overrides arrive unclamped from imports and co-grade reconciliation, not just the UI.
    if (entry.overridePoints !== undefined) {
        // Criteria without point levels take free-form points (total-points rubrics), so only a real maximum caps them.
        const max = criterionMaxPoints(criterion);
        return clamp(entry.overridePoints, 0, max > 0 ? max : Infinity);
    }
    // Single-point rubric outcome: meets/exceeds = full points, not-yet = 0
    if (entry.singlePointOutcome !== undefined) {
        if (entry.singlePointOutcome === 'not-yet') return 0;
        const maxPts = Math.max(...criterion.levels.map((l) => l.maxPoints), 0);
        return maxPts;
    }
    if (!entry.levelId) return 0;

    const level = criterion.levels.find((l) => l.id === entry.levelId);
    if (!level) return 0;

    // Sub-items: only count scores for the SELECTED level's sub-items.
    // Iterating all levels would inflate the score with stale subItemScores
    // left over from previously selected levels (e.g. after comparative grading
    // changes a student's level, old scores must not carry over).
    const subItemTotal = level.subItems.reduce((sum, si) => sum + subItemEarned(entry, si), 0);

    // selectedPoints: teacher chosen value within [min, max] range
    const rangePoints = entry.selectedPoints ?? level.minPoints;

    // Both branches stay inside the selected level's range: a selectedPoints left over from a
    // previously selected level must not score below the new level's minimum.
    if (scoresSubItems(criterion)) {
        return Math.max(level.minPoints, Math.min(subItemTotal + rangePoints, level.maxPoints));
    }
    return Math.max(level.minPoints, Math.min(level.maxPoints, rangePoints));
}

/**
 * Merge a patch into a score entry. Choosing a different level drops the points picked
 * within the old level's range, so the card and the total never disagree. Checklist ticks
 * are evidence across all levels and survive the change.
 */
export function patchScoreEntry(
    entry: ScoreEntry,
    patch: Partial<ScoreEntry>,
    mode: SubItemMode = 'points'
): ScoreEntry {
    const next = { ...entry, ...patch };
    if ('levelId' in patch && patch.levelId !== entry.levelId) {
        if (!('selectedPoints' in patch)) next.selectedPoints = undefined;
        if (!('subItemScores' in patch)) next.subItemScores = undefined;
        if (!('checkedSubItems' in patch) && mode === 'points') next.checkedSubItems = [];
    }
    return next;
}

/** Raw sum of selected level points (honouring sub-items and ranges) */
export function calcRawScore(entries: ScoreEntry[], criteria: RubricCriterion[]): number {
    let total = 0;
    for (const entry of entries) {
        const criterion = criteria.find((c) => c.id === entry.criterionId);
        if (!criterion) continue;
        total += calcEntryPoints(entry, criterion);
    }
    return total;
}

/** Maximum possible raw score (uses maxPoints per level) */
export function calcMaxRawScore(criteria: RubricCriterion[]): number {
    return criteria.reduce((sum, c) => sum + criterionMaxPoints(c), 0);
}

/** Maximum points for a single criterion (uses maxPoints per level) */
export function criterionMaxPoints(criterion: RubricCriterion): number {
    return Math.max(...criterion.levels.map((l) => l.maxPoints), 0);
}

/** Same as criterionMaxPoints, but floors at 1 to safely divide averaged (multi-student) scores. */
export function criterionMaxPointsOrOne(criterion: RubricCriterion): number {
    return criterionMaxPoints(criterion) || 1;
}

/** Percentage 0–100 a single scored entry earned against its criterion's max points */
export function criterionPercentage(entry: ScoreEntry | undefined, criterion: RubricCriterion): number {
    const max = criterionMaxPoints(criterion);
    if (max === 0) return 0;
    if (!entry) return 0;
    return (calcEntryPoints(entry, criterion) / max) * 100;
}

/** Weighted score as percentage 0–100 */
export function calcWeightedScore(entries: ScoreEntry[], criteria: RubricCriterion[]): number {
    // A criterion nobody can score on (max 0) must not dilute the others through its weight.
    const scorable = criteria.filter((c) => criterionMaxPoints(c) > 0);
    const totalWeight = scorable.reduce((s, c) => s + effectiveWeight(c), 0);
    if (totalWeight === 0) return calcPercentage(entries, criteria);

    let weightedSum = 0;
    for (const criterion of scorable) {
        const entry = entries.find((e) => e.criterionId === criterion.id);
        const maxPoints = criterionMaxPoints(criterion);

        const pts = entry ? calcEntryPoints(entry, criterion) : 0;
        weightedSum += (pts / maxPoints) * effectiveWeight(criterion);
    }
    return (weightedSum / totalWeight) * 100;
}

/** Percentage of raw score over maximum */
export function calcPercentage(entries: ScoreEntry[], criteria: RubricCriterion[]): number {
    const max = calcMaxRawScore(criteria);
    if (max === 0) return 0;
    return (calcRawScore(entries, criteria) / max) * 100;
}

// ─── Modifier ─────────────────────────────────────────────────────────────────

/**
 * Applies the global modifier to a 0–100 score. A 'points' offset is converted through the rubric's
 * max points (10 points on a 200-point rubric = +5%); without a positive max it has no effect.
 */
export function applyModifier(score: number, modifier?: Modifier, maxPoints?: number): number {
    if (!modifier) return score;
    switch (modifier.type) {
        case 'percentage':
            return Math.min(100, Math.max(0, score + modifier.value));
        case 'points':
            if (!maxPoints || maxPoints <= 0) return Math.min(100, Math.max(0, score));
            return Math.min(100, Math.max(0, score + (modifier.value / maxPoints) * 100));
        case 'level':
            return Math.min(100, Math.max(0, score + modifier.value * 10));
        default:
            return score;
    }
}

// ─── Letter Grade ─────────────────────────────────────────────────────────────

// Sorted descending by min, first range where score >= range.min wins.
// Using >= min only (no upper bound) prevents float scores like 89.7% from
// falling in the gap between integer-bounded ranges (e.g. B: 80–89, A: 90–100).
// Cache the descending-sorted ranges per ranges array (identity-stable while unedited), so
// class-level grading — which calls matchRange 2–3× per student — doesn't re-sort the same
// small array every time. A new ranges array (edit) gets a fresh entry automatically.
const sortedRangesCache = new WeakMap<GradeRange[], GradeRange[]>();
function sortedRangesDesc(scale: GradeScale): GradeRange[] {
    let sorted = sortedRangesCache.get(scale.ranges);
    if (!sorted) {
        sorted = [...scale.ranges].sort((a, b) => b.min - a.min);
        sortedRangesCache.set(scale.ranges, sorted);
    }
    return sorted;
}

function matchRange(percentage: number, scale: GradeScale): GradeRange | undefined {
    return sortedRangesDesc(scale).find((r) => percentage >= r.min);
}

/** Whether some range starts at 0%, so every score maps to a grade. */
export function hasFloorRange(ranges: GradeRange[]): boolean {
    return ranges.some((r) => r.min <= 0);
}

/**
 * The percentages a range's label actually covers. Grades are assigned by lower bound only, so a
 * range ends just below the next higher `min` (a 89.7% B on an 80–89 band), not at its own `max`.
 */
export function effectiveRangeBounds(
    range: GradeRange,
    scale: GradeScale
): { min: number; max: number; maxExclusive: boolean } {
    const nextMin = scale.ranges.reduce<number | undefined>(
        (best, r) => (r.min > range.min && (best === undefined || r.min < best) ? r.min : best),
        undefined
    );
    return nextMin === undefined
        ? { min: range.min, max: range.max, maxExclusive: false }
        : { min: range.min, max: nextMin, maxExclusive: true };
}

export function calcLetterGrade(percentage: number, scale: GradeScale): string {
    return matchRange(percentage, scale)?.label ?? '—';
}

export function calcGradeColor(percentage: number, scale: GradeScale): string {
    return matchRange(percentage, scale)?.color ?? '#6b7280';
}

// ─── Student Rubric Summary ───────────────────────────────────────────────────

export interface GradeSummary {
    rawScore: number;
    maxRawScore: number;
    configuredMaxPoints: number; // rubric.totalMaxPoints or calcMaxRawScore
    percentage: number;
    modifiedPercentage: number;
    /** rawScore after a 'points' modifier (clamped to 0…configuredMaxPoints); equals rawScore otherwise. */
    modifiedPoints: number;
    letterGrade: string;
    gradeColor: string;
    gradedCount: number;
    totalCriteria: number;
    /** Tiered rubrics: the band given as the final verdict and why; letterGrade is its code. */
    verdict?: TieredVerdict;
}

/** Legacy entries can lack levelId entirely; undefined is as ungraded as null. */
export function countScoredEntries(sr: Pick<StudentRubric, 'entries'>): number {
    return sr.entries.filter((e) => !!e.levelId || e.overridePoints !== undefined || e.singlePointOutcome !== undefined)
        .length;
}

export function calcGradeSummary(
    sr: StudentRubric,
    criteria: RubricCriterion[],
    scale: GradeScale | null,
    rubric?: Partial<Pick<Rubric, 'scoringMode' | 'totalMaxPoints' | 'tiered'>>
): GradeSummary {
    // A grade keeps the scale it was given with; only records saved before snapshots existed fall
    // back to the caller's (live) scale.
    const gradeScale = sr.gradeScaleSnapshot ?? scale;
    const raw = calcRawScore(sr.entries, criteria);
    const calculatedMax = calcMaxRawScore(criteria);

    // In 'total-points' mode use the teacher-configured max; otherwise use calc max
    const configuredMax =
        rubric?.scoringMode === 'total-points' && rubric.totalMaxPoints && rubric.totalMaxPoints > 0
            ? rubric.totalMaxPoints
            : calculatedMax;

    // totalMaxPoints can be configured below the raw maximum, which would push past 100%.
    const pct = clamp(
        rubric?.scoringMode === 'total-points'
            ? configuredMax > 0
                ? (raw / configuredMax) * 100
                : 0
            : calcWeightedScore(sr.entries, criteria),
        0,
        100
    );

    const modified = applyModifier(pct, sr.globalModifier, configuredMax);
    const modifiedPoints =
        sr.globalModifier?.type === 'points' && configuredMax > 0
            ? Math.min(configuredMax, Math.max(0, raw + sr.globalModifier.value))
            : raw;
    const gradedCount = countScoredEntries(sr);

    // A tiered rubric's verdict is one of its bands, not a grade-scale letter. A caller's rubric is
    // authoritative (a grade moved onto a standard rubric has no verdict); only callers that pass
    // none fall back to the snapshot saved with the grade.
    const tiered = rubric ? rubric.tiered : sr.rubricSnapshot?.tiered;
    const verdict = tiered ? (tieredVerdict(sr, tiered, modified) ?? undefined) : undefined;

    return {
        rawScore: raw,
        maxRawScore: calculatedMax,
        configuredMaxPoints: configuredMax,
        percentage: pct,
        modifiedPercentage: modified,
        modifiedPoints,
        letterGrade: verdict ? verdict.band.code : gradeScale ? calcLetterGrade(modified, gradeScale) : '—',
        gradeColor: verdict
            ? (verdict.band.color ?? DEFAULT_BAND_COLOR)
            : gradeScale
              ? calcGradeColor(modified, gradeScale)
              : '#6b7280',
        gradedCount,
        totalCriteria: criteria.length,
        ...(verdict && { verdict }),
    };
}

// ─── Class Statistics ─────────────────────────────────────────────────────────

export interface ClassStats {
    average: number;
    median: number;
    highest: number;
    lowest: number;
    distribution: { label: string; count: number; color: string }[];
}

export function calcClassStats(summaries: GradeSummary[], scale: GradeScale | null): ClassStats {
    return calcScoreStats(
        summaries.map((s) => s.modifiedPercentage),
        scale
    );
}

/** Class statistics over plain percentages, for results that have no rubric GradeSummary (test scores). */
export function calcScoreStats(percentages: number[], scale: GradeScale | null): ClassStats {
    if (percentages.length === 0) {
        return { average: 0, median: 0, highest: 0, lowest: 0, distribution: [] };
    }
    const scores = [...percentages].sort((a, b) => a - b);
    const average = scores.reduce((s, v) => s + v, 0) / scores.length;
    const mid = Math.floor(scores.length / 2);
    const median = scores.length % 2 === 0 ? (scores[mid - 1] + scores[mid]) / 2 : scores[mid];

    const distribution = scale
        ? (() => {
              // Count each summary into exactly one bucket using the same boundary logic
              // as calcLetterGrade (sorted descending, first >= min wins).
              const counts = new Map<string, number>(scale.ranges.map((r) => [r.label, 0]));
              for (const pct of percentages) {
                  const match = matchRange(pct, scale);
                  /* v8 ignore start -- counts is pre-seeded with every range label, so get() can never be undefined */
                  if (match) counts.set(match.label, (counts.get(match.label) ?? 0) + 1);
                  /* v8 ignore stop */
              }
              return sortedRangesDesc(scale).map((r) => ({
                  label: r.label,
                  color: r.color,
                  /* v8 ignore next -- r.label is a range label, always pre-seeded in counts */
                  count: counts.get(r.label) ?? 0,
              }));
          })()
        : [];

    return { average, median, highest: scores[scores.length - 1], lowest: scores[0], distribution };
}
