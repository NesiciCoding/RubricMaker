import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { clearLocalData } from './storage';
import { listIds, putBlob } from '../services/mediaStore';

describe('clearLocalData and the device media store', () => {
    it('removes recordings, scans, attachments and voice feedback, so no file outlives an account', async () => {
        for (const id of ['rec-1', 'scan_1', 'att_1', 'fba_1']) {
            await putBlob(id, new Blob([id]), 'application/octet-stream');
        }
        expect(await listIds()).toHaveLength(4);

        clearLocalData();

        await vi.waitFor(async () => expect(await listIds()).toEqual([]));
    });

    it('keeps a recording the next session saves while the wipe is still running', async () => {
        await putBlob('rec-old', new Blob(['old']), 'audio/webm');

        clearLocalData();
        await putBlob('rec-next', new Blob(['next']), 'audio/webm');

        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(await listIds()).toEqual(['rec-next']);
    });
});
