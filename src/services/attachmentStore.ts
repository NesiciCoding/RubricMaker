import type { Attachment } from '../types';
import { dataUrlToBlob } from '../utils/fileToDataUrl';
import { prefixedBlobStore } from './prefixedBlobStore';
import { loadDb } from './database/lazyDb';

/**
 * Attachment bytes live in the shared `rm_media` IndexedDB blob store under the `att_` prefix, so
 * the attachment record in state and in the localStorage cache carries metadata only.
 */
const store = prefixedBlobStore('att_');

/** Resolves true once the bytes are durably stored; false when IndexedDB is unavailable or the write failed. */
export const putAttachmentBlob = store.put;
export const getAttachmentBlob = store.get;
export const deleteAttachmentBlobs = store.remove;
export const storedAttachmentIds = store.ids;
/** Removes the bytes of every attachment on this device (local data wipe / account switch). */
export const clearAttachmentBlobs = store.clear;
/** Deletes the stored bytes of attachments no longer in `referencedIds`; see prefixedBlobStore. */
export const pruneOrphanedAttachmentBlobs = store.prune;

/** True when the attachment's bytes are still inline in its record rather than in the blob store. */
export function hasInlineBytes(attachment: Pick<Attachment, 'dataUrl'>): boolean {
    return attachment.dataUrl.startsWith('data:');
}

async function downloadAttachment(attachment: Attachment): Promise<Blob | null> {
    let url: string | null = null;
    if (attachment.storagePath) {
        try {
            const { storageSync } = await loadDb();
            if (storageSync.isConnected())
                url = await storageSync.attachmentSync.resolveAttachmentUrl(attachment.id, attachment.storagePath);
        } catch {
            url = null;
        }
    }
    // Records cached before bytes moved to IndexedDB can still carry a signed URL instead of a path.
    if (!url && /^https?:/.test(attachment.dataUrl)) url = attachment.dataUrl;
    if (!url) return null;
    try {
        const response = await fetch(url);
        return response.ok ? await response.blob() : null;
    } catch {
        return null;
    }
}

/**
 * The attachment's bytes, from wherever they are: inline (not yet moved), this device's blob
 * store, or the cloud. A cloud download is kept in the blob store so the file opens offline later.
 */
export async function loadAttachmentBlob(attachment: Attachment): Promise<Blob | null> {
    if (hasInlineBytes(attachment)) return dataUrlToBlob(attachment.dataUrl)?.blob ?? null;
    const local = await getAttachmentBlob(attachment.id);
    if (local) return local;
    const remote = await downloadAttachment(attachment);
    if (remote) void putAttachmentBlob(attachment.id, remote);
    return remote;
}

const OBJECT_URL_LIFETIME_MS = 60_000;

async function withObjectUrl(attachment: Attachment, act: (url: string) => void): Promise<boolean> {
    const blob = await loadAttachmentBlob(attachment);
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    act(url);
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
    return true;
}

/** Saves the file to the user's disk; false when its bytes are neither on this device nor reachable. */
export function downloadAttachmentFile(attachment: Attachment): Promise<boolean> {
    return withObjectUrl(attachment, (url) => {
        const a = document.createElement('a');
        a.href = url;
        a.download = attachment.name;
        a.click();
    });
}

/** Opens the file in a new tab; false when its bytes are neither on this device nor reachable. */
export function openAttachmentInNewTab(attachment: Attachment): Promise<boolean> {
    return withObjectUrl(attachment, (url) => {
        window.open(url, '_blank', 'noopener,noreferrer');
    });
}
