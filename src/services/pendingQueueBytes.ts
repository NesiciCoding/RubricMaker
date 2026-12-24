import type { Attachment, ExportTemplate, StudentRubric } from '../types';
import type { PendingWrite } from '../store/storage';
import { dataUrlToBlob } from '../utils/fileToDataUrl';
import { addToPendingQueue, loadPendingQueue, localDataGeneration, replacePendingPayloads } from '../store/storage';
import { deleteAttachmentBlobs, getAttachmentBlob, hasInlineBytes, putAttachmentBlob } from './attachmentStore';
import { deleteExportTemplateBlobs, getExportTemplateBlob, putExportTemplateBlob } from './exportTemplateStore';
import {
    deleteFeedbackAudio,
    getFeedbackAudioBlob,
    migratedFeedbackAudioKey,
    storeFeedbackAudioAs,
} from './feedbackAudioStore';

interface Slimmed {
    payload: unknown;
    /** Deletes the blobs this slimming created (never one already on the device), for a write not wanted after all. */
    discard: () => Promise<unknown>;
}

const nothingWritten = async () => {};

async function slimFile<T extends Attachment | ExportTemplate>(
    record: T,
    get: (id: string) => Promise<Blob | null>,
    put: (id: string, blob: Blob) => Promise<boolean>,
    remove: (ids: Iterable<string>) => Promise<unknown>
): Promise<Slimmed> {
    const kept = { payload: record, discard: nothingWritten };
    if (typeof record?.dataUrl !== 'string' || !hasInlineBytes(record)) return kept;
    const parsed = dataUrlToBlob(record.dataUrl);
    if (!parsed) return kept;
    const existed = (await get(record.id)) !== null;
    if (!(await put(record.id, parsed.blob))) return kept;
    const discard = existed ? nothingWritten : () => remove([record.id]).catch(() => undefined);
    return { payload: { ...record, dataUrl: '' }, discard };
}

async function slimGrade(sr: StudentRubric): Promise<Slimmed> {
    const audioKeys: string[] = [];
    let moved = false;
    if (!Array.isArray(sr?.entries) || !sr.entries.some((e) => e.audioDataUrl?.startsWith('data:')))
        return { payload: sr, discard: nothingWritten };
    const entries = await Promise.all(
        sr.entries.map(async (e) => {
            if (!e.audioDataUrl?.startsWith('data:') || e.audioBlobKey) return e;
            const parsed = dataUrlToBlob(e.audioDataUrl);
            // The key the boot migration gives the same saved grade, so state and queue share one blob.
            const audioBlobKey = migratedFeedbackAudioKey(sr, e.criterionId);
            if (!parsed) return e;
            // Already moved by the boot migration (and maybe referenced by state): reuse it, never claim it.
            if ((await getFeedbackAudioBlob(audioBlobKey)) === null) {
                if (!(await storeFeedbackAudioAs(audioBlobKey, parsed.blob))) return e;
                audioKeys.push(audioBlobKey);
            }
            moved = true;
            return { ...e, audioDataUrl: undefined, audioBlobKey };
        })
    );
    return { payload: moved ? { ...sr, entries } : sr, discard: () => deleteFeedbackAudio(audioKeys) };
}

async function slim(op: Pick<PendingWrite, 'entity' | 'action' | 'payload'>): Promise<Slimmed> {
    const kept = { payload: op.payload, discard: nothingWritten };
    if (op.action !== 'upsert' || !op.payload) return kept;
    try {
        if (op.entity === 'attachment' || op.entity === 'attachmentMeta')
            return await slimFile(
                op.payload as Attachment,
                getAttachmentBlob,
                putAttachmentBlob,
                deleteAttachmentBlobs
            );
        if (op.entity === 'exportTemplate')
            return await slimFile(
                op.payload as ExportTemplate,
                getExportTemplateBlob,
                putExportTemplateBlob,
                deleteExportTemplateBlobs
            );
        if (op.entity === 'studentRubric') return await slimGrade(op.payload as StudentRubric);
    } catch {
        // keeping the bytes inline is always safe
    }
    return kept;
}

/**
 * Moves a queued entry's inline file bytes and recordings to the device blob store and rewrites
 * the entry to refer to them, so the pending-sync queue (localStorage) holds a reference instead of
 * megabytes of base64. The queue flush reads them back (AttachmentSync.pushAttachment /
 * pushExportTemplate, FeedbackAudioSync.prepareForPush). Bytes the store can't take stay inline; second marks
 * (peerReview) keep their audio, since that push has no upload step.
 *
 * The entry is rewritten only while it is still queued. Bytes written after local data was wiped,
 * or after `guard` says the account changed, are deleted again instead of kept for the next account.
 */
function stillOwned(generation: number, guard?: () => void): boolean {
    if (generation !== localDataGeneration()) return false;
    try {
        guard?.();
        return true;
    } catch {
        return false;
    }
}

async function slimQueuedOp(op: PendingWrite, generation: number, guard?: () => void): Promise<void> {
    const slimmed = await slim(op);
    if (slimmed.payload === op.payload) return;
    if (stillOwned(generation, guard)) replacePendingPayloads(new Map([[op.id, slimmed.payload]]));
    else await slimmed.discard();
}

let unqueuedGeneration: number | null = null;

/**
 * True when a failed write of the current local data could be held neither by the queue nor, slimmed,
 * by the device store and the queue: that edit is only in memory, so a sign-out must not wipe.
 */
export function hasUnqueuedWrites(): boolean {
    return unqueuedGeneration !== null && unqueuedGeneration === localDataGeneration();
}

const inFlight = new Set<Promise<void>>();

function track(work: Promise<void>): Promise<void> {
    const settled = work.catch(() => undefined);
    inFlight.add(settled);
    void settled.then(() => inFlight.delete(settled));
    return settled;
}

/** Resolves once every queue entry being slimmed now has been rewritten or left as it was. */
export async function settlePendingQueueSlimming(): Promise<void> {
    await Promise.all([...inFlight]);
}

/** Slims the queue entry `opId` just added for a failed push of the account `guard` checks. */
export function slimPendingWrite(opId: string, guard: () => void): Promise<void> {
    const generation = localDataGeneration();
    const op = loadPendingQueue().find((q) => q.id === opId);
    return op ? track(slimQueuedOp(op, generation, guard)) : Promise.resolve();
}

/**
 * For a failed write too large to queue as it is: moves its bytes to the device store first, then
 * queues the smaller entry, unless local data was wiped or the account changed meanwhile.
 */
export function queueSlimmedWrite(op: Omit<PendingWrite, 'id' | 'queuedAt'>, guard: () => void): Promise<void> {
    const generation = localDataGeneration();
    return track(
        (async () => {
            const slimmed = await slim(op);
            if (!stillOwned(generation, guard)) {
                await slimmed.discard();
                return;
            }
            if (slimmed.payload !== op.payload && addToPendingQueue({ ...op, payload: slimmed.payload })) return;
            // Same account: the blobs stay for the orphan prune, which keeps them while anything refers to them.
            unqueuedGeneration = generation;
        })()
    );
}

/** Slims the entries already queued, e.g. by a version of the app that queued bytes inline. */
export function slimPendingQueue(): Promise<void> {
    return track(
        (async () => {
            const generation = localDataGeneration();
            for (const { id } of loadPendingQueue()) {
                if (generation !== localDataGeneration()) return;
                // Flushed, replaced or removed (an erasure, say) while an earlier entry was slimmed.
                const op = loadPendingQueue().find((q) => q.id === id);
                if (op) await slimQueuedOp(op, generation);
            }
        })()
    );
}
