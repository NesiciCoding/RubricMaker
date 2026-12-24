import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    putBlob,
    getBlob,
    deleteBlob,
    listIds,
    estimateUsage,
    pruneOrphanedBlobs,
    listRecordingIds,
    clearMediaStore,
    deleteFilesWrittenUpTo,
} from '../mediaStore';
import { takeWipeCutoff } from '../recordClock';

function makeBlob(content: string, type = 'audio/webm'): Blob {
    return new Blob([content], { type });
}

describe('mediaStore', () => {
    beforeEach(async () => {
        for (const id of await listIds()) {
            await deleteBlob(id);
        }
    });

    it('putBlob stores a record and returns it', async () => {
        const blob = makeBlob('hello');
        const record = await putBlob('a1', blob, 'audio/webm');
        expect(record.id).toBe('a1');
        expect(record.mimeType).toBe('audio/webm');
        expect(record.blob).toBe(blob);
        expect(new Date(record.createdAt).getTime()).not.toBeNaN();
    });

    it('getBlob round-trips a stored record', async () => {
        await putBlob('a2', makeBlob('content'), 'video/webm');
        const record = await getBlob('a2');
        expect(record).not.toBeNull();
        expect(record!.id).toBe('a2');
        expect(record!.mimeType).toBe('video/webm');
        // fake-indexeddb's structured clone strips the jsdom Blob prototype, so
        // instanceof checks fail here even though real browsers round-trip Blobs.
        expect(record!.blob).toBeDefined();
    });

    it('lists only recording ids, not the prefixed kinds that share the store', async () => {
        for (const id of ['rec-a', 'scan_a', 'att_a', 'fba_a', 'tpl_a']) await putBlob(id, makeBlob(id), 'audio/webm');
        expect(await listRecordingIds()).toEqual(['rec-a']);
    });

    it('clearMediaStore empties both databases', async () => {
        for (const id of ['rec-b', 'scan_b', 'att_b', 'fba_b', 'tpl_b']) await putBlob(id, makeBlob(id), 'audio/webm');
        await clearMediaStore();
        expect(await listIds()).toEqual([]);
    });

    it('getBlob returns null for a missing id', async () => {
        expect(await getBlob('does-not-exist')).toBeNull();
    });

    it('putBlob overwrites an existing record with the same id', async () => {
        await putBlob('a3', makeBlob('first'), 'audio/webm');
        await putBlob('a3', makeBlob('second'), 'audio/mp4');
        const record = await getBlob('a3');
        expect(record!.mimeType).toBe('audio/mp4');
        expect(await listIds()).toEqual(['a3']);
    });

    it('deleteBlob removes a record', async () => {
        await putBlob('a4', makeBlob('x'), 'audio/webm');
        await deleteBlob('a4');
        expect(await getBlob('a4')).toBeNull();
    });

    it('deleteBlob is a no-op for a missing id', async () => {
        await expect(deleteBlob('missing')).resolves.toBeUndefined();
    });

    it('listIds returns all stored ids', async () => {
        await putBlob('b1', makeBlob('1'), 'audio/webm');
        await putBlob('b2', makeBlob('2'), 'audio/webm');
        expect((await listIds()).sort()).toEqual(['b1', 'b2']);
    });

    it('listIds returns an empty array when the store is empty', async () => {
        expect(await listIds()).toEqual([]);
    });

    it('putBlob rejects when the transaction aborts after the write request succeeded', async () => {
        const realPut = IDBObjectStore.prototype.put;
        const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
            this: IDBObjectStore,
            ...args: Parameters<IDBObjectStore['put']>
        ) {
            const request = realPut.apply(this, args);
            request.addEventListener('success', () => this.transaction.abort());
            return request;
        });
        try {
            await expect(putBlob('aborted', makeBlob('x'), 'audio/webm')).rejects.toBeDefined();
        } finally {
            spy.mockRestore();
        }
        expect(await getBlob('aborted')).toBeNull();
    });
});

describe('attachment, voice-feedback and export-template bytes', () => {
    beforeEach(async () => {
        for (const id of await listIds()) {
            await deleteBlob(id);
        }
    });

    function rmMediaKeys(): Promise<string[]> {
        return new Promise((resolve, reject) => {
            const open = indexedDB.open('rm_media');
            open.onsuccess = () => {
                const request = open.result.transaction('blobs', 'readonly').objectStore('blobs').getAllKeys();
                request.onsuccess = () => {
                    open.result.close();
                    resolve(request.result.map(String));
                };
                request.onerror = () => reject(request.error);
            };
            open.onerror = () => reject(open.error);
        });
    }

    it('are kept out of rm_media, where an older version sweeps every key that is not its recording', async () => {
        await putBlob('att_a1', makeBlob('only copy'), 'application/pdf');
        await putBlob('fba_f1', makeBlob('voice feedback'), 'audio/webm');
        await putBlob('tpl_t1', makeBlob('template'), 'application/octet-stream');
        await putBlob('rec1', makeBlob('recording'), 'audio/webm');

        expect(await rmMediaKeys()).toEqual(['rec1']);
        expect(await getBlob('att_a1')).not.toBeNull();
        expect(await getBlob('fba_f1')).not.toBeNull();
        expect((await listIds()).sort()).toEqual(['att_a1', 'fba_f1', 'rec1', 'tpl_t1']);

        await deleteBlob('att_a1');
        expect(await getBlob('att_a1')).toBeNull();
    });

    it('deletes, in one sweep, only the records written before a given time, in both databases', async () => {
        const tick = () => new Promise((r) => setTimeout(r, 5));
        await putBlob('att_old', makeBlob('previous account'), 'application/pdf');
        await putBlob('rec_old', makeBlob('recording'), 'audio/webm');
        await putBlob('scan_old', makeBlob('scan'), 'image/png');
        await tick();
        const cutoff = new Date().toISOString();
        await tick();
        await putBlob('att_new', makeBlob('this session'), 'application/pdf');
        await putBlob('rec_new', makeBlob('this session'), 'audio/webm');

        expect(await deleteFilesWrittenUpTo(cutoff)).toBe(true);

        expect((await listIds()).sort()).toEqual(['att_new', 'rec_new']);
    });

    it('tells apart an old and a new file written in the very millisecond the wipe started', async () => {
        const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-24T10:00:00.000Z'));
        try {
            await putBlob('att_old', makeBlob('previous account'), 'application/pdf');
            const cutoff = takeWipeCutoff();
            await putBlob('att_new', makeBlob('this session'), 'application/pdf');

            expect(await deleteFilesWrittenUpTo(cutoff)).toBe(true);

            expect(await listIds()).toEqual(['att_new']);
        } finally {
            now.mockRestore();
        }
    });

    it('reports a sweep it could not make', async () => {
        const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
            throw new DOMException('broken', 'UnknownError');
        });
        try {
            vi.resetModules();
            const fresh = await import('../mediaStore');
            expect(await fresh.deleteFilesWrittenUpTo(new Date().toISOString())).toBe(false);
        } finally {
            open.mockRestore();
        }
    });
});

describe('pruneOrphanedBlobs', () => {
    beforeEach(async () => {
        for (const id of await listIds()) {
            await deleteBlob(id);
        }
    });

    it('deletes blobs not present in the referenced set', async () => {
        await putBlob('kept', makeBlob('1'), 'audio/webm');
        await putBlob('orphan', makeBlob('2'), 'audio/webm');

        await pruneOrphanedBlobs(new Set(['kept']));

        expect((await listIds()).sort()).toEqual(['kept']);
    });

    it('leaves attachment and scan blobs alone: they are not recordings', async () => {
        await putBlob('att_a1', makeBlob('1'), 'application/pdf');
        await putBlob('scan_s1', makeBlob('2'), 'image/jpeg');
        await putBlob('orphan', makeBlob('3'), 'audio/webm');

        await pruneOrphanedBlobs(new Set());

        expect((await listIds()).sort()).toEqual(['att_a1', 'scan_s1']);
    });

    it('deletes nothing when every blob is referenced', async () => {
        await putBlob('a', makeBlob('1'), 'audio/webm');
        await putBlob('b', makeBlob('2'), 'audio/webm');

        await pruneOrphanedBlobs(new Set(['a', 'b']));

        expect((await listIds()).sort()).toEqual(['a', 'b']);
    });

    it('is a no-op on an empty store', async () => {
        await expect(pruneOrphanedBlobs(new Set())).resolves.toBeUndefined();
        expect(await listIds()).toEqual([]);
    });
});

describe('estimateUsage', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('returns usage and quota from navigator.storage.estimate', async () => {
        vi.stubGlobal('navigator', {
            storage: { estimate: vi.fn().mockResolvedValue({ usage: 1234, quota: 5678 }) },
        });
        expect(await estimateUsage()).toEqual({ usage: 1234, quota: 5678 });
    });

    it('falls back to zeros for missing fields', async () => {
        vi.stubGlobal('navigator', {
            storage: { estimate: vi.fn().mockResolvedValue({}) },
        });
        expect(await estimateUsage()).toEqual({ usage: 0, quota: 0 });
    });

    it('falls back to zeros when navigator.storage is unsupported', async () => {
        vi.stubGlobal('navigator', {});
        expect(await estimateUsage()).toEqual({ usage: 0, quota: 0 });
    });

    it('falls back to zeros when estimate rejects', async () => {
        vi.stubGlobal('navigator', {
            storage: { estimate: vi.fn().mockRejectedValue(new Error('nope')) },
        });
        expect(await estimateUsage()).toEqual({ usage: 0, quota: 0 });
    });
});

describe('mediaStore where IndexedDB refuses Blob values (WebKit private mode)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.resetModules();
    });

    it('keeps the bytes as an ArrayBuffer and gives them back as a Blob', async () => {
        vi.resetModules();
        const store = await import('../mediaStore');
        const realPut = IDBObjectStore.prototype.put;
        const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
            this: IDBObjectStore,
            value: unknown,
            key?: IDBValidKey
        ) {
            if ((value as { blob?: unknown }).blob) {
                throw new DOMException('Error preparing Blob/File data to be stored in object store', 'UnknownError');
            }
            return realPut.call(this, value, key);
        });

        await store.putBlob('wk1', new Blob(['private bytes'], { type: 'text/plain' }), 'text/plain');
        const record = await store.getBlob('wk1');
        expect(record?.blob).toBeInstanceOf(Blob);
        expect(record?.blob.type).toBe('text/plain');
        expect(await record?.blob.text()).toBe('private bytes');
        expect((await store.listRecords()).find((r) => r.id === 'wk1')?.blob.size).toBe(13);

        put.mockClear();
        await store.putBlob('wk2', new Blob(['again']), 'text/plain');
        expect(put).toHaveBeenCalledTimes(1);
    });

    it('does not retry a refusal that is not about the Blob, such as a full quota', async () => {
        vi.resetModules();
        const store = await import('../mediaStore');
        vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
            throw new DOMException('full', 'QuotaExceededError');
        });
        await expect(store.putBlob('q1', new Blob(['x']), 'text/plain')).rejects.toMatchObject({
            name: 'QuotaExceededError',
        });
    });
});
