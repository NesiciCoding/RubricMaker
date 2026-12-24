import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';
import { commitWatermarks, invalidateWatermark, loadHydrateTally } from '../../../store/storage';
import { INCREMENTAL_SPECS } from '../incrementalSpecs';
import { scrubMeta } from '../../logging/errorSanitizer';
import { logEvent } from '../../logging/clientLogger';

vi.mock('../../logging/clientLogger', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../logging/clientLogger')>()),
    logEvent: vi.fn(),
}));

const adapter = storageSync.adapter;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const attachmentSync = (storageSync as any).attachmentSync;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internals = storageSync as any;

const USER = 'u1';
const NOW = new Date('2026-12-01T12:00:00.000Z');
const WM = '2026-12-01T10:00:00.000Z';
const HORIZON = '2026-12-01T11:30:00.000Z';
const FULL_AT = '2026-11-30T12:00:00.000Z';
const student = (id: string) => ({ id, name: id, classId: 'c1' });
const row = (id: string) => ({ id, owner_id: 'o1', data: student(id), updated_at: HORIZON });

let local: { students: Array<{ id: string }> };

function stubEverything() {
    vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
    vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue(USER);
    const names = new Set<string>();
    for (let p = Object.getPrototypeOf(adapter); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
        Object.getOwnPropertyNames(p)
            .filter((n) => n.startsWith('fetch'))
            .forEach((n) => names.add(n));
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    names.forEach((n) => (vi.spyOn(adapter, n as never) as any).mockImplementation(async () => []));
    vi.spyOn(adapter, 'fetchSettings').mockResolvedValue(null as never);
    vi.spyOn(adapter, 'fetchMyProfileWithSchool').mockResolvedValue(null as never);
    vi.spyOn(attachmentSync, 'hydrateExportTemplates').mockResolvedValue([]);
    vi.spyOn(attachmentSync, 'hydrateAttachments').mockResolvedValue([]);
    vi.spyOn(adapter, 'fetchMaxUpdatedAt').mockResolvedValue(HORIZON);
    vi.spyOn(adapter, 'fetchChangedRows').mockResolvedValue([]);
    vi.spyOn(adapter, 'countRows').mockResolvedValue(0);
    vi.spyOn(adapter, 'fetchRowIds').mockResolvedValue([]);
    vi.spyOn(adapter, 'fetchRowsByIds').mockResolvedValue([]);
    vi.spyOn(adapter, 'fetchStudents').mockResolvedValue([student('s1'), student('s2')] as never);
}

const watermarkStudents = () => commitWatermarks(USER, { students: { wm: WM, fullAt: FULL_AT } });
const studentsReport = () => storageSync.getHydrateReport()!.collections.find((c) => c.id === 'students')!;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    localStorage.clear();
    vi.mocked(logEvent).mockClear();
    internals.lastHydrateReport = null;
    internals.reportedFallbacks.clear();
    local = { students: [student('s1'), student('s2')] };
    storageSync.setRosterFetch('all');
    stubEverything();
    storageSync.setLocalSnapshotProvider(() => local as never);
    watermarkStudents();
});
afterEach(() => {
    storageSync.setLocalSnapshotProvider(null);
    storageSync.setRosterFetch('all');
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('hydrate report', () => {
    it('has nothing before the first hydrate', () => {
        expect(storageSync.getHydrateReport()).toBeNull();
    });

    it('reports a topped-up collection with its counts, and the rest as first-time full fetches', async () => {
        vi.mocked(adapter.fetchChangedRows).mockImplementation(async (spec) =>
            spec.id === 'students' ? [row('s2'), row('s3')] : []
        );
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 3 : 0));

        await storageSync.hydrate();

        const report = storageSync.getHydrateReport()!;
        expect(report.mode).toBe('mixed');
        expect(report.collections).toHaveLength(INCREMENTAL_SPECS.length);
        expect(studentsReport()).toMatchObject({ mode: 'delta', upserts: 2, deletes: 0, patched: 0 });
        expect(studentsReport().reason).toBeUndefined();
        const others = report.collections.filter((c) => c.id !== 'students');
        expect(others.every((c) => c.mode === 'full' && c.reason === 'no-watermark')).toBe(true);
        expect(Date.parse(report.at)).toBeGreaterThan(0);
        expect(report.ms).toBeGreaterThanOrEqual(0);
    });

    it('counts deleted rows and rows fetched by id to repair the cache', async () => {
        local = { students: [student('s1'), student('gone')] };
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 3 : 0));
        vi.mocked(adapter.fetchRowIds).mockImplementation(async (spec) =>
            spec.id === 'students' ? ['s1', 's9', 's10'] : []
        );
        vi.mocked(adapter.fetchRowsByIds).mockImplementation(async (spec) =>
            spec.id === 'students' ? [row('s9'), row('s10')] : []
        );

        await storageSync.hydrate();

        expect(studentsReport()).toMatchObject({ mode: 'delta', upserts: 0, deletes: 1, patched: 2 });
    });

    it('tops up attachments on a repeat hydrate instead of downloading the table again', async () => {
        commitWatermarks(USER, { attachments: { wm: WM, fullAt: FULL_AT } });
        local = { ...local, attachments: [{ id: 'a1' }] } as never;
        const att = { id: 'a2', owner_id: 'o1', data: { id: 'a2', name: 'b.pdf' }, storage_path: 'o1/a2.pdf' };
        vi.mocked(adapter.fetchChangedRows).mockImplementation(async (spec) =>
            spec.id === 'attachments' ? [{ ...att, updated_at: HORIZON }] : []
        );
        vi.mocked(adapter.countRows).mockImplementation(async (spec) =>
            spec.id === 'attachments' ? 2 : spec.id === 'students' ? 2 : 0
        );

        const result = await storageSync.hydrate();

        const report = storageSync.getHydrateReport()!.collections.find((c) => c.id === 'attachments')!;
        expect(report).toMatchObject({ mode: 'delta', upserts: 1, deletes: 0, patched: 0 });
        expect(attachmentSync.hydrateAttachments).not.toHaveBeenCalled();
        expect(result.incremental).toContainEqual({
            key: 'attachments',
            action: 'upsert',
            id: 'a2',
            item: { id: 'a2', name: 'b.pdf', storagePath: 'o1/a2.pdf', dataUrl: '' },
        });
    });

    it('calls a hydrate where every collection was topped up incremental', async () => {
        localStorage.clear();
        for (const spec of INCREMENTAL_SPECS) commitWatermarks(USER, { [spec.id]: { wm: WM, fullAt: FULL_AT } });
        local = Object.fromEntries(INCREMENTAL_SPECS.map((s) => [s.id, []])) as never;
        await storageSync.hydrate();
        expect(storageSync.getHydrateReport()!.mode).toBe('incremental');
    });

    it('calls a cold hydrate full, with every reason expected', async () => {
        localStorage.clear();
        await storageSync.hydrate();
        const report = storageSync.getHydrateReport()!;
        expect(report.mode).toBe('full');
        expect(report.collections.every((c) => c.reason === 'no-watermark')).toBe(true);
        expect(vi.mocked(logEvent).mock.calls.some((c) => c[0] === 'error')).toBe(false);
    });

    it.each<[string, () => void, string, boolean]>([
        [
            'an old full refresh',
            () => commitWatermarks(USER, { students: { wm: WM, fullAt: '2026-11-01T00:00:00.000Z' } }),
            'stale-watermark',
            false,
        ],
        [
            'an unreadable timestamp',
            () => commitWatermarks(USER, { students: { wm: WM, fullAt: 'garbage' } }),
            'stale-watermark',
            false,
        ],
        [
            'a cache write the browser refused',
            () => invalidateWatermark('students', { userId: USER, cause: 'write-dropped' }),
            'write-dropped',
            true,
        ],
        [
            'a cache trimmed to fit',
            () => invalidateWatermark('students', { userId: USER, cause: 'write-trimmed' }),
            'write-trimmed',
            true,
        ],
        [
            "another account's withdrawal",
            () => {
                localStorage.clear();
                invalidateWatermark('students', { userId: 'someone-else', cause: 'write-dropped' });
            },
            'no-watermark',
            false,
        ],
        ['a narrowed admin roster', () => storageSync.setRosterFetch('mine'), 'roster-narrowed', false],
        ['no way to read local state', () => storageSync.setLocalSnapshotProvider(null), 'no-local-state', false],
        ['an empty collection', () => vi.mocked(adapter.fetchMaxUpdatedAt).mockResolvedValue(null), 'empty', false],
        [
            'an unreadable high-water mark',
            () => vi.mocked(adapter.fetchMaxUpdatedAt).mockRejectedValue(new Error('x')),
            'horizon-failed',
            true,
        ],
        [
            'a failed delta request',
            () => vi.mocked(adapter.fetchChangedRows).mockRejectedValue(new Error('x')),
            'delta-failed',
            true,
        ],
        [
            'an undecodable row',
            () =>
                vi
                    .mocked(adapter.fetchChangedRows)
                    .mockImplementation(async (s) => (s.id === 'students' ? [{ id: 's2', updated_at: HORIZON }] : [])),
            'undecodable-row',
            true,
        ],
        [
            'a cache missing too much',
            () => {
                const ids = Array.from({ length: 700 }, (_, i) => `x${i}`);
                vi.mocked(adapter.countRows).mockImplementation(async (s) => (s.id === 'students' ? 700 : 0));
                vi.mocked(adapter.fetchRowIds).mockImplementation(async (s) => (s.id === 'students' ? ids : []));
            },
            'too-many-missing',
            true,
        ],
    ])('names the reason for %s', async (_label, arrange, reason, unexpected) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        localStorage.clear();
        watermarkStudents();
        arrange();

        await storageSync.hydrate();

        expect(studentsReport()).toMatchObject({ mode: 'full', reason });
        const errorEvents = vi.mocked(logEvent).mock.calls.filter((c) => c[0] === 'error');
        expect(errorEvents.length > 0).toBe(unexpected);
    });
});

describe('the tally on this device', () => {
    it('adds every hydrate to a tally kept across sessions', async () => {
        await storageSync.hydrate();
        localStorage.removeItem('rm_sync_watermarks');
        invalidateWatermark('students', { userId: USER, cause: 'write-trimmed' });
        await storageSync.hydrate();

        const tally = loadHydrateTally()!;
        expect(tally.hydrates).toBe(2);
        expect(tally.since).toBe(NOW.toISOString());
        expect(tally.collections.students).toEqual({ delta: 1, full: { 'write-trimmed': 1 } });
        expect(tally.collections.classes).toEqual({ delta: 0, full: { 'no-watermark': 2 } });
        expect(Object.keys(tally.collections).sort()).toEqual(INCREMENTAL_SPECS.map((s) => s.id).sort());
    });
});

describe('what reaches the logger', () => {
    it('logs one summary per hydrate that survives the production scrubber', async () => {
        await storageSync.hydrate();
        const summaries = vi.mocked(logEvent).mock.calls.filter((c) => c[1] === 'hydrate:report');
        expect(summaries).toHaveLength(1);
        expect(summaries[0][0]).toBe('sync');
        const meta = summaries[0][2]!;
        expect(scrubMeta(meta)).toEqual(meta);
        expect(meta).toMatchObject({ mode: expect.any(String), delta: expect.any(Number), full: expect.any(Number) });
    });

    it('sends an unexpected fallback to the error log as two identifiers, once per session', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.mocked(adapter.fetchChangedRows).mockRejectedValue(new Error('private detail: Jane Doe'));
        await storageSync.hydrate();
        await storageSync.hydrate();

        const errors = vi.mocked(logEvent).mock.calls.filter((c) => c[0] === 'error');
        expect(errors).toHaveLength(1);
        expect(errors[0][1]).toBe('sync:incremental-fallback');
        expect(errors[0][2]).toEqual({ collection: 'students', reason: 'delta-failed' });
        expect(errors[0][3]).toBe('warn');
        expect(JSON.stringify(errors)).not.toContain('Jane');
    });

    it('reports a second, different problem even after the first was reported', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.mocked(adapter.fetchChangedRows).mockRejectedValue(new Error('x'));
        await storageSync.hydrate();
        vi.mocked(adapter.fetchChangedRows).mockResolvedValue([{ id: 's2', updated_at: HORIZON }]);
        await storageSync.hydrate();
        const reasons = vi
            .mocked(logEvent)
            .mock.calls.filter((c) => c[0] === 'error')
            .map((c) => (c[2] as { reason: string }).reason);
        expect(reasons).toEqual(['delta-failed', 'undecodable-row']);
    });
});
