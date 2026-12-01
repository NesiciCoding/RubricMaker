import type { GradeScale, Rubric } from '../types';
import { deepEqual } from './deepEqual';

/**
 * Every saved grade carries its own copy of the rubric and grade scale it was graded with, so a class
 * set graded on one rubric holds that rubric once per student: about four fifths of a grade row, and
 * of its heap. Grades from one rubric version have equal snapshots, so after decoding they can share
 * one object. Sharing is only ever done between objects that are `deepEqual`, and snapshots are never
 * edited in place (an edit starts from a clone), so a shared snapshot is indistinguishable from a copy.
 *
 * The saving also reaches IndexedDB: a structured clone stores a shared object once.
 */

interface SnapshotCarrier {
    rubricSnapshot?: Rubric;
    gradeScaleSnapshot?: GradeScale;
}

/** Distinct versions kept per rubric / scale; a rubric edited more often than this just shares less. */
const VERSIONS_PER_ID = 8;
/** A runaway pool (thousands of rubrics) is dropped rather than grown. */
const MAX_IDS = 5000;

const rubrics = new Map<string, Rubric[]>();
const scales = new Map<string, GradeScale[]>();

function share<V extends { id: string }>(pool: Map<string, V[]>, value: V): V {
    const bucket = pool.get(value.id);
    if (!bucket) {
        if (pool.size >= MAX_IDS) pool.clear();
        pool.set(value.id, [value]);
        return value;
    }
    for (const known of bucket) {
        if (known === value) return value;
        if (deepEqual(known, value)) return known;
    }
    bucket.unshift(value);
    if (bucket.length > VERSIONS_PER_ID) bucket.pop();
    return value;
}

/**
 * The grade with its snapshots swapped for the shared equal ones. Returns the same object when there is
 * nothing to share, and a shallow copy (never an edit in place) when there is.
 */
export function internSnapshots<T extends SnapshotCarrier>(grade: T): T {
    const rubric = grade.rubricSnapshot;
    const scale = grade.gradeScaleSnapshot;
    const sharedRubric = rubric ? share(rubrics, rubric) : rubric;
    const sharedScale = scale ? share(scales, scale) : scale;
    if (sharedRubric === rubric && sharedScale === scale) return grade;
    return {
        ...grade,
        ...(sharedRubric !== rubric ? { rubricSnapshot: sharedRubric } : {}),
        ...(sharedScale !== scale ? { gradeScaleSnapshot: sharedScale } : {}),
    };
}

/** Forgets every pooled snapshot, e.g. when an account's data is wiped. */
export function resetSnapshotPool(): void {
    rubrics.clear();
    scales.clear();
}
