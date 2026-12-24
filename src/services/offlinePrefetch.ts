import type { Attachment } from '../types';
import {
    attachmentDeletionMark,
    deleteAttachmentBlobs,
    hasInlineBytes,
    putAttachmentBlob,
    storedAttachmentIds,
} from './attachmentStore';
import { estimateUsage } from './mediaStore';
import { askToKeepDeviceData } from './persistentStorage';
import { loadDb } from './database/lazyDb';
import { localDataGeneration } from '../store/storage';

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
    /** Files on neither this device nor the cloud (lost, or not uploaded yet), which no download can bring. */
    unavailable: number;
    /** The account the plan was made for: a run under any other account downloads nothing. */
    owner: string | null;
}

export interface PrefetchResult {
    kept: number;
    failed: number;
    /** True when the run was cancelled or the signed-in account changed before it finished. */
    stopped: boolean;
}

/** The smaller of PREFETCH_CAP_BYTES and part of the browser's free quota right now. */
async function byteBudget(): Promise<number> {
    const { usage, quota } = await estimateUsage();
    return quota > 0 ? Math.min(PREFETCH_CAP_BYTES, (quota - usage) * QUOTA_SHARE) : PREFETCH_CAP_BYTES;
}

/**
 * Which of `candidates` are in the cloud but not on this device, and how many of those fit under
 * the byte budget. Null when the signed-in account changed while it looked.
 */
export async function planPrefetch(candidates: Attachment[]): Promise<PrefetchPlan | null> {
    const { storageSync } = await loadDb();
    const owner = storageSync.getCurrentUserId();
    const signOuts = storageSync.getSignOutCount();
    const onDevice = await storedAttachmentIds();
    const absent = candidates.filter((a) => !hasInlineBytes(a) && !onDevice.has(a.id));
    const missing = absent.filter((a) => a.storagePath);
    const budget = await byteBudget();
    if (storageSync.getCurrentUserId() !== owner || storageSync.getSignOutCount() !== signOuts) return null;

    const plan: PrefetchPlan = {
        files: [],
        bytes: 0,
        overCap: 0,
        overCapBytes: 0,
        unavailable: absent.length - missing.length,
        owner,
    };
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
 * Downloads the plan's files into this device's blob store: one batched signing request per hundred
 * paths, then a few downloads at a time. Stops when `signal` aborts or the signed-in account is not
 * the plan's, so one account's files are never written after another has signed in, and writes no
 * more than the byte budget at the time it starts, whatever the records claimed the files weigh.
 */
export async function prefetchAttachments(
    plan: Pick<PrefetchPlan, 'files' | 'owner'>,
    { onProgress, signal }: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {}
): Promise<PrefetchResult> {
    const { files, owner } = plan;
    const result: PrefetchResult = { kept: 0, failed: 0, stopped: false };
    if (files.length === 0) return result;
    // Taken before anything is awaited: a file deleted at any point in the run must not come back.
    const marks = new Map(files.map((f) => [f.id, attachmentDeletionMark(f.id)]));
    const generation = localDataGeneration();

    const { storageSync } = await loadDb();
    if (!storageSync.isConnected()) return { ...result, failed: files.length };
    const signOuts = storageSync.getSignOutCount();
    // A sign-out counts from the moment it starts: until it finishes the adapter still reports the leaving account.
    const accountChanged = () =>
        storageSync.getCurrentUserId() !== owner ||
        storageSync.getSignOutCount() !== signOuts ||
        localDataGeneration() !== generation;
    const halted = () => signal?.aborted || accountChanged();
    if (halted()) return { ...result, stopped: true };

    let urls: Map<string, string>;
    let budget: number;
    try {
        urls = await storageSync.attachmentSync.resolveAttachmentUrls(files, { shouldStop: halted });
        budget = await byteBudget();
    } catch {
        return { ...result, failed: files.length };
    }
    let next = 0;
    let done = 0;
    let written = 0;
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
        try {
            const response = await fetch(url, { signal });
            if (!response.ok) return false;
            const blob = await response.blob();
            // Deleted since the run started: storing it now would leave bytes nothing deletes.
            if (halted() || attachmentDeletionMark(file.id) !== marks.get(file.id)) return false;
            if (written + blob.size > budget) return false;
            written += blob.size;
            if (!(await putAttachmentBlob(file.id, blob))) {
                written -= blob.size;
                return false;
            }
            // A sign-out wipe that started during the write may have run first, leaving these bytes behind.
            if (accountChanged()) {
                await deleteAttachmentBlobs([file.id]);
                return false;
            }
            return true;
        } catch {
            return false;
        }
    }

    await Promise.all(Array.from({ length: Math.min(CONCURRENT_DOWNLOADS, files.length) }, worker));
    if (halted()) result.stopped = true;
    if (result.kept > 0) void askToKeepDeviceData();
    return result;
}
