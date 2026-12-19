import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushToLocalStorage } from './storeCore';
import {
    loadStore,
    onStorageQuotaExceeded,
    clearLocalData,
    loadWatermarks,
    loadWithdrawnWatermarks,
    commitWatermarks,
} from '../store/storage';
import type { StoreData } from '../store/storage';

afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
});

const rubricStore = (): StoreData => {
    const base = loadStore();
    return { ...base, rubrics: [{ id: 'r1', name: 'R' } as StoreData['rubrics'][number]] };
};

const writes = () => vi.spyOn(Storage.prototype, 'setItem');

describe('flushToLocalStorage', () => {
    it('does not rewrite a collection it already wrote, when the array is unchanged', async () => {
        const store = rubricStore();
        await flushToLocalStorage(store);
        const spy = writes();
        await flushToLocalStorage(store);
        expect(spy).not.toHaveBeenCalled();
    });

    it('writes again as soon as a collection is a different array', async () => {
        const store = rubricStore();
        await flushToLocalStorage(store);
        const spy = writes();
        await flushToLocalStorage({ ...store, rubrics: [...store.rubrics, { id: 'r2', name: 'R2' } as never] });
        expect(spy.mock.calls.map((c) => c[0])).toEqual([expect.stringContaining('rubrics')]);
    });

    it('retries a write that hit the quota instead of remembering it as persisted', async () => {
        const store = rubricStore();
        onStorageQuotaExceeded(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const quota = new DOMException('full', 'QuotaExceededError');
        const failing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw quota;
        });
        await flushToLocalStorage(store, new Set(['rubrics']));
        failing.mockRestore();

        const spy = writes();
        await flushToLocalStorage(store, new Set(['rubrics']));
        expect(spy).toHaveBeenCalledTimes(1);
    });

    it('forgets what it wrote when local data is wiped', async () => {
        const store = rubricStore();
        await flushToLocalStorage(store);
        clearLocalData();
        const spy = writes();
        await flushToLocalStorage(store, new Set(['rubrics']));
        expect(spy).toHaveBeenCalledTimes(1);
    });

    it('does not remember a collection whose save was overtaken by a wipe', async () => {
        const store = rubricStore();
        const inFlight = flushToLocalStorage(store, new Set(['rubrics']));
        clearLocalData();
        await inFlight;

        const spy = writes();
        await flushToLocalStorage(store, new Set(['rubrics']));
        expect(spy).toHaveBeenCalledTimes(1);
    });

    it('retries the student rubric cache when it had to be skipped for quota', async () => {
        const store = { ...loadStore(), studentRubrics: [{ id: 'g1', entries: [] } as never] };
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const quota = new DOMException('full', 'QuotaExceededError');
        const failing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw quota;
        });
        await flushToLocalStorage(store, new Set(['studentRubrics']));
        failing.mockRestore();

        const spy = writes();
        await flushToLocalStorage(store, new Set(['studentRubrics']));
        expect(spy).toHaveBeenCalled();
    });

    describe('watermarks', () => {
        const wm = { wm: '2026-12-01T10:00:00.000Z', fullAt: '2026-12-01T09:00:00.000Z' };
        const studentsStore = (): StoreData => ({
            ...loadStore(),
            students: [{ id: 's1', name: 'S', classId: 'c1' } as StoreData['students'][number]],
        });

        it('records the watermark once the collection is in the cache', async () => {
            await flushToLocalStorage(studentsStore(), undefined, { userId: 'u1', collections: { students: wm } });
            expect(loadWatermarks('u1').students).toEqual(wm);
        });

        it('saves a watermarked collection the hydrate did not change, since local edits are not cached yet', async () => {
            const store = studentsStore();
            const spy = writes();
            await flushToLocalStorage(store, new Set(['rubrics']), { userId: 'u1', collections: { students: wm } });
            expect(spy.mock.calls.map((c) => c[0])).toEqual(
                expect.arrayContaining([expect.stringContaining('students')])
            );
            expect(loadWatermarks('u1').students).toEqual(wm);
        });

        it('advances the watermark of a collection already persisted without rewriting it', async () => {
            const store = studentsStore();
            await flushToLocalStorage(store, undefined, { userId: 'u1', collections: { students: wm } });
            const newer = { ...wm, wm: '2026-12-01T11:00:00.000Z' };
            const spy = writes();
            await flushToLocalStorage(store, new Set(), { userId: 'u1', collections: { students: newer } });
            expect(spy.mock.calls.filter((c) => String(c[0]).includes('students'))).toHaveLength(0);
            expect(loadWatermarks('u1').students).toEqual(newer);
        });

        it('withdraws the watermark when the write is dropped for quota', async () => {
            commitWatermarks('u1', { students: wm });
            onStorageQuotaExceeded(() => {});
            vi.spyOn(console, 'error').mockImplementation(() => {});
            const realSetItem = Storage.prototype.setItem;
            const failing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
                this: Storage,
                key,
                value
            ) {
                if (key !== 'rm_sync_watermarks') throw new DOMException('full', 'QuotaExceededError');
                realSetItem.call(this, key, value);
            });
            await flushToLocalStorage(studentsStore(), undefined, {
                userId: 'u1',
                collections: { students: { ...wm, wm: '2026-12-01T11:00:00.000Z' } },
            });
            failing.mockRestore();
            expect(loadWatermarks('u1').students).toBeUndefined();
            expect(loadWithdrawnWatermarks('u1')).toEqual({ students: 'write-dropped' });
        });

        it('withdraws the watermark, and does not remember the collection, when the cache had to be trimmed', async () => {
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            commitWatermarks('u1', { studentRubrics: wm });
            const grades = Array.from({ length: 12 }, (_, i) => ({
                id: `g${i}`,
                rubricId: 'r',
                studentId: 's',
                entries: [],
                updatedAt: `2026-12-01T10:00:${String(i).padStart(2, '0')}.000Z`,
                pad: 'x'.repeat(400),
            }));
            const store = { ...loadStore(), studentRubrics: grades } as unknown as StoreData;
            const realSetItem = Storage.prototype.setItem;
            const limited = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
                this: Storage,
                key,
                value
            ) {
                if (key === 'rm_student_rubrics' && String(value).length > 2500) {
                    throw new DOMException('full', 'QuotaExceededError');
                }
                realSetItem.call(this, key, value);
            });
            await flushToLocalStorage(store, undefined, {
                userId: 'u1',
                collections: { studentRubrics: { ...wm, wm: '2026-12-01T11:00:00.000Z' } },
            });
            limited.mockRestore();

            expect(loadWatermarks('u1').studentRubrics).toBeUndefined();
            expect(loadWithdrawnWatermarks('u1')).toEqual({ studentRubrics: 'write-trimmed' });
            const spy = writes();
            await flushToLocalStorage(store, new Set(['studentRubrics']));
            expect(spy).toHaveBeenCalled();
        });

        it('records nothing without watermarks, as before', async () => {
            await flushToLocalStorage(studentsStore());
            expect(loadWatermarks('u1')).toEqual({});
        });
    });
});
