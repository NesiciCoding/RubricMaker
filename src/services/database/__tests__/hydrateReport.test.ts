import { describe, it, expect } from 'vitest';
import {
    addToTally,
    buildHydrateReport,
    emptyHydrateTally,
    isUnexpectedFallback,
    tallyTotals,
    type CollectionReport,
} from '../hydrateReport';

const delta = (id: string): CollectionReport => ({ id, mode: 'delta', upserts: 1, deletes: 0, patched: 0, ms: 1 });
const full = (id: string, reason?: CollectionReport['reason']): CollectionReport => ({
    id,
    mode: 'full',
    reason,
    upserts: 0,
    deletes: 0,
    patched: 0,
    ms: 1,
});

describe('isUnexpectedFallback', () => {
    it('counts a watermark lost to full storage as unexpected, a missing one as routine', () => {
        expect(isUnexpectedFallback('write-dropped')).toBe(true);
        expect(isUnexpectedFallback('write-trimmed')).toBe(true);
        expect(isUnexpectedFallback('no-watermark')).toBe(false);
        expect(isUnexpectedFallback('stale-watermark')).toBe(false);
    });
});

describe('the hydrate tally', () => {
    it('starts empty from the given moment', () => {
        expect(emptyHydrateTally(new Date('2026-12-19T08:00:00.000Z'))).toEqual({
            since: '2026-12-19T08:00:00.000Z',
            hydrates: 0,
            collections: {},
        });
    });

    it('counts top-ups and full fetches by reason, without changing the tally it was given', () => {
        const start = emptyHydrateTally();
        const once = addToTally(start, buildHydrateReport([delta('students'), full('classes', 'no-watermark')], 5));
        const twice = addToTally(
            once,
            buildHydrateReport([full('students', 'write-dropped'), full('classes', 'no-watermark')], 5)
        );

        expect(start.hydrates).toBe(0);
        expect(once.hydrates).toBe(1);
        expect(twice.hydrates).toBe(2);
        expect(twice.collections).toEqual({
            students: { delta: 1, full: { 'write-dropped': 1 } },
            classes: { delta: 0, full: { 'no-watermark': 2 } },
        });
    });

    it('files a full fetch without a reason under delta-failed', () => {
        const tally = addToTally(emptyHydrateTally(), buildHydrateReport([full('students')], 1));
        expect(tally.collections.students.full).toEqual({ 'delta-failed': 1 });
    });

    it('totals top-ups, full fetches, and the full fetches caused by storage', () => {
        expect(
            tallyTotals({
                since: '',
                hydrates: 3,
                collections: {
                    students: { delta: 2, full: { 'write-dropped': 1 } },
                    studentRubrics: { delta: 0, full: { 'write-trimmed': 2, 'no-watermark': 1 } },
                },
            })
        ).toEqual({ delta: 2, full: 4, storageFull: 3 });
    });
});
