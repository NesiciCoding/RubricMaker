import { calcGradeSummary, type GradeSummary } from './gradeCalc';
import type { GradeScale, Rubric, StudentRubric } from '../types';

export interface GradeSummaryCache {
    /** The summary for one record, computed at most once per record + rubric + scale. */
    get(record: StudentRubric | undefined): GradeSummary | undefined;
    /** How many summaries were actually computed — the queue's own instrumentation. */
    readonly computed: number;
}

/**
 * Memoizes `calcGradeSummary` per grade record.
 *
 * The queue used to rebuild a summary for every graded record in the roster on each render, so a
 * keystroke in the search box recalculated the whole roster and a filtered view still paid for the
 * hidden students. App state is immutable (the reducer replaces records, the rubric and the grade
 * scale instead of mutating them), so object identity is a sound cache key.
 */
export function createGradeSummaryCache(rubric: Rubric | undefined, scale: GradeScale | null): GradeSummaryCache {
    const cache = new WeakMap<StudentRubric, { rubric: Rubric; scale: GradeScale | null; summary: GradeSummary }>();
    let computed = 0;

    return {
        get(record) {
            if (!record || !rubric) return undefined;
            const hit = cache.get(record);
            if (hit && hit.rubric === rubric && hit.scale === scale) return hit.summary;
            const summary = calcGradeSummary(record, rubric.criteria, scale, rubric);
            computed += 1;
            cache.set(record, { rubric, scale, summary });
            return summary;
        },
        get computed() {
            return computed;
        },
    };
}
