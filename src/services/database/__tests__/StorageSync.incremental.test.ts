import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';
import { addToPendingQueue, commitWatermarks, loadWatermarks } from '../../../store/storage';

const adapter = storageSync.adapter;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const attachmentSync = (storageSync as any).attachmentSync;

const USER = 'u1';
const NOW = new Date('2026-12-01T12:00:00.000Z');
const WM = '2026-12-01T10:00:00.000Z';
const HORIZON = '2026-12-01T11:30:00.000Z';
const student = (id: string, name = id) => ({ id, name, classId: 'c1' });
const row = (id: string, name = id) => ({ id, owner_id: 'o1', data: student(id, name), updated_at: HORIZON });

let local: { students: Array<{ id: string }> };
let fetchStudents: ReturnType<typeof vi.spyOn>;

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
    fetchStudents = vi.spyOn(adapter, 'fetchStudents').mockResolvedValue([student('s1'), student('s2')] as never);
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    localStorage.clear();
    local = { students: [student('s1'), student('s2')] };
    storageSync.setRosterFetch('all');
    stubEverything();
    storageSync.setLocalSnapshotProvider(() => local as never);
    commitWatermarks(USER, { students: { wm: WM, fullAt: '2026-11-30T12:00:00.000Z' } });
});
afterEach(() => {
    storageSync.setLocalSnapshotProvider(null);
    storageSync.setRosterFetch('all');
    vi.restoreAllMocks();
    vi.useRealTimers();
});

const studentsSpecCalls = () =>
    vi.mocked(adapter.fetchChangedRows).mock.calls.filter((c) => c[0].id === 'students').length;

describe('incremental hydrate', () => {
    it('tops a collection up from the rows changed since its watermark instead of fetching it', async () => {
        vi.mocked(adapter.fetchChangedRows).mockImplementation(async (spec) =>
            spec.id === 'students' ? [row('s2', 'renamed'), row('s3')] : []
        );
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 3 : 0));

        const result = await storageSync.hydrate();

        expect(fetchStudents).not.toHaveBeenCalled();
        expect(result.data).not.toHaveProperty('students');
        expect(result.incremental).toEqual([
            { key: 'students', action: 'upsert', id: 's2', item: { ...student('s2', 'renamed'), ownerId: 'o1' } },
            { key: 'students', action: 'upsert', id: 's3', item: { ...student('s3'), ownerId: 'o1' } },
        ]);
        expect(result.watermarks).toEqual({
            userId: USER,
            collections: expect.objectContaining({ students: { wm: HORIZON, fullAt: '2026-11-30T12:00:00.000Z' } }),
        });
        expect(adapter.fetchRowIds).not.toHaveBeenCalled();
    });

    it('re-reads a safety margin before the watermark, to catch late-committing transactions', async () => {
        await storageSync.hydrate();
        const call = vi.mocked(adapter.fetchChangedRows).mock.calls.find((c) => c[0].id === 'students')!;
        expect(call[1]).toBe('2026-12-01T09:55:00.000Z');
    });

    it('reads the server high-water mark before any rows, so nothing slips between the two', async () => {
        const order: string[] = [];
        vi.mocked(adapter.fetchMaxUpdatedAt).mockImplementation(async (spec) => {
            if (spec.id === 'students') order.push('max');
            return HORIZON;
        });
        vi.mocked(adapter.fetchChangedRows).mockImplementation(async (spec) => {
            if (spec.id === 'students') order.push('rows');
            return [];
        });
        await storageSync.hydrate();
        expect(order).toEqual(['max', 'rows']);
    });

    it('finds rows deleted elsewhere when the server count is lower than the cache holds', async () => {
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 1 : 0));
        vi.mocked(adapter.fetchRowIds).mockImplementation(async (spec) => (spec.id === 'students' ? ['s1'] : []));

        const result = await storageSync.hydrate();

        expect(result.incremental).toEqual([{ key: 'students', action: 'delete', id: 's2' }]);
        expect(fetchStudents).not.toHaveBeenCalled();
    });

    it('still finds a missed deletion when a row added elsewhere during the hydrate would even the count', async () => {
        const LATER = '2026-12-01T11:31:00.000Z';
        vi.mocked(adapter.fetchChangedRows).mockImplementation(async (spec) =>
            spec.id === 'students' ? [{ ...row('s3'), updated_at: LATER }] : []
        );
        // s2 was deleted while this device was away; s3 arrived after the horizon. The whole table
        // still holds two rows, but only s1 is at or below the horizon.
        vi.mocked(adapter.countRows).mockImplementation(async (spec, upTo) => {
            if (spec.id !== 'students') return 0;
            expect(upTo).toBe(HORIZON);
            return 1;
        });
        vi.mocked(adapter.fetchRowIds).mockImplementation(async (spec) => (spec.id === 'students' ? ['s1', 's3'] : []));

        const result = await storageSync.hydrate();

        expect(result.incremental?.map((c) => `${c.action}:${c.id}`)).toEqual(['upsert:s3', 'delete:s2']);
        expect(fetchStudents).not.toHaveBeenCalled();
    });

    it('drops a changed row that was deleted before the ids were read', async () => {
        vi.mocked(adapter.fetchChangedRows).mockImplementation(async (spec) =>
            spec.id === 'students' ? [row('s3')] : []
        );
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 2 : 0));
        vi.mocked(adapter.fetchRowIds).mockImplementation(async (spec) => (spec.id === 'students' ? ['s1', 's2'] : []));

        const result = await storageSync.hydrate();

        expect(result.incremental ?? []).toEqual([]);
        expect(adapter.fetchRowsByIds).not.toHaveBeenCalled();
        expect(fetchStudents).not.toHaveBeenCalled();
    });

    it('fetches rows the cache lacks when there are only a few', async () => {
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 3 : 0));
        vi.mocked(adapter.fetchRowIds).mockImplementation(async (spec) =>
            spec.id === 'students' ? ['s1', 's2', 's9'] : []
        );
        vi.mocked(adapter.fetchRowsByIds).mockImplementation(async (spec, ids) => {
            expect(ids).toEqual(['s9']);
            return spec.id === 'students' ? [row('s9')] : [];
        });

        const result = await storageSync.hydrate();

        expect(result.incremental?.map((c) => `${c.action}:${c.id}`)).toEqual(['upsert:s9']);
        expect(fetchStudents).not.toHaveBeenCalled();
    });

    it('refetches the collection when the cache is missing too much for a delta to repair', async () => {
        const ids = Array.from({ length: 200 }, (_, i) => `s${i}`);
        local = { students: ids.slice(0, 100).map((id) => student(id)) };
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 200 : 0));
        vi.mocked(adapter.fetchRowIds).mockImplementation(async (spec) => (spec.id === 'students' ? ids : []));

        const result = await storageSync.hydrate();

        expect(fetchStudents).toHaveBeenCalledTimes(1);
        expect(result.data).toHaveProperty('students');
        expect(adapter.fetchRowsByIds).not.toHaveBeenCalled();
        expect(result.watermarks?.collections.students.fullAt).toBe(NOW.toISOString());
    });

    it('refetches when more rows are missing than a delta should patch, however large the collection', async () => {
        const ids = Array.from({ length: 2000 }, (_, i) => `s${i}`);
        local = { students: ids.slice(0, 1400).map((id) => student(id)) };
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 2000 : 0));
        vi.mocked(adapter.fetchRowIds).mockImplementation(async (spec) => (spec.id === 'students' ? ids : []));
        await storageSync.hydrate();
        expect(fetchStudents).toHaveBeenCalledTimes(1);
    });

    it('does not count an unsent local creation against the server, so it costs no id comparison', async () => {
        local = { students: [student('s1'), student('s2'), student('new-local')] };
        addToPendingQueue({
            entity: 'student',
            action: 'upsert',
            payload: student('new-local'),
            entityId: 'new-local',
        });
        vi.mocked(adapter.countRows).mockImplementation(async (spec) => (spec.id === 'students' ? 2 : 0));

        await storageSync.hydrate();

        expect(adapter.fetchRowIds).not.toHaveBeenCalled();
        expect(fetchStudents).not.toHaveBeenCalled();
    });

    it('fetches a collection in full, and records its first watermark, when it has none', async () => {
        localStorage.clear();
        const result = await storageSync.hydrate();
        expect(fetchStudents).toHaveBeenCalledTimes(1);
        expect(studentsSpecCalls()).toBe(0);
        expect(result.watermarks?.collections.students).toEqual({ wm: HORIZON, fullAt: NOW.toISOString() });
    });

    it.each([
        [
            'another account',
            () => commitWatermarks('someone-else', { students: { wm: WM, fullAt: NOW.toISOString() } }),
        ],
        [
            'an old full refresh',
            () => commitWatermarks(USER, { students: { wm: WM, fullAt: '2026-11-01T00:00:00.000Z' } }),
        ],
        ['an unreadable timestamp', () => commitWatermarks(USER, { students: { wm: WM, fullAt: 'garbage' } })],
    ])('fetches in full after %s', async (_label, arrange) => {
        localStorage.clear();
        arrange();
        await storageSync.hydrate();
        expect(fetchStudents).toHaveBeenCalledTimes(1);
        expect(studentsSpecCalls()).toBe(0);
    });

    it('fetches in full, with no watermark, for an admin narrowed to their own roster', async () => {
        storageSync.setRosterFetch('mine');
        vi.spyOn(adapter, 'resolveMyRoster').mockResolvedValue({ classIds: ['c1'], studentIds: ['s1'] });
        const result = await storageSync.hydrate();
        expect(fetchStudents).toHaveBeenCalledTimes(1);
        expect(adapter.fetchMaxUpdatedAt).not.toHaveBeenCalled();
        expect(result.watermarks).toBeUndefined();
    });

    it('fetches in full when the app cannot say what it currently holds', async () => {
        storageSync.setLocalSnapshotProvider(null);
        await storageSync.hydrate();
        expect(fetchStudents).toHaveBeenCalledTimes(1);
    });

    it('falls back to the full fetch if the delta request fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.mocked(adapter.fetchChangedRows).mockRejectedValue(new Error('boom'));
        const result = await storageSync.hydrate();
        expect(result.error).toBeUndefined();
        expect(fetchStudents).toHaveBeenCalledTimes(1);
        expect(result.data).toHaveProperty('students');
    });

    it('falls back to the full fetch if a changed row cannot be decoded', async () => {
        vi.mocked(adapter.fetchChangedRows).mockImplementation(async (spec) =>
            spec.id === 'students' ? [{ id: 's2', owner_id: 'o1', updated_at: HORIZON }] : []
        );
        await storageSync.hydrate();
        expect(fetchStudents).toHaveBeenCalledTimes(1);
    });

    it('records no watermark when the high-water mark cannot be read, and still fetches', async () => {
        vi.mocked(adapter.fetchMaxUpdatedAt).mockRejectedValue(new Error('no'));
        const result = await storageSync.hydrate();
        expect(fetchStudents).toHaveBeenCalledTimes(1);
        expect(result.watermarks).toBeUndefined();
    });

    it('leaves the stored watermarks alone until the caller has persisted the result', async () => {
        await storageSync.hydrate();
        expect(loadWatermarks(USER).students.wm).toBe(WM);
    });
});
