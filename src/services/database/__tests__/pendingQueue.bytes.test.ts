import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { storageSync } from '../StorageSync';
import { loadPendingQueue } from '../../../store/storage';
import type { Attachment } from '../../../types';

vi.mock('../../mediaStore', async () => (await import('../../../test-utils/memoryMediaStore')).memoryMediaStore());

const adapter = storageSync.adapter;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('pending-sync queue and file bytes', () => {
    it('queues a failed attachment create without its bytes once they are on the device', async () => {
        vi.spyOn(adapter, 'isConnected').mockReturnValue(true);
        vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('teacher-1');
        vi.spyOn(storageSync.attachmentSync, 'pushAttachment').mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const att: Attachment = {
            id: 'a-q',
            name: 'scan.pdf',
            mimeType: 'application/pdf',
            dataUrl: `data:application/pdf;base64,${btoa('%PDF')}`,
            size: 4,
            addedAt: '2026-01-01T00:00:00.000Z',
        };

        await storageSync.pushOne('attachment', 'upsert', att, att.id);

        expect(loadPendingQueue()).toMatchObject([{ entity: 'attachment', payload: { ...att, dataUrl: '' } }]);
    });
});
