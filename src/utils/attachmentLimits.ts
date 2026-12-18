/**
 * Without IndexedDB, attachments stay as base64 inside localStorage, which holds roughly 5 MB for
 * the whole app; base64 inflates a file by a third, so anything near that silently fails to persist.
 */
export const LOCAL_ATTACHMENT_MAX_BYTES = 2 * 1024 * 1024;

/** The Supabase `attachments` bucket's file_size_limit (003_storage_buckets.sql). */
export const CLOUD_ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;

/**
 * With IndexedDB the bytes live in the device's blob store (services/attachmentStore), so local mode
 * gets the cloud limit too — which also keeps every local file uploadable when the app is connected.
 */
export function attachmentMaxBytes(
    connected: boolean,
    deviceStoreAvailable: boolean = typeof indexedDB !== 'undefined'
): number {
    return connected || deviceStoreAvailable ? CLOUD_ATTACHMENT_MAX_BYTES : LOCAL_ATTACHMENT_MAX_BYTES;
}

export function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
