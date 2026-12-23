import { useEffect, useRef, type Dispatch } from 'react';
import type { Attachment, ExportTemplate } from '../types';
import { dataUrlToBlob } from '../utils/fileToDataUrl';
import {
    attachmentDeletionMark,
    deleteAttachmentBlobs,
    hasInlineBytes,
    putAttachmentBlob,
} from '../services/attachmentStore';
import {
    deleteExportTemplateBlobs,
    exportTemplateDeletionMark,
    putExportTemplateBlob,
} from '../services/exportTemplateStore';
import { localDataGeneration } from '../store/storage';

type BytesStored = {
    type: 'ATTACHMENT_BYTES_STORED' | 'EXPORT_TEMPLATE_BYTES_STORED';
    /** The inline value each record had when its bytes were stored: a record that has another by now keeps it. */
    moved: Array<{ id: string; dataUrl: string }>;
};

interface ByteStore {
    put: (id: string, blob: Blob) => Promise<boolean>;
    remove: (ids: string[]) => Promise<unknown>;
    deletionMark: (id: string) => number;
}

/**
 * Moves the bytes of any record still carrying them inline (just added, cached before this
 * existed, or restored from a backup) into the IndexedDB blob store, then drops them from the
 * record. The record keeps its bytes when the store can't take them (IndexedDB unavailable), so
 * nothing is lost; that record is not retried again this session.
 */
function useMoveInlineBytes(
    items: Array<{ id: string; dataUrl: string }>,
    { put, remove, deletionMark }: ByteStore,
    type: BytesStored['type'],
    dispatch: Dispatch<BytesStored>
): void {
    // By id and inline value: bytes that replace ones still being written (a restore) are moved too.
    const attempted = useRef(new Map<string, string>());
    const current = useRef(items);
    useEffect(() => {
        current.current = items;
        const inline = items.filter((a) => hasInlineBytes(a) && attempted.current.get(a.id) !== a.dataUrl);
        if (inline.length === 0) return;
        for (const a of inline) attempted.current.set(a.id, a.dataUrl);
        const generation = localDataGeneration();
        const marks = new Map(inline.map((a) => [a.id, deletionMark(a.id)]));
        void (async () => {
            const moved: BytesStored['moved'] = [];
            for (const a of inline) {
                // Deleted, replaced or wiped while an earlier write was pending: storing it now would leave a
                // blob nothing deletes, or put old bytes over new ones. The deletion mark catches a delete that
                // ran before this hook re-rendered.
                if (
                    generation !== localDataGeneration() ||
                    marks.get(a.id) !== deletionMark(a.id) ||
                    !current.current.some((live) => live.id === a.id && live.dataUrl === a.dataUrl)
                )
                    continue;
                const parsed = dataUrlToBlob(a.dataUrl);
                if (!parsed || !(await put(a.id, parsed.blob))) continue;
                // A wipe that ran during the write did not wait for it, so the bytes outlived it.
                if (generation !== localDataGeneration()) {
                    void remove([a.id]);
                    continue;
                }
                moved.push({ id: a.id, dataUrl: a.dataUrl });
            }
            if (moved.length > 0) dispatch({ type, moved });
            for (const { id, dataUrl } of moved) {
                if (attempted.current.get(id) === dataUrl) attempted.current.delete(id);
            }
        })();
    }, [items, put, remove, deletionMark, type, dispatch]);
}

const ATTACHMENT_BYTES: ByteStore = {
    put: putAttachmentBlob,
    remove: deleteAttachmentBlobs,
    deletionMark: attachmentDeletionMark,
};
const EXPORT_TEMPLATE_BYTES: ByteStore = {
    put: putExportTemplateBlob,
    remove: deleteExportTemplateBlobs,
    deletionMark: exportTemplateDeletionMark,
};

export function useMoveAttachmentBytes(attachments: Attachment[], dispatch: Dispatch<BytesStored>): void {
    useMoveInlineBytes(attachments, ATTACHMENT_BYTES, 'ATTACHMENT_BYTES_STORED', dispatch);
}

export function useMoveExportTemplateBytes(templates: ExportTemplate[], dispatch: Dispatch<BytesStored>): void {
    useMoveInlineBytes(templates, EXPORT_TEMPLATE_BYTES, 'EXPORT_TEMPLATE_BYTES_STORED', dispatch);
}
