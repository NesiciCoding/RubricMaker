import type { Attachment } from '../types';
import { attachmentDeletionMark, hasInlineBytes, putAttachmentBlob, storedAttachmentIds } from './attachmentStore';
import { estimateUsage } from './mediaStore';
import { askToKeepDeviceData } from './persistentStorage';
import { loadDb } from './database/lazyDb';

/** The most one "keep offline" run downloads, whatever the browser would allow. */
export const PREFETCH_CAP_BYTES = 500 * 1024 * 1024;
/** Share of the browser's remaining quota a run may fill, so the app keeps room for its own data. */
const QUOTA_SHARE = 0.5;
const CONCURRENT_DOWNLOADS = 3;

export interface PrefetchPlan {
    /** Files to download, within the cap. */
    files: Attachment[];
    bytes: number;
    /** Cloud files not on this device that the cap leaves out. */
    overCap: number;
    overCapBytes: number;
}

export interface PrefetchResult {
    kept: number;
    failed: number;
    /** True when the run was cancelled or the signed-in account changed before it finished. */
    stopped: boolean;
}

/**
 * Which of `candidates` are in the cloud but not on this device, and how many of those fit under
 * the cap (the smaller of PREFETCH_CAP_BYTES and part of the browser's free quota).
 */
export async function planPrefetch(candidates: Attachment[]): Promise<PrefetchPlan> {
    const onDevice = await storedAttachmentIds();
    const missing = candidates.filter((a) => a.storagePath && !hasInlineBytes(a) && !onDevice.has(a.id));
    const { usage, quota } = await estimateUsage();
    const budget = quota > 0 ? Math.min(PREFETCH_CAP_BYTES, (quota - usage) * QUOTA_SHARE) : PREFETCH_CAP_BYTES;

    const plan: PrefetchPlan = { files: [], bytes: 0, overCap: 0, overCapBytes: 0 };
    for (const file of missing) {
        const size = Math.max(0, file.size || 0);
        if (plan.bytes + size <= budget) {
            plan.files.push(file);
            plan.bytes += size;
        } else {
            plan.overCap += 1;
            plan.overCapBytes += size;
        }
    }
    return plan;
}

/**
 * Downloads `files` into this device's blob store: one batched signing request per hundred paths,
 * then a few downloads at a time. Stops when `signal` aborts or the signed-in account changes, so
 * one account's files are never written after another has signed in.
 */
export async function prefetchAttachments(
    files: Attachment[],
    { onProgress, signal }: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {}
): Promise<PrefetchResult> {
    const result: PrefetchResult = { kept: 0, failed: 0, stopped: false };
    if (files.length === 0) return result;

    const { storageSync } = await loadDb();
    if (!storageSync.isConnected()) return { ...result, failed: files.length };
    const owner = storageSync.getCurrentUserId();
    const halted = () => signal?.aborted || storageSync.getCurrentUserId() !== owner;

    let urls: Map<string, string>;
    try {
        urls = await storageSync.attachmentSync.resolveAttachmentUrls(files);
    } catch {
        return { ...result, failed: files.length };
    }

    let next = 0;
    let done = 0;
    async function worker() {
        while (next < files.length) {
            if (halted()) {
                result.stopped = true;
                return;
            }
            const file = files[next++];
            if (await download(file, urls.get(file.id))) result.kept += 1;
            else result.failed += 1;
            onProgress?.(++done, files.length);
        }
    }

    async function download(file: Attachment, url: string | undefined): Promise<boolean> {
        if (!url) return false;
        const mark = attachmentDeletionMark(file.id);
        try {
            const response = await fetch(url, { signal });
            if (!response.ok) return false;
            const blob = await response.blob();
            // Deleted while downloading: storing it now would leave bytes nothing deletes.
            if (halted() || attachmentDeletionMark(file.id) !== mark) return false;
            return await putAttachmentBlob(file.id, blob);
        } catch {
            return false;
        }
    }

    await Promise.all(Array.from({ length: Math.min(CONCURRENT_DOWNLOADS, files.length) }, worker));
    if (halted()) result.stopped = true;
    if (result.kept > 0) void askToKeepDeviceData();
    return result;
}
