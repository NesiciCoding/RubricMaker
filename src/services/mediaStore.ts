import { recordTimestamp } from './recordClock';

const MEDIA_DB = 'rm_media';
// Bytes that can be a record's only copy live in a database of their own: a tab still running a
// version from before they moved to IndexedDB sweeps every rm_media key that isn't one of its
// recordings, and never opens this one.
const FILES_DB = 'rm_files';
const FILE_KEY = /^(att|fba|tpl)_/;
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

const dbPromises = new Map<string, Promise<IDBDatabase>>();

function openDb(name: string): Promise<IDBDatabase> {
    let promise = dbPromises.get(name);
    if (!promise) {
        promise = new Promise((resolve, reject) => {
            if (typeof indexedDB === 'undefined') {
                dbPromises.delete(name);
                reject(new Error('IndexedDB unavailable'));
                return;
            }
            const request = indexedDB.open(name, DB_VERSION);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'id' });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => {
                dbPromises.delete(name);
                reject(request.error ?? new Error('Failed to open IndexedDB'));
            };
        });
        dbPromises.set(name, promise);
    }
    return promise;
}

function dbFor(id: string): string {
    return FILE_KEY.test(id) ? FILES_DB : MEDIA_DB;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });
}

// A request can succeed and its transaction still abort (a quota error is often reported only on the
// transaction), so a write counts as stored only once the transaction has committed.
async function withStore<T>(
    name: string,
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
    const db = await openDb(name);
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
    const record: MediaRecord = { id, blob, mimeType, createdAt: recordTimestamp() };
    if (!blobValuesRefused) {
        try {
            await withStore(dbFor(id), 'readwrite', (store) => store.put(record));
            return record;
        } catch (error) {
            if (!isBlobRefusal(error)) throw error;
            blobValuesRefused = true;
        }
    }
    const stored: StoredRecord = { id, bytes: await blob.arrayBuffer(), mimeType, createdAt: record.createdAt };
    await withStore(dbFor(id), 'readwrite', (store) => store.put(stored));
    return record;
}

/**
 * Deletes every record in both databases (recordings, scans, attachments, voice feedback) written up to
 * `cutoff` (from `takeWipeCutoff`), one transaction per database; anything written since is kept. False when
 * that could not be done, so a caller can try again later.
 */
export async function deleteFilesWrittenUpTo(cutoff: string): Promise<boolean> {
    if (typeof indexedDB === 'undefined') return true;
    const results = await Promise.all([MEDIA_DB, FILES_DB].map((name) => deleteWrittenUpTo(name, cutoff)));
    return results.every(Boolean);
}

async function deleteWrittenUpTo(name: string, cutoff: string): Promise<boolean> {
    try {
        const db = await openDb(name);
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const committed = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
        });
        const cursor = tx.objectStore(STORE_NAME).openCursor();
        cursor.onsuccess = () => {
            const at = cursor.result;
            if (!at) return;
            if ((at.value as StoredRecord).createdAt <= cutoff) at.delete();
            at.continue();
        };
        await committed;
        return true;
    } catch {
        return false;
    }
}

export async function getBlob(id: string): Promise<MediaRecord | null> {
    const result = await withStore<StoredRecord | undefined>(dbFor(id), 'readonly', (store) => store.get(id));
    return result ? toMediaRecord(result) : null;
}

export async function deleteBlob(id: string): Promise<void> {
    await withStore(dbFor(id), 'readwrite', (store) => store.delete(id));
}

async function idsIn(name: string): Promise<string[]> {
    const keys = await withStore(name, 'readonly', (store) => store.getAllKeys());
    return keys.map(String);
}

export async function listIds(): Promise<string[]> {
    const [media, files] = await Promise.all([idsIn(MEDIA_DB), idsIn(FILES_DB)]);
    return [...media, ...files];
}

export async function listRecords(): Promise<MediaRecord[]> {
    const lists = await Promise.all(
        [MEDIA_DB, FILES_DB].map((name) => withStore<StoredRecord[]>(name, 'readonly', (store) => store.getAll()))
    );
    return lists.flat().map(toMediaRecord);
}

// Scans (services/scanStore) share rm_media under their own key prefix and have their own
// lifecycle; only un-prefixed recording keys are swept.
const NAMESPACED_KEY = /^scan_/;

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
    return (await idsIn(MEDIA_DB)).filter((id) => !NAMESPACED_KEY.test(id));
}

/** Empties both databases: recordings, scans, attachments and voice feedback all belong to one account. */
export async function clearMediaStore(): Promise<void> {
    await Promise.all(
        [MEDIA_DB, FILES_DB].map((name) =>
            withStore(name, 'readwrite', (store) => store.clear()).catch(() => {
                // IndexedDB unavailable: there is nothing stored to wipe
            })
        )
    );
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
