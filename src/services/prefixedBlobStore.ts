import { putBlob, getBlob, deleteBlob, listIds, listRecords } from './mediaStore';
import { loadPendingQueue } from '../store/storage';

/** A blob this young may belong to a record that is not yet in the snapshot being pruned against. */
const PRUNE_GRACE_MS = 10 * 60 * 1000;

/**
 * File bytes for one kind of record in the `rm_files` database (services/mediaStore), keyed by
 * `prefix` plus the record id so ids of different kinds cannot collide. Every prefix must also be
 * listed in mediaStore's FILE_KEY, or the bytes land in rm_media, where recording sweeps reach them.
 */
export function prefixedBlobStore(prefix: string, queuedEntities: readonly string[] = []) {
    const blobKey = (id: string) => prefix + id;
    const pendingPuts = new Map<string, Set<Promise<boolean>>>();

    /**
     * Resolves true once the bytes are durably stored; false when IndexedDB is unavailable or the write failed.
     * Writes of one record's bytes run one after another, so the latest one is the one that stays.
     */
    function put(id: string, blob: Blob): Promise<boolean> {
        const earlier = Promise.all(pendingPuts.get(id) ?? []);
        const write = earlier
            .then(() => putBlob(blobKey(id), blob, blob.type || 'application/octet-stream'))
            .then(() => true)
            .catch(() => false)
            .finally(() => {
                const writes = pendingPuts.get(id);
                writes?.delete(write);
                if (writes?.size === 0) pendingPuts.delete(id);
            });
        pendingPuts.set(id, (pendingPuts.get(id) ?? new Set()).add(write));
        return write;
    }

    /** Waits for every write of these bytes still in flight, not only the latest: an older one can commit last. */
    async function writesSettled(id: string): Promise<void> {
        await Promise.all(pendingPuts.get(id) ?? []);
    }

    /** Like get, but a failed read throws instead of looking like bytes that were never stored here. */
    async function read(id: string): Promise<Blob | null> {
        await writesSettled(id);
        try {
            return (await getBlob(blobKey(id)))?.blob ?? null;
        } catch (error) {
            if (typeof indexedDB === 'undefined') return null;
            throw error;
        }
    }

    async function get(id: string): Promise<Blob | null> {
        try {
            return await read(id);
        } catch {
            return null;
        }
    }

    const deletions = new Map<string, number>();

    /** Changes whenever this record's bytes are deleted, so a write queued before then can tell it is stale. */
    function deletionMark(id: string): number {
        return deletions.get(id) ?? 0;
    }

    /** Resolves to the ids whose bytes could not be deleted; the orphan prune retries them. */
    async function remove(records: Iterable<string>): Promise<string[]> {
        const ids = [...records];
        const failed: string[] = [];
        for (const id of ids) deletions.set(id, deletionMark(id) + 1);
        for (const id of ids) {
            await writesSettled(id);
            await deleteBlob(blobKey(id)).catch(() => failed.push(id));
        }
        return failed;
    }

    async function storedIds(): Promise<Array<{ id: string; createdAt: string }>> {
        const records = await listRecords();
        return records
            .filter((r) => r.id.startsWith(prefix))
            .map((r) => ({ id: r.id.slice(prefix.length), createdAt: r.createdAt }));
    }

    /** Ids of the records whose bytes are on this device, read from the keys alone; empty when IndexedDB is unavailable. */
    async function ids(): Promise<Set<string>> {
        try {
            const keys = await listIds();
            return new Set(keys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)));
        } catch {
            return new Set();
        }
    }

    async function clear(): Promise<void> {
        try {
            await remove((await storedIds()).map((r) => r.id));
        } catch {
            // IndexedDB unavailable: there is nothing stored to wipe
        }
    }

    function queuedIds(): Set<string> {
        return new Set(
            loadPendingQueue()
                .filter((op) => op.action === 'upsert' && queuedEntities.includes(op.entity))
                .map((op) => (op.payload as { id?: unknown } | null)?.id)
                .filter((id): id is string => typeof id === 'string')
        );
    }

    /**
     * Deletes the bytes of records no longer in `referencedIds` — e.g. deleted on another device, so
     * no local delete ever ran. A record of `queuedEntities` waiting in the pending-sync queue counts
     * as referenced: the queue may hold the only reference to bytes never uploaded. A blob written in
     * the last few minutes is kept: its record may have been added after the snapshot was taken.
     */
    async function prune(referencedIds: ReadonlySet<string>, now: number = Date.now()): Promise<void> {
        const queued = queuedIds();
        const orphaned = (await storedIds()).filter(
            (r) => !referencedIds.has(r.id) && !queued.has(r.id) && now - Date.parse(r.createdAt) > PRUNE_GRACE_MS
        );
        for (const r of orphaned) await deleteBlob(blobKey(r.id));
    }

    return { put, get, read, remove, ids, deletionMark, clear, prune };
}
