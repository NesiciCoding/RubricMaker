import type { Attachment } from '../types';
import { dataUrlToBlob, fileToDataUrl } from '../utils/fileToDataUrl';
import { putBlob, getBlob, deleteBlob, listRecords } from './mediaStore';
import { loadDb } from './database/lazyDb';

/**
 * Attachment bytes live in the shared `rm_media` IndexedDB blob store (services/mediaStore),
 * keyed by this prefix plus the attachment id, so the attachment record in state and in the
 * localStorage cache carries metadata only. Without the prefix an attachment id could collide
 * with a recording id in the same store.
 */
const ATTACHMENT_BLOB_PREFIX = 'att_';

/** A blob this young may belong to an attachment that is not yet in the snapshot being pruned against. */
const PRUNE_GRACE_MS = 10 * 60 * 1000;

const blobKey = (attachmentId: string) => ATTACHMENT_BLOB_PREFIX + attachmentId;

function isAttachmentBlobKey(key: string): boolean {
    return key.startsWith(ATTACHMENT_BLOB_PREFIX);
}

const pendingPuts = new Map<string, Promise<boolean>>();

/** Resolves true once the bytes are durably stored; false when IndexedDB is unavailable or the write failed. */
export function putAttachmentBlob(attachmentId: string, blob: Blob): Promise<boolean> {
    const put = putBlob(blobKey(attachmentId), blob, blob.type || 'application/octet-stream')
        .then(() => true)
        .catch(() => false)
        .finally(() => {
            if (pendingPuts.get(attachmentId) === put) pendingPuts.delete(attachmentId);
        });
    pendingPuts.set(attachmentId, put);
    return put;
}

export async function getAttachmentBlob(attachmentId: string): Promise<Blob | null> {
    await pendingPuts.get(attachmentId);
    try {
        return (await getBlob(blobKey(attachmentId)))?.blob ?? null;
    } catch {
        return null;
    }
}

export async function deleteAttachmentBlobs(attachmentIds: Iterable<string>): Promise<void> {
    for (const id of attachmentIds) {
        await pendingPuts.get(id);
        await deleteBlob(blobKey(id)).catch(() => {});
    }
}

/** Removes the bytes of every attachment on this device (local data wipe / account switch). */
export async function clearAttachmentBlobs(): Promise<void> {
    try {
        const records = await listRecords();
        await deleteAttachmentBlobs(
            records.filter((r) => isAttachmentBlobKey(r.id)).map((r) => r.id.slice(ATTACHMENT_BLOB_PREFIX.length))
        );
    } catch {
        // IndexedDB unavailable: there is nothing stored to wipe
    }
}

/**
 * Deletes the stored bytes of attachments no longer in `referencedIds` — e.g. deleted on another
 * device, so no local delete ever ran. A blob written in the last few minutes is kept: its
 * attachment may have been added after the snapshot `referencedIds` was taken from.
 */
export async function pruneOrphanedAttachmentBlobs(
    referencedIds: ReadonlySet<string>,
    now: number = Date.now()
): Promise<void> {
    const records = await listRecords();
    const orphaned = records
        .filter((r) => isAttachmentBlobKey(r.id))
        .filter((r) => !referencedIds.has(r.id.slice(ATTACHMENT_BLOB_PREFIX.length)))
        .filter((r) => now - Date.parse(r.createdAt) > PRUNE_GRACE_MS);
    for (const r of orphaned) await deleteBlob(r.id);
}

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

/** Opens the file in a new tab; false when its bytes are neither on this device nor reachable. */
export function openAttachmentInNewTab(attachment: Attachment): Promise<boolean> {
    return withObjectUrl(attachment, (url) => {
        window.open(url, '_blank', 'noopener,noreferrer');
    });
}
