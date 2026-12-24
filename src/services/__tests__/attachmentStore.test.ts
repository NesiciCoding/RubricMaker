import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Attachment } from '../../types';
import * as media from '../mediaStore';
import { addToPendingQueue, clearLocalData, finishInterruptedDeviceWipe } from '../../store/storage';
import {
    putAttachmentBlob,
    getAttachmentBlob,
    readAttachmentBlob,
    deleteAttachmentBlobs,
    attachmentDeletionMark,
    clearAttachmentBlobs,
    pruneOrphanedAttachmentBlobs,
    storedAttachmentIds,
    hasInlineBytes,
    loadAttachmentBlob,
    downloadAttachmentFile,
    openAttachmentInNewTab,
} from '../attachmentStore';

vi.mock('../mediaStore', async () => (await import('../../test-utils/memoryMediaStore')).memoryMediaStore());

const db = vi.hoisted(() => ({
    connected: true,
    resolveAttachmentUrl: vi.fn(async (_id: string, path: string) => `https://signed.example/${path}`),
}));
vi.mock('../database/lazyDb', () => ({
    loadDb: async () => ({
        storageSync: {
            isConnected: () => db.connected,
            attachmentSync: { resolveAttachmentUrl: db.resolveAttachmentUrl },
        },
    }),
}));

const records = (media as unknown as { records: Map<string, media.MediaRecord> }).records;

function attachment(overrides: Partial<Attachment> = {}): Attachment {
    return {
        id: 'a1',
        name: 'essay.txt',
        mimeType: 'text/plain',
        dataUrl: '',
        size: 5,
        addedAt: '2026-01-01T00:00:00.000Z',
        ...overrides,
    };
}

const inlineHello = 'data:text/plain;base64,' + btoa('hello');

beforeEach(() => {
    records.clear();
    db.connected = true;
    db.resolveAttachmentUrl.mockClear();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('attachment blob store', () => {
    it('round-trips bytes under a prefix that keeps them apart from recordings', async () => {
        expect(await putAttachmentBlob('a1', new Blob(['hello'], { type: 'text/plain' }))).toBe(true);

        expect(await (await getAttachmentBlob('a1'))!.text()).toBe('hello');
        expect([...records.keys()]).toEqual(['att_a1']);
    });

    it('waits for a write still in flight before reading', async () => {
        const put = putAttachmentBlob('a1', new Blob(['late']));
        const read = getAttachmentBlob('a1');
        await put;
        expect(await (await read)!.text()).toBe('late');
    });

    it('tells a failed read apart from a file that was never stored, where IndexedDB exists', async () => {
        vi.stubGlobal('indexedDB', {});
        vi.spyOn(records, 'get').mockImplementationOnce(() => {
            throw new Error('read failed');
        });
        await expect(readAttachmentBlob('a1')).rejects.toThrow('read failed');
        expect(await readAttachmentBlob('a1')).toBeNull();

        vi.spyOn(records, 'get').mockImplementationOnce(() => {
            throw new Error('read failed');
        });
        expect(await getAttachmentBlob('a1')).toBeNull();
    });

    it('treats an unreadable store as empty when the browser has no IndexedDB', async () => {
        vi.stubGlobal('indexedDB', undefined);
        vi.spyOn(records, 'get').mockImplementationOnce(() => {
            throw new Error('IndexedDB unavailable');
        });
        expect(await readAttachmentBlob('a1')).toBeNull();
    });

    it('reports a failed write instead of throwing', async () => {
        vi.spyOn(media, 'putBlob').mockRejectedValueOnce(new Error('QuotaExceededError'));
        expect(await putAttachmentBlob('a1', new Blob(['x']))).toBe(false);
    });

    it('deletes the given attachments and, on a wipe, every attachment but nothing else', async () => {
        await putAttachmentBlob('a1', new Blob(['1']));
        await putAttachmentBlob('a2', new Blob(['2']));
        await putAttachmentBlob('a3', new Blob(['3']));
        await media.putBlob('recording-1', new Blob(['r']), 'audio/webm');

        const mark = attachmentDeletionMark('a1');
        await deleteAttachmentBlobs(['a1']);
        expect([...records.keys()].sort()).toEqual(['att_a2', 'att_a3', 'recording-1']);
        expect(attachmentDeletionMark('a1')).not.toBe(mark);

        await clearAttachmentBlobs();
        expect([...records.keys()]).toEqual(['recording-1']);
    });

    it('lists the ids of attachments whose bytes are on this device, from the keys alone', async () => {
        await putAttachmentBlob('a1', new Blob(['1']));
        await putAttachmentBlob('a2', new Blob(['2']));
        await media.putBlob('recording-1', new Blob(['r']), 'audio/webm');
        await media.putBlob('tpl_t1', new Blob(['t']), 'application/octet-stream');

        expect([...(await storedAttachmentIds())].sort()).toEqual(['a1', 'a2']);
    });

    it('lists no ids when IndexedDB is unavailable', async () => {
        vi.spyOn(media, 'listIds').mockRejectedValueOnce(new Error('no IndexedDB'));
        expect((await storedAttachmentIds()).size).toBe(0);
    });

    it('prunes only unreferenced attachment blobs older than the grace period', async () => {
        await putAttachmentBlob('kept', new Blob(['1']));
        await putAttachmentBlob('orphan', new Blob(['2']));
        await putAttachmentBlob('fresh-orphan', new Blob(['3']));
        await media.putBlob('recording-1', new Blob(['r']), 'audio/webm');
        const old = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        for (const key of ['att_kept', 'att_orphan', 'recording-1']) records.get(key)!.createdAt = old;

        await pruneOrphanedAttachmentBlobs(new Set(['kept']));

        expect([...records.keys()].sort()).toEqual(['att_fresh-orphan', 'att_kept', 'recording-1']);
    });

    it('keeps the bytes of an attachment waiting in the pending-sync queue', async () => {
        await putAttachmentBlob('queued', new Blob(['q']));
        await putAttachmentBlob('queued-meta', new Blob(['m']));
        records.get('att_queued')!.createdAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        records.get('att_queued-meta')!.createdAt = records.get('att_queued')!.createdAt;
        addToPendingQueue({
            entity: 'attachment',
            action: 'upsert',
            payload: attachment({ id: 'queued', dataUrl: '' }),
        });
        addToPendingQueue({
            entity: 'attachmentMeta',
            action: 'upsert',
            payload: attachment({ id: 'queued-meta', dataUrl: '' }),
        });

        await pruneOrphanedAttachmentBlobs(new Set());

        expect([...records.keys()].sort()).toEqual(['att_queued', 'att_queued-meta']);
        localStorage.clear();
    });

    it('keeps the bytes of an export template waiting in the pending-sync queue', async () => {
        const { putExportTemplateBlob, pruneOrphanedExportTemplateBlobs } = await import('../exportTemplateStore');
        await putExportTemplateBlob('t-queued', new Blob(['t']));
        await putExportTemplateBlob('t-orphan', new Blob(['o']));
        const old = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        for (const key of ['tpl_t-queued', 'tpl_t-orphan']) records.get(key)!.createdAt = old;
        addToPendingQueue({ entity: 'exportTemplate', action: 'upsert', payload: { id: 't-queued', dataUrl: '' } });

        await pruneOrphanedExportTemplateBlobs(new Set());

        expect([...records.keys()]).toEqual(['tpl_t-queued']);
        localStorage.clear();
    });

    it('keeps the latest of two overlapping writes of the same bytes, even when the earlier one is slower', async () => {
        const original = media.putBlob;
        let resumeFirst!: () => void;
        const firstPaused = new Promise<void>((r) => (resumeFirst = r));
        vi.spyOn(media, 'putBlob').mockImplementationOnce(async (...args) => {
            await firstPaused;
            return original(...args);
        });
        const first = putAttachmentBlob('same', new Blob(['first']));
        const second = putAttachmentBlob('same', new Blob(['second']));
        await new Promise((r) => setTimeout(r, 0));
        resumeFirst();

        expect(await Promise.all([first, second])).toEqual([true, true]);
        expect(await records.get('att_same')?.blob.text()).toBe('second');
    });

    it('waits for every overlapping write of the same bytes before deleting them, not only the latest', async () => {
        const original = media.putBlob;
        let resumeFirst!: () => void;
        const firstPaused = new Promise<void>((r) => (resumeFirst = r));
        vi.spyOn(media, 'putBlob').mockImplementationOnce(async (...args) => {
            await firstPaused;
            return original(...args);
        });
        const first = putAttachmentBlob('same', new Blob(['first']));
        const second = putAttachmentBlob('same', new Blob(['second']));

        const deleted = deleteAttachmentBlobs(['same']);
        await new Promise((r) => setTimeout(r, 0));
        resumeFirst();
        await Promise.all([first, second, deleted]);

        expect(records.has('att_same')).toBe(false);
    });

    it('reports the attachments whose bytes it could not delete', async () => {
        await putAttachmentBlob('a', new Blob(['a']));
        await putAttachmentBlob('b', new Blob(['b']));
        vi.spyOn(media, 'deleteBlob').mockRejectedValueOnce(new Error('blocked'));

        expect(await deleteAttachmentBlobs(['a', 'b'])).toEqual(['a']);
        expect(records.has('att_b')).toBe(false);
    });
});

describe('wiping the device on sign-out', () => {
    const marker = 'rm_device_wipe_pending';
    const stored = () => putAttachmentBlob('a1', new Blob(['previous account']));

    beforeEach(() => localStorage.clear());

    it('settles once the bytes are gone, and only then forgets the wipe', async () => {
        await stored();

        const wiped = clearLocalData();
        expect(localStorage.getItem(marker)).not.toBeNull();
        await wiped;

        expect(records.has('att_a1')).toBe(false);
        expect(localStorage.getItem(marker)).toBeNull();
    });

    it('keeps the marker while a second wipe started meanwhile is still clearing', async () => {
        const first = clearLocalData();
        let finishSecond!: () => void;
        const held = new Promise<void>((r) => (finishSecond = r));
        const realList = media.listRecords;
        let calls = 0;
        vi.spyOn(media, 'listRecords').mockImplementation(async () => {
            if (++calls === 2) await held;
            return realList();
        });
        const second = clearLocalData();

        await first;
        expect(localStorage.getItem(marker)).not.toBeNull();
        finishSecond();
        await second;
        expect(localStorage.getItem(marker)).toBeNull();
    });

    it('finishes on the next start a wipe that a closed tab cut short, sparing what this session saved', async () => {
        await stored();
        await new Promise((r) => setTimeout(r, 5));
        localStorage.setItem(marker, new Date().toISOString());
        await new Promise((r) => setTimeout(r, 5));
        await putAttachmentBlob('a2', new Blob(['saved just after start']));

        await finishInterruptedDeviceWipe();

        expect(records.has('att_a1')).toBe(false);
        expect(records.has('att_a2')).toBe(true);
        expect(localStorage.getItem(marker)).toBeNull();
    });

    it('keeps the marker when the files could not be swept, so the next start tries again', async () => {
        await stored();
        vi.spyOn(
            media as unknown as { deleteFilesWrittenBefore: () => Promise<boolean> },
            'deleteFilesWrittenBefore'
        ).mockResolvedValue(false);

        await clearLocalData();
        expect(localStorage.getItem(marker)).not.toBeNull();

        await finishInterruptedDeviceWipe();
        expect(localStorage.getItem(marker)).not.toBeNull();
    });

    it('leaves the device stores alone when no wipe was cut short', async () => {
        await stored();
        await finishInterruptedDeviceWipe();
        expect(records.has('att_a1')).toBe(true);
    });

    it('forgets a cut-short wipe instead of finishing it once there is work the cloud does not have', async () => {
        await stored();
        localStorage.setItem(marker, new Date().toISOString());
        addToPendingQueue({ entity: 'attachments', op: 'upsert', payload: { id: 'a1' } } as never);

        await finishInterruptedDeviceWipe();
        localStorage.removeItem('rm_pending_sync');
        localStorage.setItem('rm_local_mode', 'true');
        localStorage.setItem(marker, new Date().toISOString());
        await finishInterruptedDeviceWipe();

        expect(records.has('att_a1')).toBe(true);
        expect(localStorage.getItem(marker)).toBeNull();
    });
});

describe('loading an attachment', () => {
    it('knows whether a record still carries its bytes inline', () => {
        expect(hasInlineBytes(attachment({ dataUrl: inlineHello }))).toBe(true);
        expect(hasInlineBytes(attachment({ dataUrl: '' }))).toBe(false);
        expect(hasInlineBytes(attachment({ dataUrl: 'https://old.example/signed' }))).toBe(false);
    });

    it('reads inline bytes without touching the store or the network', async () => {
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);

        expect(await (await loadAttachmentBlob(attachment({ dataUrl: inlineHello })))!.text()).toBe('hello');
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('prefers the bytes stored on this device', async () => {
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        await putAttachmentBlob('a1', new Blob(['local'], { type: 'text/plain' }));

        const blob = await loadAttachmentBlob(attachment({ storagePath: 'u/a1' }));

        expect(await blob!.text()).toBe('local');
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('downloads a cloud file once and keeps it on the device for offline use', async () => {
        const fetchSpy = vi.fn(async () => new Response('cloud', { headers: { 'content-type': 'text/plain' } }));
        vi.stubGlobal('fetch', fetchSpy);

        const blob = await loadAttachmentBlob(attachment({ storagePath: 'u/a1' }));

        expect(await blob!.text()).toBe('cloud');
        expect(db.resolveAttachmentUrl).toHaveBeenCalledWith('a1', 'u/a1');
        expect(fetchSpy).toHaveBeenCalledWith('https://signed.example/u/a1');
        expect(await (await getAttachmentBlob('a1'))!.text()).toBe('cloud');
    });

    it('does not keep a download that finishes after the local data was wiped', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                clearLocalData();
                return new Response('previous account');
            })
        );

        expect(await (await loadAttachmentBlob(attachment({ storagePath: 'u/a1' })))!.text()).toBe('previous account');
        await new Promise((r) => setTimeout(r, 0));
        expect(records.has('att_a1')).toBe(false);
    });

    it('falls back to a signed URL cached by an older version', async () => {
        const fetchSpy = vi.fn(async () => new Response('legacy'));
        vi.stubGlobal('fetch', fetchSpy);

        const blob = await loadAttachmentBlob(attachment({ dataUrl: 'https://old.example/signed' }));

        expect(await blob!.text()).toBe('legacy');
        expect(fetchSpy).toHaveBeenCalledWith('https://old.example/signed');
    });

    it('returns null when the file is neither on the device nor reachable', async () => {
        db.connected = false;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('', { status: 404 }))
        );

        expect(await loadAttachmentBlob(attachment({ storagePath: 'u/a1' }))).toBeNull();
        expect(await loadAttachmentBlob(attachment({ dataUrl: 'https://gone.example/x' }))).toBeNull();
    });
});

describe('saving and opening an attachment', () => {
    beforeEach(() => {
        vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }));
    });

    it('downloads through a short-lived object URL under the attachment name', async () => {
        await putAttachmentBlob('a1', new Blob(['local']));
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        expect(await downloadAttachmentFile(attachment({ name: 'essay.txt' }))).toBe(true);

        expect(click).toHaveBeenCalledTimes(1);
        const anchor = click.mock.contexts[0] as HTMLAnchorElement;
        expect(anchor.download).toBe('essay.txt');
        expect(anchor.href).toBe('blob:x');
    });

    function fakeTab() {
        return { opener: window as unknown, location: { href: '' }, close: vi.fn() };
    }

    it('opens an image in a tab reserved before the bytes load, cut off from this page', async () => {
        await putAttachmentBlob('a1', new Blob(['local'], { type: 'image/svg+xml' }));
        const tab = fakeTab();
        const open = vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);

        expect(await openAttachmentInNewTab(attachment({ mimeType: 'image/png' }))).toBe(true);

        expect(open).toHaveBeenCalledWith('', '_blank');
        expect(tab.opener).toBeNull();
        expect(tab.location.href).toBe('blob:x');
        const shown = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
        expect(shown.type).toBe('image/png');
    });

    it.each(['image/svg+xml', 'text/html', 'text/plain', 'image/png+xml', 'video/x+xml', 'image/pngx', 'image/png; x'])(
        'saves a %s file instead of opening it as a page',
        async (mimeType) => {
            await putAttachmentBlob('a1', new Blob(['<svg/>']));
            const open = vi.spyOn(window, 'open');
            const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

            expect(await openAttachmentInNewTab(attachment({ mimeType }))).toBe(true);

            expect(open).not.toHaveBeenCalled();
            expect(click).toHaveBeenCalledTimes(1);
        }
    );

    it('saves the file when the browser blocks the tab', async () => {
        await putAttachmentBlob('a1', new Blob(['local']));
        vi.spyOn(window, 'open').mockImplementation(() => null);
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        expect(await openAttachmentInNewTab(attachment({ mimeType: 'image/png' }))).toBe(true);
        expect(click).toHaveBeenCalledTimes(1);
    });

    it('reports a file it cannot reach and closes the tab it reserved', async () => {
        db.connected = false;
        const tab = fakeTab();
        vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);

        expect(await downloadAttachmentFile(attachment())).toBe(false);
        expect(await openAttachmentInNewTab(attachment({ mimeType: 'image/png' }))).toBe(false);
        expect(tab.close).toHaveBeenCalled();
    });
});
