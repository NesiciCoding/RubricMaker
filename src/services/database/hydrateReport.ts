/**
 * Why a collection that could have been topped up from a watermark was fetched in full instead.
 * A fallback is always safe, but an unexpected one means the incremental saving is silently lost.
 */
export type FallbackReason =
    /** Nothing recorded yet: a first sign-in, a wiped cache, or another account's. */
    | 'no-watermark'
    /** Older than the weekly full rebuild, or unreadable. */
    | 'stale-watermark'
    /** An admin's narrowed view fetches only part of the table, so no watermark can describe it. */
    | 'roster-narrowed'
    | 'no-local-state'
    /** The server has no rows for the collection, so there is nothing to top up. */
    | 'empty'
    | 'horizon-failed'
    | 'delta-failed'
    | 'undecodable-row'
    | 'too-many-missing';

const UNEXPECTED: ReadonlySet<FallbackReason> = new Set([
    'horizon-failed',
    'delta-failed',
    'undecodable-row',
    'too-many-missing',
]);

/** True for a fallback that points at a problem rather than at a cache that simply had no watermark yet. */
export function isUnexpectedFallback(reason: FallbackReason): boolean {
    return UNEXPECTED.has(reason);
}

export interface CollectionReport {
    /** The StoreData collection, e.g. `studentRubrics`. */
    id: string;
    mode: 'delta' | 'full';
    /** Set when `mode` is `full` because a delta was not used. */
    reason?: FallbackReason;
    /** Rows a delta added or changed. */
    upserts: number;
    /** Rows a delta removed. */
    deletes: number;
    /** Rows the cache lacked that were fetched by id to repair it. */
    patched: number;
    ms: number;
}

export interface HydrateReport {
    /** ISO time the hydrate finished. */
    at: string;
    ms: number;
    mode: 'incremental' | 'full' | 'mixed';
    collections: CollectionReport[];
}

export function buildHydrateReport(collections: CollectionReport[], ms: number, at: Date = new Date()): HydrateReport {
    const deltas = collections.filter((c) => c.mode === 'delta').length;
    return {
        at: at.toISOString(),
        ms: Math.round(ms),
        mode: deltas === 0 ? 'full' : deltas === collections.length ? 'incremental' : 'mixed',
        collections,
    };
}

/**
 * The report as a log payload: counts, durations and identifier-shaped words only, so it survives the
 * production logger's scrubbing (which drops anything that could hold free text).
 */
export function reportMeta(report: HydrateReport): Record<string, unknown> {
    const sum = (pick: (c: CollectionReport) => number) => report.collections.reduce((n, c) => n + pick(c), 0);
    return {
        mode: report.mode,
        ms: report.ms,
        delta: report.collections.filter((c) => c.mode === 'delta').length,
        full: report.collections.filter((c) => c.mode === 'full').length,
        upserts: sum((c) => c.upserts),
        deletes: sum((c) => c.deletes),
        patched: sum((c) => c.patched),
        unexpected: report.collections.filter((c) => c.reason && isUnexpectedFallback(c.reason)).length,
        reasons: [...new Set(report.collections.flatMap((c) => (c.reason ? [c.reason] : [])))],
    };
}
