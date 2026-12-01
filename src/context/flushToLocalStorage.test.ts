import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushToLocalStorage } from './storeCore';
import { loadStore, onStorageQuotaExceeded, clearLocalData } from '../store/storage';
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
});
