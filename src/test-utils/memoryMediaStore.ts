import type { MediaRecord } from '../services/mediaStore';
import { recordTimestamp } from '../services/recordClock';

/**
 * An in-memory stand-in for services/mediaStore: fake-indexeddb's structured clone strips jsdom's
 * Blob, so a test that reads stored bytes back needs this (`vi.mock('…/mediaStore', () => memoryMediaStore())`).
 */
export function memoryMediaStore() {
    const records = new Map<string, MediaRecord>();
    return {
        records,
        putBlob: async (id: string, blob: Blob, mimeType: string) => {
            const record = { id, blob, mimeType, createdAt: recordTimestamp() };
            records.set(id, record);
            return record;
        },
        getBlob: async (id: string) => records.get(id) ?? null,
        deleteBlob: async (id: string) => void records.delete(id),
        listIds: async () => [...records.keys()],
        listRecords: async () => [...records.values()],
        clearMediaStore: async () => records.clear(),
        deleteFilesWrittenUpTo: async (cutoff: string) => {
            for (const [id, record] of records) if (record.createdAt <= cutoff) records.delete(id);
            return true;
        },
    };
}
