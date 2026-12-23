import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Attachment } from '../../types';
import * as media from '../mediaStore';
import { putAttachmentBlob, getAttachmentBlob, deleteAttachmentBlobs } from '../attachmentStore';
import { planPrefetch, prefetchAttachments, PREFETCH_CAP_BYTES } from '../offlinePrefetch';

vi.mock('../mediaStore', async () => ({
    ...(await import('../../test-utils/memoryMediaStore')).memoryMediaStore(),
    estimateUsage: vi.fn(async () => ({ usage: 0, quota: 0 })),
}));

const persist = vi.hoisted(() => ({ askToKeepDeviceData: vi.fn(async () => 'persisted') }));
vi.mock('../persistentStorage', () => persist);

const db = vi.hoisted(() => ({
    connected: true,
    userId: 'teacher-1' as string | null,
    resolveAttachmentUrls: vi.fn(),
}));
vi.mock('../database/lazyDb', () => ({
    loadDb: async () => ({
        storageSync: {
            isConnected: () => db.connected,
            getCurrentUserId: () => db.userId,
            attachmentSync: { resolveAttachmentUrls: db.resolveAttachmentUrls },
        },
    }),
}));

const records = (media as unknown as { records: Map<string, media.MediaRecord> }).records;
const MB = 1024 * 1024;

function cloudFile(id: string, size = MB, overrides: Partial<Attachment> = {}): Attachment {
    return {
        id,
        name: `${id}.pdf`,
        mimeType: 'application/pdf',
        dataUrl: '',
        storagePath: `teacher-1/${id}`,
        size,
        addedAt: '2026-01-01T00:00:00.000Z',
        ...overrides,
    };
}

const fetchMock = vi.fn();

beforeEach(() => {
    records.clear();
    db.connected = true;
    db.userId = 'teacher-1';
    db.resolveAttachmentUrls.mockReset();
    db.resolveAttachmentUrls.mockImplementation(
        async (files: Attachment[]) => new Map(files.map((f) => [f.id, `https://signed.example/${f.id}`]))
    );
    persist.askToKeepDeviceData.mockClear();
    vi.mocked(media.estimateUsage).mockResolvedValue({ usage: 0, quota: 0 });
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) => new Response(`bytes of ${url}`));
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('planPrefetch', () => {
    it('counts only cloud files whose bytes are neither on this device nor inline', async () => {
        await putAttachmentBlob('stored', new Blob(['x']));
        const plan = await planPrefetch([
            cloudFile('missing', 2 * MB),
            cloudFile('stored'),
            cloudFile('inline', MB, { dataUrl: 'data:application/pdf;base64,AAAA' }),
            cloudFile('local-only', MB, { storagePath: undefined }),
        ]);

        expect(plan.files.map((f) => f.id)).toEqual(['missing']);
        expect(plan.bytes).toBe(2 * MB);
        expect(plan).toMatchObject({ overCap: 0, overCapBytes: 0 });
    });

    it('stops at the fixed cap, still taking smaller files that fit', async () => {
        const plan = await planPrefetch([
            cloudFile('big', PREFETCH_CAP_BYTES - 10 * MB),
            cloudFile('too-big', 20 * MB),
            cloudFile('small', 5 * MB),
        ]);

        expect(plan.files.map((f) => f.id)).toEqual(['big', 'small']);
        expect(plan.overCap).toBe(1);
        expect(plan.overCapBytes).toBe(20 * MB);
    });

    it('stays within half of the free space the browser reports', async () => {
        vi.mocked(media.estimateUsage).mockResolvedValue({ usage: 80 * MB, quota: 100 * MB });
        const plan = await planPrefetch([cloudFile('a', 6 * MB), cloudFile('b', 6 * MB)]);

        expect(plan.files.map((f) => f.id)).toEqual(['a']);
        expect(plan.overCap).toBe(1);
    });
});

describe('prefetchAttachments', () => {
    it('signs every file in one call, downloads them onto the device and reports progress', async () => {
        const files = [cloudFile('a'), cloudFile('b'), cloudFile('c'), cloudFile('d')];
        const progress: Array<[number, number]> = [];

        const result = await prefetchAttachments(files, { onProgress: (done, total) => progress.push([done, total]) });

        expect(result).toEqual({ kept: 4, failed: 0, stopped: false });
        expect(db.resolveAttachmentUrls).toHaveBeenCalledTimes(1);
        expect(db.resolveAttachmentUrls).toHaveBeenCalledWith(files);
        expect(fetchMock).toHaveBeenCalledTimes(4);
        expect(await (await getAttachmentBlob('c'))!.text()).toBe('bytes of https://signed.example/c');
        expect(progress.at(-1)).toEqual([4, 4]);
        expect(progress.map(([done]) => done)).toEqual([1, 2, 3, 4]);
        expect(persist.askToKeepDeviceData).toHaveBeenCalledTimes(1);
    });

    it('counts a file that was not signed or failed to download, and keeps the rest', async () => {
        db.resolveAttachmentUrls.mockResolvedValue(
            new Map([
                ['a', 'https://signed.example/a'],
                ['b', 'https://signed.example/b'],
            ])
        );
        fetchMock.mockImplementation(async (url: string) =>
            url.endsWith('/b') ? new Response('gone', { status: 404 }) : new Response('ok')
        );

        const result = await prefetchAttachments([cloudFile('a'), cloudFile('b'), cloudFile('unsigned')]);

        expect(result).toEqual({ kept: 1, failed: 2, stopped: false });
        expect(await getAttachmentBlob('a')).not.toBeNull();
        expect(await getAttachmentBlob('b')).toBeNull();
    });

    it('stops when cancelled', async () => {
        const controller = new AbortController();
        const files = Array.from({ length: 10 }, (_, i) => cloudFile(`f${i}`));

        const result = await prefetchAttachments(files, {
            signal: controller.signal,
            onProgress: (done) => {
                if (done === 1) controller.abort();
            },
        });

        expect(result.stopped).toBe(true);
        expect(result.kept).toBeLessThan(files.length);
        expect(fetchMock.mock.calls.length).toBeLessThan(files.length);
    });

    it("writes none of the old account's files once another account signs in", async () => {
        fetchMock.mockImplementation(async () => {
            db.userId = 'teacher-2';
            return new Response('ok');
        });

        const result = await prefetchAttachments([cloudFile('a'), cloudFile('b'), cloudFile('c'), cloudFile('d')]);

        expect(result.stopped).toBe(true);
        expect(result.kept).toBe(0);
        expect([...records.keys()]).toEqual([]);
        expect(persist.askToKeepDeviceData).not.toHaveBeenCalled();
    });

    it('does not keep a file deleted while it was downloading', async () => {
        fetchMock.mockImplementation(async () => {
            await deleteAttachmentBlobs(['a']);
            return new Response('ok');
        });

        const result = await prefetchAttachments([cloudFile('a')]);

        expect(result.kept).toBe(0);
        expect([...records.keys()]).toEqual([]);
    });

    it('downloads nothing while disconnected or when signing fails', async () => {
        db.connected = false;
        expect(await prefetchAttachments([cloudFile('a')])).toEqual({ kept: 0, failed: 1, stopped: false });

        db.connected = true;
        db.resolveAttachmentUrls.mockRejectedValue(new Error('network'));
        expect(await prefetchAttachments([cloudFile('a')])).toEqual({ kept: 0, failed: 1, stopped: false });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does nothing for no files', async () => {
        expect(await prefetchAttachments([])).toEqual({ kept: 0, failed: 0, stopped: false });
        expect(db.resolveAttachmentUrls).not.toHaveBeenCalled();
    });
});
