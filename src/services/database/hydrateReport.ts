/**
 * Why a collection that could have been topped up from a watermark was fetched in full instead.
 * A fallback is always safe, but an unexpected one means the incremental saving is silently lost.
 */
export type FallbackReason =
    /** Nothing recorded yet: a first sign-in, a wiped cache, or another account's. */
    | 'no-watermark'
    /** Withdrawn because the browser refused the collection's cache write (storage full). */
    | 'write-dropped'
    /** Withdrawn because the collection's cache was trimmed to fit, so it no longer holds every row. */
    | 'write-trimmed'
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
    'write-dropped',
    'write-trimmed',
    'horizon-failed',
    'delta-failed',
    'undecodable-row',
    'too-many-missing',
]);

/**
 * True for a fallback that points at a problem rather than at a cache that simply had no watermark yet.
 * A withdrawn watermark counts: it means this device's storage could not hold the collection.
 */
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

/** Per collection: how often a hydrate topped it up, and how often it fetched it in full and why. */
export interface CollectionTally {
    delta: number;
    full: Partial<Record<FallbackReason, number>>;
}

/** Hydrate outcomes on this device since `since`, kept across sessions to measure incremental sync. */
export interface HydrateTally {
    since: string;
    hydrates: number;
    collections: Record<string, CollectionTally>;
}

export function emptyHydrateTally(at: Date = new Date()): HydrateTally {
    return { since: at.toISOString(), hydrates: 0, collections: {} };
}

export function addToTally(tally: HydrateTally, report: HydrateReport): HydrateTally {
    const collections = { ...tally.collections };
    for (const c of report.collections) {
        const prev = collections[c.id] ?? { delta: 0, full: {} };
        if (c.mode === 'delta') {
            collections[c.id] = { ...prev, delta: prev.delta + 1 };
        } else {
            const reason = c.reason ?? 'delta-failed';
            collections[c.id] = { ...prev, full: { ...prev.full, [reason]: (prev.full[reason] ?? 0) + 1 } };
        }
    }
    return { ...tally, hydrates: tally.hydrates + 1, collections };
}

/** Sums a tally over its collections: top-ups, full fetches, and full fetches caused by full storage. */
export function tallyTotals(tally: HydrateTally): { delta: number; full: number; storageFull: number } {
    let delta = 0;
    let full = 0;
    let storageFull = 0;
    for (const c of Object.values(tally.collections)) {
        delta += c.delta;
        for (const [reason, n] of Object.entries(c.full)) {
            full += n ?? 0;
            if (reason === 'write-dropped' || reason === 'write-trimmed') storageFull += n ?? 0;
        }
    }
    return { delta, full, storageFull };
}
