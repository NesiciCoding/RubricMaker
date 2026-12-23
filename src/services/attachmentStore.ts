import type { Attachment } from '../types';
import { dataUrlToBlob, fileToDataUrl } from '../utils/fileToDataUrl';
import { prefixedBlobStore } from './prefixedBlobStore';
import { loadDb } from './database/lazyDb';
import { localDataGeneration } from '../store/storage';

/**
 * Attachment bytes live in the shared `rm_media` IndexedDB blob store under the `att_` prefix, so
 * the attachment record in state and in the localStorage cache carries metadata only.
 */
const store = prefixedBlobStore('att_', ['attachment', 'attachmentMeta']);

/** Resolves true once the bytes are durably stored; false when IndexedDB is unavailable or the write failed. */
export const putAttachmentBlob = store.put;
export const getAttachmentBlob = store.get;
/** Like getAttachmentBlob, but a failed read throws instead of looking like a file that was never stored here. */
export const readAttachmentBlob = store.read;
export const deleteAttachmentBlobs = store.remove;
/** Changes whenever this attachment's bytes are deleted, so a write queued before then can tell it is stale. */
export const attachmentDeletionMark = store.deletionMark;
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
    const generation = localDataGeneration();
    const remote = await downloadAttachment(attachment);
    // A download that outlives a local data wipe (sign-out, account switch) must not put the previous account's file back.
    if (remote && generation === localDataGeneration()) void putAttachmentBlob(attachment.id, remote);
    return remote;
}

/** The attachment as a `data:` URL, for the viewers and text extraction that read one; null when unavailable. */
export async function loadAttachmentDataUrl(attachment: Attachment): Promise<string | null> {
    if (hasInlineBytes(attachment)) return attachment.dataUrl;
    const blob = await loadAttachmentBlob(attachment);
    if (!blob) return null;
    const typed = blob.type ? blob : new Blob([blob], { type: attachment.mimeType || 'application/octet-stream' });
    return fileToDataUrl(typed);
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

// A blob: document runs with this app's origin and CSP, so a tab only shows types the browser renders
// without running scripts; an SVG, HTML or XML file (any `+xml` type included) is saved instead.
const INERT_IN_TAB = /^(image\/(png|jpeg|gif|webp|avif|bmp)|application\/pdf|(audio|video)\/[a-z0-9.-]+)$/i;

/** Opens the file in a new tab (or saves it, see INERT_IN_TAB); false when its bytes are neither on this device nor reachable. */
export async function openAttachmentInNewTab(attachment: Attachment): Promise<boolean> {
    if (!INERT_IN_TAB.test(attachment.mimeType)) return downloadAttachmentFile(attachment);
    // Opened during the click, before any download, so the popup blocker still sees the user's gesture.
    const tab = window.open('', '_blank');
    if (!tab) return downloadAttachmentFile(attachment);
    tab.opener = null;
    const blob = await loadAttachmentBlob(attachment);
    if (!blob) {
        tab.close();
        return false;
    }
    // Shown as the declared, inert type whatever the stored bytes claim to be, so nothing is sniffed into a document.
    const url = URL.createObjectURL(new Blob([blob], { type: attachment.mimeType }));
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
    return true;
}
