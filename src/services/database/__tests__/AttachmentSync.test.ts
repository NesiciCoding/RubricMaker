import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AttachmentSync } from '../AttachmentSync';
import type { SupabaseAdapter } from '../SupabaseAdapter';
import type { Attachment, ExportTemplate } from '../../../types';
import { putAttachmentBlob, deleteAttachmentBlobs } from '../../attachmentStore';
import { putExportTemplateBlob, deleteExportTemplateBlobs } from '../../exportTemplateStore';

vi.mock('../../mediaStore', async () => (await import('../../../test-utils/memoryMediaStore')).memoryMediaStore());

beforeEach(() => {
    sessionStorage.clear();
});

function makeRows(count: number, prefix = 'a') {
    return Array.from({ length: count }, (_, i) => ({
        id: `${prefix}${i}`,
        name: `file${i}`,
        mimeType: 'text/plain',
        size: 1,
        addedAt: '2026-01-01T00:00:00.000Z',
        storagePath: `path/${i}`,
    }));
}

describe('AttachmentSync.hydrateAttachments', () => {
    it('returns metadata only, in order, without asking for a signed URL per file', async () => {
        const rows = makeRows(20);
        const getAttachmentSignedUrl = vi.fn();
        const adapter = {
            fetchAttachments: vi.fn().mockResolvedValue(rows),
            getAttachmentSignedUrl,
        } as unknown as SupabaseAdapter;

        const result = await new AttachmentSync(adapter).hydrateAttachments();

        expect(result.map((r) => r.id)).toEqual(rows.map((r) => r.id));
        expect(result.map((r) => r.storagePath)).toEqual(rows.map((r) => r.storagePath));
        expect(result.every((r) => r.dataUrl === '')).toBe(true);
        expect(getAttachmentSignedUrl).not.toHaveBeenCalled();
    });

    it('keeps a saved corrected copy and its timestamp unchanged', async () => {
        const row = {
            ...makeRows(1)[0],
            correctedHtml: '<p>Corrected essay</p>',
            correctedAt: '2026-02-01T09:00:00.000Z',
        };
        const adapter = { fetchAttachments: vi.fn().mockResolvedValue([row]) } as unknown as SupabaseAdapter;

        const [attachment] = await new AttachmentSync(adapter).hydrateAttachments();

        expect(attachment.correctedHtml).toBe('<p>Corrected essay</p>');
        expect(attachment.correctedAt).toBe('2026-02-01T09:00:00.000Z');
    });
});

describe('AttachmentSync.updateAttachmentMeta', () => {
    it('updates the stored document without re-uploading the original file', async () => {
        const updateAttachmentMeta = vi.fn().mockResolvedValue({ success: true });
        const uploadAttachmentFile = vi.fn();
        const adapter = { updateAttachmentMeta, uploadAttachmentFile } as unknown as SupabaseAdapter;
        const attachment: Attachment = {
            id: 'a1',
            name: 'Essay.html',
            mimeType: 'text/html',
            dataUrl: 'data:text/html;base64,PGgxPk9yaWdpbmFsPC9oMT4=',
            size: 20,
            studentId: 's1',
            addedAt: '2026-01-01T00:00:00.000Z',
            correctedHtml: '<p>Corrected</p>',
            correctedAt: '2026-01-02T00:00:00.000Z',
        };

        const result = await new AttachmentSync(adapter).updateAttachmentMeta(attachment);

        expect(result).toEqual({ success: true });
        expect(uploadAttachmentFile).not.toHaveBeenCalled();
        expect(updateAttachmentMeta).toHaveBeenCalledWith(expect.not.objectContaining({ dataUrl: expect.anything() }));
        expect(updateAttachmentMeta).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'a1', correctedHtml: '<p>Corrected</p>' })
        );
    });
});

describe('AttachmentSync push guards', () => {
    const att = {
        id: 'a1',
        name: 'file',
        mimeType: 'text/plain',
        size: 1,
        addedAt: '2026-01-01T00:00:00.000Z',
        dataUrl: 'data:text/plain;base64,' + btoa('hello'),
    } as Attachment;
    const adapter = () =>
        ({
            uploadAttachmentFile: vi.fn(async () => 'user1/a1'),
            upsertAttachment: vi.fn(async () => ({ success: true })),
            uploadExportTemplateFile: vi.fn(async () => 'user1/t1'),
            upsertExportTemplate: vi.fn(async () => ({ success: true })),
        }) as unknown as SupabaseAdapter;

    it('writes no metadata row if the account changed while the file was uploading', async () => {
        const a = adapter();
        let calls = 0;
        // Checked before reading the file, again right before the upload, and after it.
        const guard = () => {
            if (++calls === 3) throw new Error('account changed');
        };
        await expect(new AttachmentSync(a).pushAttachment(att, guard)).rejects.toThrow('account changed');
        expect(a.uploadAttachmentFile).toHaveBeenCalledTimes(1);
        expect(a.upsertAttachment).not.toHaveBeenCalled();
    });

    it('uploads nothing if the account is already different', async () => {
        const a = adapter();
        await expect(
            new AttachmentSync(a).pushAttachment(att, () => {
                throw new Error('account changed');
            })
        ).rejects.toThrow();
        expect(a.uploadAttachmentFile).not.toHaveBeenCalled();
    });

    it('guards export templates the same way', async () => {
        const a = adapter();
        let calls = 0;
        const tpl = { id: 't1', name: 't', size: 1, addedAt: 'x', levelHeaders: [], dataUrl: att.dataUrl } as never;
        await expect(
            new AttachmentSync(a).pushExportTemplate(tpl, () => {
                if (++calls === 2) throw new Error('account changed');
            })
        ).rejects.toThrow('account changed');
        expect(a.upsertExportTemplate).not.toHaveBeenCalled();
    });

    it('still pushes normally when the guard allows it, and when none is given', async () => {
        const a = adapter();
        await new AttachmentSync(a).pushAttachment(att, () => {});
        await new AttachmentSync(a).pushAttachment(att);
        expect(a.upsertAttachment).toHaveBeenCalledTimes(2);
    });
});

describe('AttachmentSync uploads from the device blob store', () => {
    const stored: Attachment = {
        id: 'dev1',
        name: 'essay.pdf',
        mimeType: 'application/pdf',
        size: 3,
        addedAt: '2026-01-01T00:00:00.000Z',
        dataUrl: '',
    };
    const adapter = () =>
        ({
            uploadAttachmentFile: vi.fn(async () => 'user1/dev1'),
            upsertAttachment: vi.fn(async () => ({ success: true })),
        }) as unknown as SupabaseAdapter & {
            uploadAttachmentFile: ReturnType<typeof vi.fn>;
            upsertAttachment: ReturnType<typeof vi.fn>;
        };

    beforeEach(async () => {
        await deleteAttachmentBlobs(['dev1']);
    });

    it('uploads the stored bytes of a record that carries none and records the storage path', async () => {
        await putAttachmentBlob('dev1', new Blob(['PDF'], { type: 'application/pdf' }));
        const a = adapter();

        await new AttachmentSync(a).pushAttachment(stored);

        expect(a.uploadAttachmentFile).toHaveBeenCalledWith('dev1', expect.any(Blob), 'application/pdf');
        expect(await (a.uploadAttachmentFile.mock.calls[0][1] as Blob).text()).toBe('PDF');
        expect(a.upsertAttachment).toHaveBeenCalledWith(
            expect.not.objectContaining({ dataUrl: expect.anything() }),
            'user1/dev1'
        );
    });

    it('does not re-upload a file the cloud already holds', async () => {
        await putAttachmentBlob('dev1', new Blob(['PDF'], { type: 'application/pdf' }));
        const a = adapter();

        await new AttachmentSync(a).pushAttachment({ ...stored, storagePath: 'user1/dev1' });

        expect(a.uploadAttachmentFile).not.toHaveBeenCalled();
        expect(a.upsertAttachment).toHaveBeenCalledWith(expect.objectContaining({ id: 'dev1' }), undefined);
    });

    it('writes only the metadata row when the bytes are nowhere on this device', async () => {
        const a = adapter();

        await new AttachmentSync(a).pushAttachment(stored);

        expect(a.uploadAttachmentFile).not.toHaveBeenCalled();
        expect(a.upsertAttachment).toHaveBeenCalledWith(expect.objectContaining({ id: 'dev1' }), undefined);
    });

    it('marks a record whose file is nowhere as lost, and says so once', async () => {
        const a = adapter();
        const sync = new AttachmentSync(a);
        const lost = vi.fn();
        sync.onAttachmentFileLost(lost);

        await sync.pushAttachment(stored);
        await sync.pushAttachment({ ...stored, fileLost: true });

        expect(a.upsertAttachment).toHaveBeenNthCalledWith(1, expect.objectContaining({ fileLost: true }), undefined);
        expect(a.upsertAttachment).toHaveBeenNthCalledWith(2, expect.objectContaining({ fileLost: true }), undefined);
        expect(lost).toHaveBeenCalledTimes(1);
        expect(lost).toHaveBeenCalledWith('dev1');
    });

    it('does not mark a file as lost when the cloud holds it or its upload merely failed', async () => {
        const a = adapter();
        a.uploadAttachmentFile.mockResolvedValue(null);
        const sync = new AttachmentSync(a);
        const lost = vi.fn();
        sync.onAttachmentFileLost(lost);

        await sync.pushAttachment({ ...stored, storagePath: 'user1/dev1' });
        await putAttachmentBlob('dev1', new Blob(['PDF'], { type: 'application/pdf' }));
        await sync.pushAttachment(stored);

        for (const [meta] of a.upsertAttachment.mock.calls) expect(meta).not.toHaveProperty('fileLost');
        expect(lost).not.toHaveBeenCalled();
    });

    it('re-checks the account after reading the file and before uploading it', async () => {
        await putAttachmentBlob('dev1', new Blob(['PDF'], { type: 'application/pdf' }));
        const a = adapter();
        let calls = 0;

        await expect(
            new AttachmentSync(a).pushAttachment(stored, () => {
                if (++calls === 2) throw new Error('account changed');
            })
        ).rejects.toThrow('account changed');
        expect(a.uploadAttachmentFile).not.toHaveBeenCalled();
    });
});

describe('AttachmentSync export templates and the device blob store', () => {
    const stored: ExportTemplate = {
        id: 'tpl1',
        name: 'House style',
        kind: 'style',
        dataUrl: '',
        levelHeaders: [],
        size: 3,
        addedAt: '2026-01-01T00:00:00.000Z',
    };
    const adapter = () =>
        ({
            uploadExportTemplateFile: vi.fn(async () => 'user1/tpl1'),
            upsertExportTemplate: vi.fn(async () => ({ success: true })),
        }) as unknown as SupabaseAdapter & {
            uploadExportTemplateFile: ReturnType<typeof vi.fn>;
            upsertExportTemplate: ReturnType<typeof vi.fn>;
        };

    beforeEach(async () => {
        await deleteExportTemplateBlobs(['tpl1']);
    });

    it('hydrates metadata only, without asking for a signed URL per template', async () => {
        const getExportTemplateSignedUrl = vi.fn();
        const a = {
            fetchExportTemplates: vi.fn().mockResolvedValue([{ ...stored, storagePath: 'user1/tpl1' }]),
            getExportTemplateSignedUrl,
        } as unknown as SupabaseAdapter;

        const [tpl] = await new AttachmentSync(a).hydrateExportTemplates();

        expect(tpl).toEqual({ ...stored, storagePath: 'user1/tpl1', dataUrl: '' });
        expect(getExportTemplateSignedUrl).not.toHaveBeenCalled();
    });

    it('uploads the stored .docx of a template that carries none', async () => {
        await putExportTemplateBlob('tpl1', new Blob(['DOCX']));
        const a = adapter();

        await new AttachmentSync(a).pushExportTemplate(stored);

        expect(await (a.uploadExportTemplateFile.mock.calls[0][1] as Blob).text()).toBe('DOCX');
        expect(a.upsertExportTemplate).toHaveBeenCalledWith(
            expect.not.objectContaining({ dataUrl: expect.anything() }),
            'user1/tpl1'
        );
    });

    it('does not re-upload a template the cloud already holds, nor one with no bytes on this device', async () => {
        await putExportTemplateBlob('tpl1', new Blob(['DOCX']));
        const a = adapter();
        await new AttachmentSync(a).pushExportTemplate({ ...stored, storagePath: 'user1/tpl1' });
        await deleteExportTemplateBlobs(['tpl1']);
        await new AttachmentSync(a).pushExportTemplate(stored);

        expect(a.uploadExportTemplateFile).not.toHaveBeenCalled();
        expect(a.upsertExportTemplate).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: 'tpl1' }), undefined);
        expect(a.upsertExportTemplate).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'tpl1' }), undefined);
    });
});

describe('AttachmentSync.resolveAttachmentUrls', () => {
    function signer() {
        return vi.fn(async (paths: string[]) => new Map(paths.map((p) => [p, `https://signed/${p}`])));
    }

    it('signs uncached paths in batches of a hundred and caches each URL for the session', async () => {
        const getAttachmentSignedUrls = signer();
        const sync = new AttachmentSync({
            getAttachmentSignedUrls,
            getCurrentUserId: () => 'teacher-1',
        } as unknown as SupabaseAdapter);
        const items = makeRows(150);

        const urls = await sync.resolveAttachmentUrls(items);

        expect(getAttachmentSignedUrls).toHaveBeenCalledTimes(2);
        expect(getAttachmentSignedUrls.mock.calls.map(([paths]) => paths.length)).toEqual([100, 50]);
        expect(urls.get('a0')).toBe('https://signed/path/0');
        expect(urls.size).toBe(150);

        getAttachmentSignedUrls.mockClear();
        const again = await sync.resolveAttachmentUrls(items.slice(0, 3));
        expect(getAttachmentSignedUrls).not.toHaveBeenCalled();
        expect(again.get('a2')).toBe('https://signed/path/2');
    });

    it('shares the session cache with resolveAttachmentUrl', async () => {
        const getAttachmentSignedUrl = vi.fn(async (path: string) => `https://single/${path}`);
        const getAttachmentSignedUrls = signer();
        const sync = new AttachmentSync({
            getAttachmentSignedUrl,
            getAttachmentSignedUrls,
            getCurrentUserId: () => 'teacher-1',
        } as unknown as SupabaseAdapter);
        await sync.resolveAttachmentUrl('a0', 'path/0');

        const urls = await sync.resolveAttachmentUrls(makeRows(2));

        expect(urls.get('a0')).toBe('https://single/path/0');
        expect(getAttachmentSignedUrls).toHaveBeenCalledWith(['path/1']);
    });

    it('signs and caches nothing more once told to stop', async () => {
        let stop = false;
        const getAttachmentSignedUrls = vi.fn(async (paths: string[]) => {
            stop = true;
            return new Map(paths.map((p) => [p, `https://signed/${p}`]));
        });
        const sync = new AttachmentSync({
            getAttachmentSignedUrls,
            getCurrentUserId: () => 'teacher-1',
        } as unknown as SupabaseAdapter);

        const urls = await sync.resolveAttachmentUrls(makeRows(150), { shouldStop: () => stop });

        expect(getAttachmentSignedUrls).toHaveBeenCalledTimes(1);
        expect(urls.size).toBe(0);
        expect(Object.keys(sessionStorage).filter((k) => k.startsWith('rm_signed_url_'))).toEqual([]);
    });

    it('serves a cached URL only to the account whose request signed it, even when that request finished late', async () => {
        let user: string | null = 'teacher-1';
        let finish: (url: string) => void = () => {};
        const getAttachmentSignedUrl = vi.fn(() => new Promise<string>((resolve) => (finish = resolve)));
        const getAttachmentSignedUrls = signer();
        const sync = new AttachmentSync({
            getAttachmentSignedUrl,
            getAttachmentSignedUrls,
            getCurrentUserId: () => user,
        } as unknown as SupabaseAdapter);

        const pending = sync.resolveAttachmentUrl('a0', 'path/0');
        user = 'teacher-2';
        finish('https://old-account/path/0');
        await pending;
        const urls = await sync.resolveAttachmentUrls(makeRows(1));

        expect(urls.get('a0')).toBe('https://signed/path/0');
        expect(getAttachmentSignedUrls).toHaveBeenCalledWith(['path/0']);
    });

    it('skips records without a storage path and paths the server did not sign', async () => {
        const getAttachmentSignedUrls = vi.fn(async () => new Map([['path/0', 'https://signed/path/0']]));
        const sync = new AttachmentSync({
            getAttachmentSignedUrls,
            getCurrentUserId: () => 'teacher-1',
        } as unknown as SupabaseAdapter);

        const urls = await sync.resolveAttachmentUrls([...makeRows(2), { id: 'local', storagePath: undefined }]);

        expect(getAttachmentSignedUrls).toHaveBeenCalledWith(['path/0', 'path/1']);
        expect([...urls.keys()]).toEqual(['a0']);
    });
});
