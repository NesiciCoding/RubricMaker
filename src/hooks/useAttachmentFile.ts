import { useEffect, useState } from 'react';
import type { Attachment } from '../types';
import { hasInlineBytes, loadAttachmentBlob } from '../services/attachmentStore';
import { fileToDataUrl } from '../utils/fileToDataUrl';

/**
 * `url` is what an `<img>` or `<iframe>` shows; `blob` is the file itself for readers that parse it
 * (null when the bytes are inline in a `data:` URL, which `url` then is).
 */
export type AttachmentFile =
    | { status: 'ready'; url: string; blob: Blob | null }
    | { status: 'loading'; url: ''; blob: null }
    | { status: 'unavailable'; url: ''; blob: null };

/** Every browser makes one; the test environment (jsdom) cannot, and gets a `data:` URL instead. */
function tryObjectUrl(blob: Blob): string | null {
    try {
        return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null;
    } catch {
        return null;
    }
}

const LOADING: AttachmentFile = { status: 'loading', url: '', blob: null };
const UNAVAILABLE: AttachmentFile = { status: 'unavailable', url: '', blob: null };

/**
 * The attachment's file, read from the record, this device's blob store or the cloud. A stored file
 * is shown through an object URL, revoked when the component unmounts or the attachment changes,
 * rather than re-encoded as a `data:` URL a third larger than the file.
 */
export function useAttachmentFile(attachment: Attachment): AttachmentFile {
    const inline = hasInlineBytes(attachment) ? attachment.dataUrl : null;
    const key = `${attachment.id}\u0000${attachment.storagePath ?? ''}`;
    const [loaded, setLoaded] = useState<{ key: string; result: AttachmentFile } | null>(null);

    useEffect(() => {
        if (inline) return;
        let cancelled = false;
        let objectUrl: string | null = null;
        const settle = (result: AttachmentFile) => {
            if (!cancelled) setLoaded({ key, result });
        };
        loadAttachmentBlob(attachment)
            .then(async (stored) => {
                if (cancelled || !stored) return settle(UNAVAILABLE);
                // The viewer picks its frame from the record's type, so the bytes are served as that type and
                // not as whatever a restored or tampered blob says: a "PDF" must never load as an HTML page.
                const type = attachment.mimeType || stored.type || 'application/octet-stream';
                const blob = stored.type === type ? stored : new Blob([stored], { type });
                objectUrl = tryObjectUrl(blob);
                settle({ status: 'ready', url: objectUrl ?? (await fileToDataUrl(blob)), blob });
            })
            .catch(() => settle(UNAVAILABLE));
        return () => {
            cancelled = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
        // The bytes of an attachment never change, so its id (plus where they live) is the whole key.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [inline, key]);

    if (inline) return { status: 'ready', url: inline, blob: null };
    // A result for the previous storage path holds an object URL its cleanup already revoked.
    return loaded?.key === key ? loaded.result : LOADING;
}
