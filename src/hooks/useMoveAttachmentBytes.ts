import { useEffect, useRef, type Dispatch } from 'react';
import type { Attachment } from '../types';
import { dataUrlToBlob } from '../utils/fileToDataUrl';
import { attachmentDeletionMark, hasInlineBytes, putAttachmentBlob } from '../services/attachmentStore';
import { localDataGeneration } from '../store/storage';

/**
 * Moves the bytes of any attachment still carrying them inline (just added, cached before this
 * existed, or restored from a backup) into the IndexedDB blob store, then drops them from the
 * record. The record keeps its bytes when the store can't take them (IndexedDB unavailable), so
 * nothing is lost; that attachment is not retried again this session.
 */
export function useMoveAttachmentBytes(
    attachments: Attachment[],
    dispatch: Dispatch<{ type: 'ATTACHMENT_BYTES_STORED'; ids: string[] }>
): void {
    const attempted = useRef(new Set<string>());
    const current = useRef(attachments);
    useEffect(() => {
        current.current = attachments;
        const inline = attachments.filter((a) => hasInlineBytes(a) && !attempted.current.has(a.id));
        if (inline.length === 0) return;
        for (const a of inline) attempted.current.add(a.id);
        const generation = localDataGeneration();
        const marks = new Map(inline.map((a) => [a.id, attachmentDeletionMark(a.id)]));
        void (async () => {
            const stored: string[] = [];
            for (const a of inline) {
                // Deleted (or wiped) while an earlier write was pending: storing it now would leave a blob
                // nothing deletes. The deletion mark catches a delete that ran before this hook re-rendered.
                if (
                    generation !== localDataGeneration() ||
                    marks.get(a.id) !== attachmentDeletionMark(a.id) ||
                    !current.current.some((live) => live.id === a.id)
                )
                    continue;
                const parsed = dataUrlToBlob(a.dataUrl);
                if (parsed && (await putAttachmentBlob(a.id, parsed.blob))) stored.push(a.id);
            }
            if (stored.length > 0) dispatch({ type: 'ATTACHMENT_BYTES_STORED', ids: stored });
            // A later record with the same id (a restore) may carry bytes again and should be moved too.
            for (const id of stored) attempted.current.delete(id);
        })();
    }, [attachments, dispatch]);
}
