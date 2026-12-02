import { describe, it, expect, vi, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';

const adapter = storageSync.adapter;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const attachmentSync = (storageSync as any).attachmentSync;

afterEach(() => vi.restoreAllMocks());

function stubFetches(onStart: () => () => void) {
    vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
    const slow = async <T>(v: T) => {
        const done = onStart();
        await new Promise((r) => setTimeout(r, 5));
        done();
        return v;
    };
    const names = new Set<string>();
    for (let p = Object.getPrototypeOf(adapter); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
        Object.getOwnPropertyNames(p)
            .filter((n) => n.startsWith('fetch'))
            .forEach((n) => names.add(n));
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    names.forEach((n) => (vi.spyOn(adapter, n as never) as any).mockImplementation(() => slow([])));
    vi.spyOn(adapter, 'fetchSettings').mockImplementation(() => slow(null) as never);
    vi.spyOn(adapter, 'fetchMyProfileWithSchool').mockImplementation(() => slow(null) as never);
    vi.spyOn(attachmentSync, 'hydrateExportTemplates').mockImplementation(() => slow([]));
    vi.spyOn(attachmentSync, 'hydrateAttachments').mockImplementation(() => slow([]));
}

describe('StorageSync.hydrate request pool', () => {
    it('pulls every collection through one pool that never exceeds its cap', async () => {
        let active = 0;
        let peak = 0;
        let started = 0;
        stubFetches(() => {
            started++;
            peak = Math.max(peak, ++active);
            return () => active--;
        });
        const { data, error } = await storageSync.hydrate();
        expect(error).toBeUndefined();
        expect(data).not.toBeNull();
        expect(started).toBeGreaterThanOrEqual(StorageSyncService_FETCH_COUNT());
        expect(peak).toBeLessThanOrEqual(18);
        expect(peak).toBeGreaterThan(1);
    });

    it('keeps a collection undefined (not empty) when its fetch fails, so local data survives', async () => {
        stubFetches(() => () => {});
        vi.spyOn(adapter, 'fetchStudentRubrics').mockRejectedValue(new Error('down'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { data, error } = await storageSync.hydrate();
        expect(error).toMatch(/1 collection/);
        expect(data).not.toHaveProperty('studentRubrics');
        expect(data).toHaveProperty('students');
    });
});

function StorageSyncService_FETCH_COUNT() {
    return (storageSync.constructor as unknown as { HYDRATE_FETCH_COUNT: number }).HYDRATE_FETCH_COUNT;
}
