import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Attachment } from '../../types';
import * as media from '../mediaStore';
import {
    putAttachmentBlob,
    getAttachmentBlob,
    deleteAttachmentBlobs,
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

    it('reports a failed write instead of throwing', async () => {
        vi.spyOn(media, 'putBlob').mockRejectedValueOnce(new Error('QuotaExceededError'));
        expect(await putAttachmentBlob('a1', new Blob(['x']))).toBe(false);
    });

    it('deletes the given attachments and, on a wipe, every attachment but nothing else', async () => {
        await putAttachmentBlob('a1', new Blob(['1']));
        await putAttachmentBlob('a2', new Blob(['2']));
        await putAttachmentBlob('a3', new Blob(['3']));
        await media.putBlob('recording-1', new Blob(['r']), 'audio/webm');

        await deleteAttachmentBlobs(['a1']);
        expect([...records.keys()].sort()).toEqual(['att_a2', 'att_a3', 'recording-1']);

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

    it('opens the file in a new tab', async () => {
        await putAttachmentBlob('a1', new Blob(['local']));
        const open = vi.spyOn(window, 'open').mockImplementation(() => null);

        expect(await openAttachmentInNewTab(attachment())).toBe(true);
        expect(open).toHaveBeenCalledWith('blob:x', '_blank', 'noopener,noreferrer');
    });

    it('reports a file it cannot reach', async () => {
        db.connected = false;
        expect(await downloadAttachmentFile(attachment())).toBe(false);
        expect(await openAttachmentInNewTab(attachment())).toBe(false);
    });
});
