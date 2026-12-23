import type { ScoreEntry, StudentRubric } from '../types';
import { fileToDataUrl } from '../utils/fileToDataUrl';
import { nanoid } from '../utils/nanoid';
import { putBlob, getBlob, deleteBlob, listRecords } from './mediaStore';
import { loadPendingQueue } from '../store/storage';

/**
 * Voice-feedback recordings that have not reached the feedback-audio bucket yet live in the
 * shared `rm_media` IndexedDB blob store under this prefix, and the grade entry carries only the
 * key (`ScoreEntry.audioBlobKey`). The key never leaves this device: every push either swaps it
 * for `audioStoragePath` or inlines the bytes (FeedbackAudioSync.prepareForPush).
 */
const FEEDBACK_AUDIO_PREFIX = 'fba_';

/** A blob this young may belong to an unsaved draft in another tab, which no snapshot here shows. */
const PRUNE_GRACE_MS = 24 * 60 * 60 * 1000;

/** The ScoreEntry patch that removes a recording, wherever it is kept. */
export const NO_FEEDBACK_AUDIO: Pick<ScoreEntry, 'audioDataUrl' | 'audioStoragePath' | 'audioBlobKey'> = {
    audioDataUrl: undefined,
    audioStoragePath: undefined,
    audioBlobKey: undefined,
};

const pendingPuts = new Map<string, Set<Promise<boolean>>>();
const stranded = new Map<string, Set<string>>();
const writtenThisSession = new Set<string>();
let lastWriteFailed = false;

function put(key: string, blob: Blob): Promise<boolean> {
    writtenThisSession.add(key);
    const write = putBlob(key, blob, blob.type || 'audio/webm')
        .then(() => true)
        .catch(() => false)
        .then((ok) => {
            lastWriteFailed = !ok;
            return ok;
        })
        .finally(() => {
            const writes = pendingPuts.get(key);
            writes?.delete(write);
            if (writes?.size === 0) pendingPuts.delete(key);
        });
    pendingPuts.set(key, (pendingPuts.get(key) ?? new Set()).add(write));
    return write;
}

/** Waits for every write to `key` still in flight, not only the latest: an older one can commit last. */
async function writesSettled(key: string): Promise<void> {
    await Promise.all(pendingPuts.get(key) ?? []);
}

/** Stores a fresh recording; resolves to its key, or null when the device store can't take it. */
export async function storeFeedbackAudio(blob: Blob): Promise<string | null> {
    const key = FEEDBACK_AUDIO_PREFIX + nanoid();
    return (await put(key, blob)) ? key : null;
}

/**
 * The key an already-saved grade's inline recording moves to. It depends only on the saved
 * version, so a hydrate that brings the same inline audio back again maps it onto the same blob.
 */
export function migratedFeedbackAudioKey(sr: Pick<StudentRubric, 'id' | 'updatedAt'>, criterionId: string): string {
    return `${FEEDBACK_AUDIO_PREFIX}${sr.id}.${criterionId}.${sr.updatedAt ?? ''}`;
}

export function storeFeedbackAudioAs(key: string, blob: Blob): Promise<boolean> {
    return put(key, blob);
}

/**
 * True when a recording has to stay inline: there is no device store, or its last write failed.
 * `checkFeedbackAudioStore` finds out before the first recording.
 */
export function feedbackAudioNeedsInline(): boolean {
    return typeof indexedDB === 'undefined' || lastWriteFailed;
}

export async function checkFeedbackAudioStore(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    const key = `${FEEDBACK_AUDIO_PREFIX}probe`;
    if (await put(key, new Blob(['probe']))) await deleteFeedbackAudio([key]);
}

/** Like getFeedbackAudioBlob, but a failed read throws instead of looking like a recording that is gone. */
export async function readFeedbackAudioBlob(key: string): Promise<Blob | null> {
    await writesSettled(key);
    try {
        return (await getBlob(key))?.blob ?? null;
    } catch (error) {
        if (typeof indexedDB === 'undefined') return null;
        throw error;
    }
}

export async function getFeedbackAudioBlob(key: string): Promise<Blob | null> {
    try {
        return await readFeedbackAudioBlob(key);
    } catch {
        return null;
    }
}

/** Resolves to the keys whose recording could not be deleted; the orphan prune retries them. */
export async function deleteFeedbackAudio(keys: Iterable<string>): Promise<string[]> {
    const failed: string[] = [];
    for (const key of keys) {
        await writesSettled(key);
        await deleteBlob(key).catch(() => failed.push(key));
    }
    return failed;
}

/** Removes every voice-feedback recording kept on this device (local data wipe / account switch). */
export async function clearFeedbackAudioBlobs(): Promise<void> {
    try {
        // A write still in flight (waiting on blob.arrayBuffer(), say) commits after a listing taken now.
        await Promise.all([...pendingPuts.values()].flatMap((writes) => [...writes]));
        const records = await listRecords();
        await deleteFeedbackAudio(records.filter((r) => r.id.startsWith(FEEDBACK_AUDIO_PREFIX)).map((r) => r.id));
        writtenThisSession.clear();
        stranded.clear();
    } catch {
        // IndexedDB unavailable: there is nothing stored to wipe
    }
}

const erasedGrades = new Set<string>();

/** Stops a pending migration from writing these erased grades' recordings back onto the device. */
export function markFeedbackAudioGradesErased(studentRubricIds: Iterable<string>): void {
    for (const id of studentRubricIds) erasedGrades.add(id);
}

export function isFeedbackAudioGradeErased(studentRubricId: string): boolean {
    return erasedGrades.has(studentRubricId);
}

const migrations = new Map<string, Set<Promise<void>>>();

/**
 * Registers a batch moving these grades' inline recordings into the store. Once a recording changes,
 * its grade no longer names the key the batch is writing, so erasing the grade has to wait for the
 * batch to delete that copy itself.
 */
export function trackFeedbackAudioMigration(studentRubricIds: Iterable<string>, batch: Promise<void>): void {
    const ids = [...new Set(studentRubricIds)];
    for (const id of ids) {
        const batches = migrations.get(id) ?? new Set<Promise<void>>();
        batches.add(batch);
        migrations.set(id, batches);
    }
    void batch.then(() => {
        for (const id of ids) {
            const batches = migrations.get(id);
            batches?.delete(batch);
            if (batches?.size === 0) migrations.delete(id);
        }
    });
}

export async function settleFeedbackAudioMigrations(studentRubricIds: Iterable<string>): Promise<void> {
    const batches = new Set<Promise<void>>();
    for (const id of studentRubricIds) for (const batch of migrations.get(id) ?? []) batches.add(batch);
    await Promise.all(batches);
}

/**
 * Remembers migration copies whose cleanup delete failed, by grade. Their grade no longer names the
 * key, so erasing the grade could not find them otherwise.
 */
export function noteStrandedFeedbackAudio(copies: Iterable<{ studentRubricId: string; key: string }>): void {
    for (const { studentRubricId, key } of copies)
        stranded.set(studentRubricId, (stranded.get(studentRubricId) ?? new Set()).add(key));
}

/** Hands over (and forgets) the stranded copies of these grades, for their erasure to delete. */
export function takeStrandedFeedbackAudio(studentRubricIds: Iterable<string>): string[] {
    const keys: string[] = [];
    for (const id of studentRubricIds) {
        keys.push(...(stranded.get(id) ?? []));
        stranded.delete(id);
    }
    return keys;
}

export function referencedFeedbackAudioKeys(...collections: readonly StudentRubric[][]): Set<string> {
    const keys = new Set<string>();
    for (const records of collections)
        for (const sr of records) for (const e of sr.entries ?? []) if (e.audioBlobKey) keys.add(e.audioBlobKey);
    return keys;
}

const held = new Map<string, number>();

/**
 * Keeps the given recordings from being pruned while an unsaved grade draft refers to them: the
 * saved grade may have been replaced by the server copy in the meantime, so no stored record does.
 * Returns the release.
 */
export function holdFeedbackAudio(keys: readonly string[]): () => void {
    for (const k of keys) held.set(k, (held.get(k) ?? 0) + 1);
    return () => {
        for (const k of keys) {
            const n = (held.get(k) ?? 1) - 1;
            if (n > 0) held.set(k, n);
            else held.delete(k);
        }
    };
}

function queuedFeedbackAudioKeys(): Set<string> {
    const records = loadPendingQueue()
        .filter((op) => op.action === 'upsert' && op.entity === 'studentRubric')
        .map((op) => op.payload as StudentRubric)
        .filter((sr) => Array.isArray(sr?.entries));
    return referencedFeedbackAudioKeys(records);
}

/**
 * Deletes stored recordings no grade refers to any more: uploaded and replaced by the server copy,
 * re-recorded, removed, erased, or discarded with an unsaved draft. A grade waiting in the pending
 * sync queue counts as referring to its recordings. Recordings made in this tab or held by an open
 * draft are kept, and so is anything younger than a day: a draft in another tab may refer to it.
 */
export async function pruneOrphanedFeedbackAudio(
    referencedKeys: ReadonlySet<string>,
    now: number = Date.now()
): Promise<void> {
    const records = await listRecords();
    const queued = queuedFeedbackAudioKeys();
    const orphaned = records.filter(
        (r) =>
            r.id.startsWith(FEEDBACK_AUDIO_PREFIX) &&
            !referencedKeys.has(r.id) &&
            !queued.has(r.id) &&
            !held.has(r.id) &&
            !writtenThisSession.has(r.id) &&
            now - Date.parse(r.createdAt) > PRUNE_GRACE_MS
    );
    for (const r of orphaned) await deleteBlob(r.id);
}

/**
 * A copy of `sr` whose device-stored recordings are inlined as data URLs, for anything that leaves
 * this device as a whole record (a /feedback/:code link). A recording that can't be read is dropped.
 */
export async function inlineDeviceFeedbackAudio(sr: StudentRubric): Promise<StudentRubric> {
    if (!sr.entries.some((e) => e.audioBlobKey)) return sr;
    const entries = await Promise.all(
        sr.entries.map(async (e): Promise<ScoreEntry> => {
            if (!e.audioBlobKey) return e;
            const { audioBlobKey, ...rest } = e;
            const blob = await getFeedbackAudioBlob(audioBlobKey);
            return blob ? { ...rest, audioDataUrl: await fileToDataUrl(blob) } : rest;
        })
    );
    return { ...sr, entries };
}
