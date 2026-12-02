import { describe, it, expect } from 'vitest';
import {
    buildHydrateReport,
    isUnexpectedFallback,
    reportMeta,
    type CollectionReport,
    type FallbackReason,
} from './hydrateReport';
import { scrubMeta } from '../logging/errorSanitizer';

const col = (over: Partial<CollectionReport> = {}): CollectionReport => ({
    id: 'students',
    mode: 'delta',
    upserts: 0,
    deletes: 0,
    patched: 0,
    ms: 1,
    ...over,
});

describe('isUnexpectedFallback', () => {
    it.each<[FallbackReason, boolean]>([
        ['no-watermark', false],
        ['stale-watermark', false],
        ['roster-narrowed', false],
        ['no-local-state', false],
        ['empty', false],
        ['horizon-failed', true],
        ['delta-failed', true],
        ['undecodable-row', true],
        ['too-many-missing', true],
    ])('%s -> %s', (reason, unexpected) => {
        expect(isUnexpectedFallback(reason)).toBe(unexpected);
    });
});

describe('buildHydrateReport', () => {
    const full = col({ mode: 'full', reason: 'no-watermark' });

    it('says incremental only when every collection was topped up', () => {
        expect(buildHydrateReport([col(), col()], 5).mode).toBe('incremental');
    });

    it('says full when none were, and mixed otherwise', () => {
        expect(buildHydrateReport([full, full], 5).mode).toBe('full');
        expect(buildHydrateReport([col(), full], 5).mode).toBe('mixed');
        expect(buildHydrateReport([], 5).mode).toBe('full');
    });

    it('stamps the time and rounds the duration', () => {
        const report = buildHydrateReport([col()], 12.7, new Date('2026-12-02T10:00:00.000Z'));
        expect(report).toMatchObject({ at: '2026-12-02T10:00:00.000Z', ms: 13 });
    });
});

describe('reportMeta', () => {
    it('summarises counts, and lists each distinct reason once', () => {
        const meta = reportMeta(
            buildHydrateReport(
                [
                    col({ upserts: 3, deletes: 1, patched: 2 }),
                    col({ id: 'classes', upserts: 4 }),
                    col({ id: 'a', mode: 'full', reason: 'no-watermark' }),
                    col({ id: 'b', mode: 'full', reason: 'no-watermark' }),
                    col({ id: 'c', mode: 'full', reason: 'delta-failed' }),
                ],
                40
            )
        );
        expect(meta).toEqual({
            mode: 'mixed',
            ms: 40,
            delta: 2,
            full: 3,
            upserts: 7,
            deletes: 1,
            patched: 2,
            unexpected: 1,
            reasons: ['no-watermark', 'delta-failed'],
        });
    });

    it('survives the production logger, which drops anything that could hold free text', () => {
        const meta = reportMeta(
            buildHydrateReport([col({ upserts: 2 }), col({ id: 'x', mode: 'full', reason: 'too-many-missing' })], 9)
        );
        expect(scrubMeta(meta)).toEqual(meta);
    });
});
