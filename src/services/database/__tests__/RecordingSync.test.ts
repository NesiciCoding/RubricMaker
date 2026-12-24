import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RecordingSync } from '../RecordingSync';
import { putBlob, getBlob, listIds, deleteBlob } from '../../mediaStore';
import type { SessionRecording } from '../../../types';
import type { SupabaseAdapter } from '../SupabaseAdapter';

function makeAdapter() {
    return {
        uploadRecordingFile: vi.fn(async (id: string) => `user1/${id}`),
        upsertRecordingMetadata: vi.fn(async () => ({ success: true })),
        getRecordingSignedUrl: vi.fn(async () => 'https://example.com/signed-url'),
        getCurrentUserId: vi.fn(() => 'user1' as string | null),
        deleteRecordingMetadata: vi.fn(async () => ({ success: true })),
        fetchRecordingIdsForSession: vi.fn(async () => [] as string[]),
        fetchUploadedRecordingIds: vi.fn(async (): Promise<Set<string> | null> => new Set()),
    } as unknown as SupabaseAdapter;
}

const recording: SessionRecording = {
    id: 'rec1',
    mediaType: 'audio',
    mimeType: 'audio/webm',
    durationSec: 10,
    sizeBytes: 5,
    createdAt: '2024-01-01T00:00:00.000Z',
};

describe('RecordingSync', () => {
    beforeEach(async () => {
        for (const id of await listIds()) await deleteBlob(id);
        sessionStorage.clear();
    });

    it('names the recordings on this device whose file the cloud does not have', async () => {
        for (const id of ['rec-up', 'rec-no-path', 'rec-unknown', 'scan_x']) {
            await putBlob(id, new Blob(['x']), 'audio/webm');
        }
        const adapter = makeAdapter();
        vi.mocked(adapter.fetchUploadedRecordingIds).mockResolvedValue(new Set(['rec-up']));

        expect((await new RecordingSync(adapter).deviceOnlyRecordingIds()).sort()).toEqual([
            'rec-no-path',
            'rec-unknown',
        ]);
        expect(vi.mocked(adapter.fetchUploadedRecordingIds).mock.calls[0][0].sort()).toEqual([
            'rec-no-path',
            'rec-unknown',
            'rec-up',
        ]);
    });

    it('counts every local recording as device-only when the cloud lookup fails', async () => {
        await putBlob('rec-a', new Blob(['x']), 'audio/webm');
        const adapter = makeAdapter();
        vi.mocked(adapter.fetchUploadedRecordingIds).mockResolvedValue(null);
        expect(await new RecordingSync(adapter).deviceOnlyRecordingIds()).toEqual(['rec-a']);
    });

    it('rejects instead of reporting none when the device store cannot be listed', async () => {
        const media = await import('../../mediaStore');
        const spy = vi.spyOn(media, 'listRecordingIds').mockRejectedValueOnce(new Error('idb broken'));
        await expect(new RecordingSync(makeAdapter()).deviceOnlyRecordingIds()).rejects.toThrow('idb broken');
        spy.mockRestore();
    });

    it('does not ask the cloud when no recording is on this device', async () => {
        const adapter = makeAdapter();
        expect(await new RecordingSync(adapter).deviceOnlyRecordingIds()).toEqual([]);
        expect(adapter.fetchUploadedRecordingIds).not.toHaveBeenCalled();
    });

    it('pushRecording uploads the local blob and upserts metadata', async () => {
        await putBlob('rec1', new Blob(['x'], { type: 'audio/webm' }), 'audio/webm');
        const adapter = makeAdapter();
        const sync = new RecordingSync(adapter);

        const result = await sync.pushRecording(recording, 'session1');

        expect(adapter.uploadRecordingFile).toHaveBeenCalledWith('rec1', expect.anything(), 'audio/webm');
        expect(adapter.upsertRecordingMetadata).toHaveBeenCalledWith(recording, 'session1', 'user1/rec1');
        expect(result.storagePath).toBe('user1/rec1');
        expect(result.synced).toBe(true);
    });

    it('pushRecording upserts metadata without a storage path when no local blob exists', async () => {
        const adapter = makeAdapter();
        const sync = new RecordingSync(adapter);

        const result = await sync.pushRecording(recording, 'session1');

        expect(adapter.uploadRecordingFile).not.toHaveBeenCalled();
        expect(adapter.upsertRecordingMetadata).toHaveBeenCalledWith(recording, 'session1', undefined);
        expect(result.storagePath).toBeUndefined();
        expect(result.synced).toBe(false);
    });

    it('pushSessionRecordings skips recordings already marked synced with a storage path', async () => {
        const adapter = makeAdapter();
        const sync = new RecordingSync(adapter);
        const syncedRecording: SessionRecording = { ...recording, synced: true, storagePath: 'user1/rec1' };

        const result = await sync.pushSessionRecordings([syncedRecording], 'session1');

        expect(adapter.uploadRecordingFile).not.toHaveBeenCalled();
        expect(adapter.upsertRecordingMetadata).not.toHaveBeenCalled();
        expect(result).toEqual([syncedRecording]);
    });

    it('resolveRecordingUrl caches the signed URL in sessionStorage', async () => {
        const adapter = makeAdapter();
        const sync = new RecordingSync(adapter);

        const url1 = await sync.resolveRecordingUrl('rec1', 'user1/rec1');
        const url2 = await sync.resolveRecordingUrl('rec1', 'user1/rec1');

        expect(url1).toBe('https://example.com/signed-url');
        expect(url2).toBe('https://example.com/signed-url');
        expect(adapter.getRecordingSignedUrl).toHaveBeenCalledTimes(1);
    });

    it('pushRecording rejects when upserting metadata fails', async () => {
        const adapter = makeAdapter();
        adapter.upsertRecordingMetadata = vi.fn(async () => ({ success: false, error: 'upsert failed' }));
        const sync = new RecordingSync(adapter);

        await expect(sync.pushRecording(recording, 'session1')).rejects.toThrow('upsert failed');
    });

    it('deleteRecording rejects when deleting metadata fails', async () => {
        await putBlob('rec1', new Blob(['x'], { type: 'audio/webm' }), 'audio/webm');
        const adapter = makeAdapter();
        adapter.deleteRecordingMetadata = vi.fn(async () => ({ success: false, error: 'delete failed' }));
        const sync = new RecordingSync(adapter);

        await expect(sync.deleteRecording('rec1')).rejects.toThrow('delete failed');
    });

    it('deleteRecording removes the local blob and cloud metadata', async () => {
        await putBlob('rec1', new Blob(['x'], { type: 'audio/webm' }), 'audio/webm');
        const adapter = makeAdapter();
        const sync = new RecordingSync(adapter);

        await sync.deleteRecording('rec1');

        expect(await getBlob('rec1')).toBeNull();
        expect(adapter.deleteRecordingMetadata).toHaveBeenCalledWith('rec1');
    });

    it('deleteSessionRecordingsById looks up and deletes all recordings for a session', async () => {
        await putBlob('rec1', new Blob(['x'], { type: 'audio/webm' }), 'audio/webm');
        await putBlob('rec2', new Blob(['y'], { type: 'audio/webm' }), 'audio/webm');
        const adapter = makeAdapter();
        adapter.fetchRecordingIdsForSession = vi.fn(async () => ['rec1', 'rec2']);
        const sync = new RecordingSync(adapter);

        await sync.deleteSessionRecordingsById('session1');

        expect(await getBlob('rec1')).toBeNull();
        expect(await getBlob('rec2')).toBeNull();
        expect(adapter.deleteRecordingMetadata).toHaveBeenCalledWith('rec1');
        expect(adapter.deleteRecordingMetadata).toHaveBeenCalledWith('rec2');
    });
});

describe('RecordingSync push guards', () => {
    it('starts no upload if the account changed while the local blob was being read', async () => {
        const adapter = makeAdapter();
        await putBlob('rec1', new Blob(['x']), 'audio/webm');
        await expect(
            new RecordingSync(adapter).pushRecording(recording, 's1', () => {
                throw new Error('account changed');
            })
        ).rejects.toThrow('account changed');
        expect(adapter.uploadRecordingFile).not.toHaveBeenCalled();
        expect(adapter.upsertRecordingMetadata).not.toHaveBeenCalled();
    });

    it('writes no metadata if the account changed while the recording was uploading', async () => {
        const adapter = makeAdapter();
        await putBlob('rec1', new Blob(['x']), 'audio/webm');
        let calls = 0;
        await expect(
            new RecordingSync(adapter).pushRecording(recording, 's1', () => {
                // Once after the blob read, once after the upload.
                if (++calls === 2) throw new Error('account changed');
            })
        ).rejects.toThrow('account changed');
        expect(adapter.uploadRecordingFile).toHaveBeenCalledTimes(1);
        expect(adapter.upsertRecordingMetadata).not.toHaveBeenCalled();
    });

    it('checks the guard before each recording of a session', async () => {
        const adapter = makeAdapter();
        const second = { ...recording, id: 'rec2' };
        let calls = 0;
        await expect(
            new RecordingSync(adapter).pushSessionRecordings([recording, second], 's1', () => {
                // Before the first recording, twice inside it (after the blob read and after the upload),
                // then before the second.
                if (++calls === 4) throw new Error('account changed');
            })
        ).rejects.toThrow('account changed');
        expect(adapter.upsertRecordingMetadata).toHaveBeenCalledTimes(1);
    });
});
