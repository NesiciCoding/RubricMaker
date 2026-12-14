import type { GradeRange } from '../types';

export type GradeRangeWarningKey =
    | 'settings.range_warning_min_above_max'
    | 'settings.range_warning_overlap'
    | 'settings.range_warning_gap'
    | 'settings.range_warning_coverage';

/**
 * Problems in one grade scale's ranges, as translation keys.
 *
 * Ranges are matched by percentage ('highest min wins', see gradeCalc), so an overlap or a gap
 * quietly changes which label a score gets. Warn instead of rejecting the edit: the teacher is
 * usually mid-way through retyping the table when a gap is temporarily present. Ranges that are
 * still the untouched `add range` placeholder (0–0) are ignored so adding a row doesn't shout.
 */
export function gradeRangeWarnings(ranges: GradeRange[]): GradeRangeWarningKey[] {
    const filled = ranges.filter((r) => !(r.min === 0 && r.max === 0));
    // Untouched placeholder rows stay ignored — but only while a real range is still present. A
    // scale whose *only* row is the 0–0 placeholder claims every score ('highest min wins'), so it
    // has to be reported rather than falling through the empty case and warning about nothing.
    const checked = filled.length > 0 ? filled : ranges;
    if (checked.length === 0) return [];
    const sorted = [...checked].sort((a, b) => a.min - b.min);
    const warnings: GradeRangeWarningKey[] = [];
    if (sorted.some((r) => r.min > r.max)) warnings.push('settings.range_warning_min_above_max');
    if (sorted.some((r, i) => i > 0 && r.min <= sorted[i - 1].max)) warnings.push('settings.range_warning_overlap');
    // Walk the rows in floor order, remembering the highest ceiling seen so far: a row is only in a
    // gap when nothing below it already reaches it. Comparing against the previous row alone would
    // call 0–100, 20–30, 40–50 gapped, even though the 0–100 row covers 30–40.
    let highestMax = -Infinity;
    let hasGap = false;
    sorted.forEach((r, i) => {
        if (i > 0 && r.min > highestMax + 1) hasGap = true;
        highestMax = Math.max(highestMax, r.max);
    });
    if (hasGap) warnings.push('settings.range_warning_gap');
    // Scores are matched by 'highest min wins', so 0% falls through the whole scale when no range
    // starts at 0, and a score near 100% is labelled by the top range even when that range ends
    // short of 100. Both leave the ends of the scale mislabelled. `highestMax` from the walk above
    // is the ceiling of the whole scale.
    const lowestMin = Math.min(...checked.map((r) => r.min));
    if (lowestMin > 0 || highestMax < 100) warnings.push('settings.range_warning_coverage');
    return warnings;
}
