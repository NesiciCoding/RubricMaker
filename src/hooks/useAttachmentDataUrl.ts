import { useEffect, useState } from 'react';
import type { Attachment } from '../types';
import { hasInlineBytes, loadAttachmentDataUrl } from '../services/attachmentStore';

export type AttachmentDataUrl =
    { status: 'ready'; dataUrl: string } | { status: 'loading'; dataUrl: '' } | { status: 'unavailable'; dataUrl: '' };

const LOADING: AttachmentDataUrl = { status: 'loading', dataUrl: '' };

/** The attachment's file as a `data:` URL, read from the record, this device's blob store or the cloud. */
export function useAttachmentDataUrl(attachment: Attachment): AttachmentDataUrl {
    const inline = hasInlineBytes(attachment) ? attachment.dataUrl : null;
    const [loaded, setLoaded] = useState<{ id: string; result: AttachmentDataUrl } | null>(null);

    useEffect(() => {
        if (inline) return;
        let cancelled = false;
        loadAttachmentDataUrl(attachment)
            .then((dataUrl) => {
                if (cancelled) return;
                setLoaded({
                    id: attachment.id,
                    result: dataUrl ? { status: 'ready', dataUrl } : { status: 'unavailable', dataUrl: '' },
                });
            })
            .catch(() => {
                if (!cancelled) setLoaded({ id: attachment.id, result: { status: 'unavailable', dataUrl: '' } });
            });
        return () => {
            cancelled = true;
        };
        // The bytes of an attachment never change, so its id (plus where they live) is the whole key.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [inline, attachment.id, attachment.storagePath]);

    if (inline) return { status: 'ready', dataUrl: inline };
    return loaded?.id === attachment.id ? loaded.result : LOADING;
}
