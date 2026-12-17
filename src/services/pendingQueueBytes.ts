import type { Attachment, StudentRubric } from '../types';
import { dataUrlToBlob } from '../utils/fileToDataUrl';
import { loadPendingQueue, replacePendingPayloads } from '../store/storage';
import { hasInlineBytes, putAttachmentBlob } from './attachmentStore';
import { migratedFeedbackAudioKey, storeFeedbackAudioAs } from './feedbackAudioStore';

async function slimAttachment(att: Attachment): Promise<Attachment> {
    if (typeof att?.dataUrl !== 'string' || !hasInlineBytes(att)) return att;
    const parsed = dataUrlToBlob(att.dataUrl);
    if (!parsed || !(await putAttachmentBlob(att.id, parsed.blob))) return att;
    return { ...att, dataUrl: '' };
}

async function slimGrade(sr: StudentRubric): Promise<StudentRubric> {
    if (!Array.isArray(sr?.entries) || !sr.entries.some((e) => e.audioDataUrl?.startsWith('data:'))) return sr;
    let changed = false;
    const entries = await Promise.all(
        sr.entries.map(async (e) => {
            if (!e.audioDataUrl?.startsWith('data:') || e.audioBlobKey) return e;
            const parsed = dataUrlToBlob(e.audioDataUrl);
            // The key the boot migration gives the same saved grade, so state and queue share one blob.
            const audioBlobKey = migratedFeedbackAudioKey(sr, e.criterionId);
            if (!parsed || !(await storeFeedbackAudioAs(audioBlobKey, parsed.blob))) return e;
            changed = true;
            return { ...e, audioDataUrl: undefined, audioBlobKey };
        })
    );
    return changed ? { ...sr, entries } : sr;
}

/**
 * The payload to put in the pending-sync queue (localStorage) for a failed push: file bytes and
 * recordings carried inline are moved to the device blob store first, so the queue holds a
 * reference instead of megabytes of base64. The queue flush reads them back from the store
 * (AttachmentSync.pushAttachment, FeedbackAudioSync.prepareForPush). Bytes the store can't take
 * stay inline. Second marks (peerReview) keep their audio: that push has no upload step.
 */
export async function slimQueuedPayload(entity: string, action: string, payload: unknown): Promise<unknown> {
    if (action !== 'upsert' || !payload) return payload;
    try {
        if (entity === 'attachment' || entity === 'attachmentMeta') return await slimAttachment(payload as Attachment);
        if (entity === 'studentRubric') return await slimGrade(payload as StudentRubric);
    } catch {
        // keeping the bytes inline is always safe
    }
    return payload;
}

/** Slims the entries already queued, e.g. by a version of the app that queued bytes inline. */
export async function slimPendingQueue(): Promise<void> {
    const slimmed = new Map<string, unknown>();
    for (const op of loadPendingQueue()) {
        const payload = await slimQueuedPayload(op.entity, op.action, op.payload);
        if (payload !== op.payload) slimmed.set(op.id, payload);
    }
    if (slimmed.size > 0) replacePendingPayloads(slimmed);
}
