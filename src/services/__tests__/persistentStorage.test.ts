import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    askToKeepDeviceData,
    persistState,
    requestPersistentStorage,
    resetPersistRequestForTests,
} from '../persistentStorage';

function stubStorage(storage: Partial<StorageManager> | undefined) {
    vi.stubGlobal('navigator', { ...navigator, storage });
}

describe('persistentStorage', () => {
    beforeEach(() => resetPersistRequestForTests());
    afterEach(() => vi.unstubAllGlobals());

    it('reports unsupported when the browser has no StorageManager', async () => {
        stubStorage(undefined);
        expect(await persistState()).toBe('unsupported');
        expect(await requestPersistentStorage()).toBe('unsupported');
    });

    it('reads whether the data is already kept', async () => {
        stubStorage({ persisted: vi.fn().mockResolvedValue(true) });
        expect(await persistState()).toBe('persisted');
        stubStorage({ persisted: vi.fn().mockResolvedValue(false) });
        expect(await persistState()).toBe('not-persisted');
        stubStorage({ persisted: vi.fn().mockRejectedValue(new Error('nope')) });
        expect(await persistState()).toBe('unknown');
    });

    it('does not ask again when the data is already kept', async () => {
        const persist = vi.fn().mockResolvedValue(true);
        stubStorage({ persisted: vi.fn().mockResolvedValue(true), persist });
        expect(await requestPersistentStorage()).toBe('persisted');
        expect(persist).not.toHaveBeenCalled();
    });

    it("returns the browser's answer, and an error as unknown rather than a refusal", async () => {
        stubStorage({ persisted: vi.fn().mockResolvedValue(false), persist: vi.fn().mockResolvedValue(true) });
        expect(await requestPersistentStorage()).toBe('persisted');
        stubStorage({ persisted: vi.fn().mockResolvedValue(false), persist: vi.fn().mockResolvedValue(false) });
        expect(await requestPersistentStorage()).toBe('not-persisted');
        stubStorage({ persist: vi.fn().mockRejectedValue(new Error('denied')) });
        expect(await requestPersistentStorage()).toBe('unknown');
    });

    it('asks only once per session on its own', async () => {
        const persist = vi.fn().mockResolvedValue(false);
        stubStorage({ persisted: vi.fn().mockResolvedValue(false), persist });
        expect(await askToKeepDeviceData()).toBe('not-persisted');
        expect(await askToKeepDeviceData()).toBe('not-persisted');
        expect(persist).toHaveBeenCalledTimes(1);
        expect(await requestPersistentStorage()).toBe('not-persisted');
        expect(persist).toHaveBeenCalledTimes(2);
    });
});
