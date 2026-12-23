import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { Attachment } from '../../types';
import { useMoveAttachmentBytes, useMoveExportTemplateBytes } from '../useMoveAttachmentBytes';
import { useAttachmentDataUrl } from '../useAttachmentDataUrl';
import { clearLocalData } from '../../store/storage';

const store = vi.hoisted(() => ({
    marks: new Map<string, number>(),
    putAttachmentBlob: vi.fn(async (_id: string, _blob: Blob) => true),
    deleteAttachmentBlobs: vi.fn(async (_ids: string[]) => []),
    putExportTemplateBlob: vi.fn(async (_id: string, _blob: Blob) => true),
    loadAttachmentDataUrl: vi.fn(async (_a: Attachment): Promise<string | null> => 'data:text/plain;base64,aGk='),
}));
vi.mock('../../services/attachmentStore', () => ({
    hasInlineBytes: (a: Attachment) => a.dataUrl.startsWith('data:'),
    attachmentDeletionMark: (id: string) => store.marks.get(id) ?? 0,
    putAttachmentBlob: store.putAttachmentBlob,
    deleteAttachmentBlobs: store.deleteAttachmentBlobs,
    loadAttachmentDataUrl: store.loadAttachmentDataUrl,
}));
vi.mock('../../services/exportTemplateStore', () => ({
    putExportTemplateBlob: store.putExportTemplateBlob,
    deleteExportTemplateBlobs: vi.fn(async () => []),
    exportTemplateDeletionMark: () => 0,
}));

const att = (id: string, dataUrl: string): Attachment => ({
    id,
    name: `${id}.txt`,
    mimeType: 'text/plain',
    dataUrl,
    size: 2,
    addedAt: '2026-01-01T00:00:00.000Z',
});
const INLINE = 'data:text/plain;base64,aGk=';

beforeEach(() => {
    store.marks.clear();
    store.putAttachmentBlob.mockReset().mockResolvedValue(true);
    store.deleteAttachmentBlobs.mockClear();
    store.putExportTemplateBlob.mockReset().mockResolvedValue(true);
    store.loadAttachmentDataUrl.mockReset().mockResolvedValue(INLINE);
});

describe('useMoveAttachmentBytes', () => {
    it('moves inline bytes to the device store and reports which records may drop them', async () => {
        const dispatch = vi.fn();
        renderHook(() => useMoveAttachmentBytes([att('a1', INLINE), att('a2', ''), att('a3', INLINE)], dispatch));

        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith({
                type: 'ATTACHMENT_BYTES_STORED',
                moved: [
                    { id: 'a1', dataUrl: INLINE },
                    { id: 'a3', dataUrl: INLINE },
                ],
            })
        );
        expect(store.putAttachmentBlob).toHaveBeenCalledTimes(2);
        expect(await (store.putAttachmentBlob.mock.calls[0][1] as Blob).text()).toBe('hi');
    });

    it('keeps the bytes inline when the store refuses them, and does not retry every render', async () => {
        store.putAttachmentBlob.mockResolvedValue(false);
        const dispatch = vi.fn();
        const attachments = [att('a1', INLINE)];
        const { rerender } = renderHook(({ list }) => useMoveAttachmentBytes(list, dispatch), {
            initialProps: { list: attachments },
        });
        await waitFor(() => expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1));

        rerender({ list: [...attachments] });

        await Promise.resolve();
        expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1);
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('skips an attachment deleted while an earlier write was still pending', async () => {
        let release!: (stored: boolean) => void;
        store.putAttachmentBlob.mockImplementationOnce(() => new Promise<boolean>((r) => (release = r)));
        const dispatch = vi.fn();
        const { rerender } = renderHook(({ list }) => useMoveAttachmentBytes(list, dispatch), {
            initialProps: { list: [att('a1', INLINE), att('a2', INLINE)] },
        });
        await waitFor(() => expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1));

        rerender({ list: [att('a1', INLINE)] });
        release(true);

        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith({
                type: 'ATTACHMENT_BYTES_STORED',
                moved: [{ id: 'a1', dataUrl: INLINE }],
            })
        );
        expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1);
    });

    it('skips an attachment whose bytes were deleted before the hook saw the new list', async () => {
        let release!: (stored: boolean) => void;
        store.putAttachmentBlob.mockImplementationOnce(() => new Promise<boolean>((r) => (release = r)));
        const dispatch = vi.fn();
        renderHook(() => useMoveAttachmentBytes([att('a1', INLINE), att('a2', INLINE)], dispatch));
        await waitFor(() => expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1));

        store.marks.set('a2', 1);
        release(true);

        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith({
                type: 'ATTACHMENT_BYTES_STORED',
                moved: [{ id: 'a1', dataUrl: INLINE }],
            })
        );
        expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1);
    });

    it('moves bytes that replaced ones still being written, such as a restore under the same id', async () => {
        let release!: (stored: boolean) => void;
        store.putAttachmentBlob.mockImplementationOnce(() => new Promise<boolean>((r) => (release = r)));
        const dispatch = vi.fn();
        const RESTORED = 'data:text/plain;base64,Qg==';
        const { rerender } = renderHook(({ list }) => useMoveAttachmentBytes(list, dispatch), {
            initialProps: { list: [att('a1', INLINE)] },
        });
        await waitFor(() => expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1));

        rerender({ list: [att('a1', RESTORED)] });

        await waitFor(() => expect(store.putAttachmentBlob).toHaveBeenCalledTimes(2));
        expect(await (store.putAttachmentBlob.mock.calls[1][1] as Blob).text()).toBe('B');
        release(true);
        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith({
                type: 'ATTACHMENT_BYTES_STORED',
                moved: [{ id: 'a1', dataUrl: RESTORED }],
            })
        );
    });

    it('does not put old bytes over newer ones when an earlier batch resumes after a restore', async () => {
        const stored = new Map<string, string>();
        let releaseX!: () => void;
        const xPaused = new Promise<void>((r) => (releaseX = r));
        store.putAttachmentBlob.mockImplementation(async (id: string, blob: Blob) => {
            if (id === 'x') await xPaused;
            stored.set(id, await blob.text());
            return true;
        });
        const dispatch = vi.fn();
        const RESTORED = 'data:text/plain;base64,Qg==';
        const { rerender } = renderHook(({ list }) => useMoveAttachmentBytes(list, dispatch), {
            initialProps: { list: [att('x', INLINE), att('a1', INLINE)] },
        });
        await waitFor(() => expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1));

        rerender({ list: [att('x', INLINE), att('a1', RESTORED)] });
        await waitFor(() => expect(stored.get('a1')).toBe('B'));
        releaseX();

        await waitFor(() => expect(stored.get('x')).toBe('hi'));
        await new Promise((r) => setTimeout(r, 0));
        expect(stored.get('a1')).toBe('B');
    });

    it('deletes bytes whose write outlived a local data wipe, and keeps the record inline', async () => {
        let release!: (stored: boolean) => void;
        store.putAttachmentBlob.mockImplementationOnce(() => new Promise<boolean>((r) => (release = r)));
        const dispatch = vi.fn();
        renderHook(() => useMoveAttachmentBytes([att('a1', INLINE)], dispatch));
        await waitFor(() => expect(store.putAttachmentBlob).toHaveBeenCalledTimes(1));

        clearLocalData();
        release(true);

        await waitFor(() => expect(store.deleteAttachmentBlobs).toHaveBeenCalledWith(['a1']));
        expect(dispatch).not.toHaveBeenCalled();
    });
});

describe('useMoveExportTemplateBytes', () => {
    it('moves an inline .docx to the template store, not the attachment one', async () => {
        const dispatch = vi.fn();
        const tpl = { id: 't1', name: 'Style', dataUrl: INLINE, levelHeaders: [], size: 2, addedAt: 'x' };
        renderHook(() => useMoveExportTemplateBytes([tpl, { ...tpl, id: 't2', dataUrl: '' }], dispatch));

        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith({
                type: 'EXPORT_TEMPLATE_BYTES_STORED',
                moved: [{ id: 't1', dataUrl: INLINE }],
            })
        );
        expect(store.putExportTemplateBlob).toHaveBeenCalledTimes(1);
        expect(store.putAttachmentBlob).not.toHaveBeenCalled();
    });
});

describe('useAttachmentDataUrl', () => {
    it('serves inline bytes at once', () => {
        const { result } = renderHook(() => useAttachmentDataUrl(att('a1', INLINE)));
        expect(result.current).toEqual({ status: 'ready', dataUrl: INLINE });
        expect(store.loadAttachmentDataUrl).not.toHaveBeenCalled();
    });

    it('loads stored bytes, and says so when they cannot be had', async () => {
        const { result, rerender } = renderHook(({ a }) => useAttachmentDataUrl(a), {
            initialProps: { a: att('a1', '') },
        });
        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current).toEqual({ status: 'ready', dataUrl: INLINE }));

        store.loadAttachmentDataUrl.mockResolvedValue(null);
        rerender({ a: att('a2', '') });
        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current.status).toBe('unavailable'));
    });
});
