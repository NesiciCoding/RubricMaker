import type { SessionRecording } from '../../types';
import type { SupabaseAdapter } from './SupabaseAdapter';
import { getBlob, deleteBlob, listRecordingIds } from '../mediaStore';
import { getCachedSignedUrl, setCachedSignedUrl } from './signedUrlCache';

const SIGNED_URL_CACHE_PREFIX = 'rm_signed_url_rec_';

export class RecordingSync {
    constructor(private adapter: SupabaseAdapter) {}

    /** Resolve a storage path to a signed URL, with session-level caching. */
    async resolveRecordingUrl(id: string, storagePath: string): Promise<string> {
        const owner = this.adapter.getCurrentUserId();
        const cached = getCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id, owner);
        if (cached) return cached;
        const url = await this.adapter.getRecordingSignedUrl(storagePath);
        if (url) setCachedSignedUrl(SIGNED_URL_CACHE_PREFIX + id, url, owner);
        return url ?? '';
    }

    /** Upload the local blob (if present) and upsert its metadata for a recording belonging to a session. */
    async pushRecording(rec: SessionRecording, sessionId: string, guard?: () => void): Promise<SessionRecording> {
        let storagePath = rec.storagePath;
        const record = await getBlob(rec.id);
        // The blob read can outlast an account change, and the upload below is made as whoever is
        // signed in when it starts.
        guard?.();
        if (record) {
            const path = await this.adapter.uploadRecordingFile(rec.id, record.blob, record.mimeType);
            if (path) storagePath = path;
        }
        const synced = !!storagePath;
        // The metadata row belongs to whoever is signed in now, so re-check after the upload.
        guard?.();
        const result = await this.adapter.upsertRecordingMetadata(rec, sessionId, storagePath);
        if (!result.success) throw new Error(result.error ?? 'Failed to upsert recording metadata');
        return { ...rec, storagePath, synced };
    }

    /**
     * Recordings kept on this device whose file is not in the cloud. A failed upload is not queued,
     * so the device copy is the only one; anything that can't be confirmed as uploaded counts.
     * Rejects when the device store can't be listed: an unknown inventory is not an empty one.
     */
    async deviceOnlyRecordingIds(): Promise<string[]> {
        const local = await listRecordingIds();
        if (local.length === 0) return [];
        const uploaded = await this.adapter.fetchUploadedRecordingIds(local);
        return uploaded ? local.filter((id) => !uploaded.has(id)) : local;
    }

    /** Delete a recording's local blob and its cloud object + metadata. */
    async deleteRecording(id: string): Promise<void> {
        await deleteBlob(id);
        const result = await this.adapter.deleteRecordingMetadata(id);
        if (!result.success) throw new Error(result.error ?? 'Failed to delete recording metadata');
    }

    /** Push every recording of a session (sequential to avoid memory spikes). Returns updated recordings with sync state. */
    async pushSessionRecordings(
        recordings: SessionRecording[],
        sessionId: string,
        guard?: () => void
    ): Promise<SessionRecording[]> {
        const result: SessionRecording[] = [];
        for (const rec of recordings) {
            if (rec.synced && rec.storagePath) {
                result.push(rec);
                continue;
            }
            guard?.();
            result.push(await this.pushRecording(rec, sessionId, guard));
        }
        return result;
    }

    /** Delete all recordings belonging to a session (local blobs + cloud objects/metadata). */
    async deleteSessionRecordings(recordings: SessionRecording[]): Promise<void> {
        for (const rec of recordings) {
            await this.deleteRecording(rec.id);
        }
    }

    /** Delete all recordings (cloud + local) for a session by id, looking up recording ids from the cloud. */
    async deleteSessionRecordingsById(sessionId: string): Promise<void> {
        const ids = await this.adapter.fetchRecordingIdsForSession(sessionId);
        for (const id of ids) {
            await this.deleteRecording(id);
        }
    }
}
