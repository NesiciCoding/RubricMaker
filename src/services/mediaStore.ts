const DB_NAME = 'rm_media';
const STORE_NAME = 'blobs';
const DB_VERSION = 1;

export interface MediaRecord {
    id: string;
    blob: Blob;
    mimeType: string;
    createdAt: string;
}

export interface StorageEstimate {
    usage: number;
    quota: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            if (typeof indexedDB === 'undefined') {
                dbPromise = null;
                reject(new Error('IndexedDB unavailable'));
                return;
            }
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'id' });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => {
                dbPromise = null;
                reject(request.error ?? new Error('Failed to open IndexedDB'));
            };
        });
    }
    return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });
}

// A request can succeed and its transaction still abort (a quota error is often reported only on the
// transaction), so a write counts as stored only once the transaction has committed.
async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, mode);
    const committed = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    });
    const [result] = await Promise.all([requestToPromise(fn(tx.objectStore(STORE_NAME))), committed]);
    return result;
}

// WebKit's private mode (and older Safari) refuses Blob values in IndexedDB with an UnknownError or
// DataCloneError; the same bytes are accepted as an ArrayBuffer and turned back into a Blob on read.
interface StoredRecord {
    id: string;
    blob?: Blob;
    bytes?: ArrayBuffer;
    mimeType: string;
    createdAt: string;
}

let blobValuesRefused = false;

function isBlobRefusal(error: unknown): boolean {
    const name = (error as { name?: unknown } | null)?.name;
    return name === 'UnknownError' || name === 'DataCloneError';
}

function toMediaRecord({ id, blob, bytes, mimeType, createdAt }: StoredRecord): MediaRecord {
    return { id, blob: blob ?? new Blob(bytes ? [bytes] : [], { type: mimeType }), mimeType, createdAt };
}

export async function putBlob(id: string, blob: Blob, mimeType: string): Promise<MediaRecord> {
    const record: MediaRecord = { id, blob, mimeType, createdAt: new Date().toISOString() };
    if (!blobValuesRefused) {
        try {
            await withStore('readwrite', (store) => store.put(record));
            return record;
        } catch (error) {
            if (!isBlobRefusal(error)) throw error;
            blobValuesRefused = true;
        }
    }
    const stored: StoredRecord = { id, bytes: await blob.arrayBuffer(), mimeType, createdAt: record.createdAt };
    await withStore('readwrite', (store) => store.put(stored));
    return record;
}

export async function getBlob(id: string): Promise<MediaRecord | null> {
    const result = await withStore<StoredRecord | undefined>('readonly', (store) => store.get(id));
    return result ? toMediaRecord(result) : null;
}

export async function deleteBlob(id: string): Promise<void> {
    await withStore('readwrite', (store) => store.delete(id));
}

export async function listIds(): Promise<string[]> {
    const keys = await withStore('readonly', (store) => store.getAllKeys());
    return keys.map(String);
}

export async function listRecords(): Promise<MediaRecord[]> {
    const records = await withStore<StoredRecord[]>('readonly', (store) => store.getAll());
    return records.map(toMediaRecord);
}

// Scans (services/scanStore), attachments (services/attachmentStore), voice feedback
// (services/feedbackAudioStore) and export templates (services/exportTemplateStore) share this store under their own key prefixes and have their own
// lifecycles; only un-prefixed recording keys are swept.
const NAMESPACED_KEY = /^(scan|att|fba|tpl)_/;

/**
 * Deletes any stored recording blob whose id isn't in `referencedIds`. A recording's blob is
 * normally deleted alongside its SessionRecording (RecordingSync.deleteRecording), but
 * a remote hydrate/merge can drop a session's recordings without an app-level delete
 * ever running (e.g. deleted on another device) — this sweeps those up after each sync.
 */
export async function pruneOrphanedBlobs(referencedIds: ReadonlySet<string>): Promise<void> {
    const orphaned = (await listRecordingIds()).filter((id) => !referencedIds.has(id));
    for (const id of orphaned) {
        await deleteBlob(id);
    }
}

export async function listRecordingIds(): Promise<string[]> {
    return (await listIds()).filter((id) => !NAMESPACED_KEY.test(id));
}

/** Empties the whole store: recordings, scans, attachments and voice feedback all belong to one account. */
export async function clearMediaStore(): Promise<void> {
    try {
        await withStore('readwrite', (store) => store.clear());
    } catch {
        // IndexedDB unavailable: there is nothing stored to wipe
    }
}

export async function estimateUsage(): Promise<StorageEstimate> {
    try {
        if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
            const estimate = await navigator.storage.estimate();
            return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
        }
    } catch {
        // estimate() unavailable or rejected — fall through to zeros
    }
    return { usage: 0, quota: 0 };
}
