import { useEffect, useRef, type Dispatch } from 'react';
import type { Attachment, ExportTemplate } from '../types';
import { dataUrlToBlob } from '../utils/fileToDataUrl';
import { hasInlineBytes, putAttachmentBlob } from '../services/attachmentStore';
import { putExportTemplateBlob } from '../services/exportTemplateStore';

type BytesStored = { type: 'ATTACHMENT_BYTES_STORED' | 'EXPORT_TEMPLATE_BYTES_STORED'; ids: string[] };

/**
 * Moves the bytes of any record still carrying them inline (just added, cached before this
 * existed, or restored from a backup) into the IndexedDB blob store, then drops them from the
 * record. The record keeps its bytes when the store can't take them (IndexedDB unavailable), so
 * nothing is lost; that record is not retried again this session.
 */
function useMoveInlineBytes(
    items: Array<{ id: string; dataUrl: string }>,
    put: (id: string, blob: Blob) => Promise<boolean>,
    type: BytesStored['type'],
    dispatch: Dispatch<BytesStored>
): void {
    const attempted = useRef(new Set<string>());
    const current = useRef(items);
    useEffect(() => {
        current.current = items;
        const inline = items.filter((a) => hasInlineBytes(a) && !attempted.current.has(a.id));
        if (inline.length === 0) return;
        for (const a of inline) attempted.current.add(a.id);
        void (async () => {
            const stored: string[] = [];
            for (const a of inline) {
                // Deleted while an earlier write was pending: storing it now would leave a blob nothing deletes.
                if (!current.current.some((live) => live.id === a.id)) continue;
                const parsed = dataUrlToBlob(a.dataUrl);
                if (parsed && (await put(a.id, parsed.blob))) stored.push(a.id);
            }
            if (stored.length > 0) dispatch({ type, ids: stored });
            // A later record with the same id (a restore) may carry bytes again and should be moved too.
            for (const id of stored) attempted.current.delete(id);
        })();
    }, [items, put, type, dispatch]);
}

export function useMoveAttachmentBytes(attachments: Attachment[], dispatch: Dispatch<BytesStored>): void {
    useMoveInlineBytes(attachments, putAttachmentBlob, 'ATTACHMENT_BYTES_STORED', dispatch);
}

export function useMoveExportTemplateBytes(templates: ExportTemplate[], dispatch: Dispatch<BytesStored>): void {
    useMoveInlineBytes(templates, putExportTemplateBlob, 'EXPORT_TEMPLATE_BYTES_STORED', dispatch);
}
