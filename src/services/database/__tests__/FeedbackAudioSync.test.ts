import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FeedbackAudioSync } from '../FeedbackAudioSync';
import { dataUrlToBlob } from '../../../utils/fileToDataUrl';
import type { StudentRubric, ScoreEntry } from '../../../types';
import type { SupabaseAdapter } from '../SupabaseAdapter';
import { storeFeedbackAudio } from '../../feedbackAudioStore';

vi.mock('../../mediaStore', async () => (await import('../../../test-utils/memoryMediaStore')).memoryMediaStore());

const DATA_URL = 'data:audio/webm;base64,' + btoa('fake-audio-bytes');

function makeAdapter() {
    return {
        uploadFeedbackAudio: vi.fn(async (suffix: string) => `user1/${suffix}`),
        getFeedbackAudioSignedUrl: vi.fn(async (path: string) => `https://example.com/${path}?token=abc`),
        getPortalFeedbackAudioSignedUrl: vi.fn(
            async (srId: string, cId: string) => `https://portal.example.com/${srId}/${cId}?token=xyz`
        ),
        deleteFeedbackAudio: vi.fn(async () => ({ success: true })),
        fetchStoredFeedbackAudio: vi.fn(async () => ({})),
    } as unknown as SupabaseAdapter;
}

function makeEntry(over: Partial<ScoreEntry> = {}): ScoreEntry {
    return { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '', ...over };
}

function makeSr(entries: ScoreEntry[]): StudentRubric {
    return {
        id: 'sr1',
        rubricId: 'r1',
        studentId: 's1',
        entries,
        overallComment: '',
        isPeerReview: false,
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
    } as StudentRubric;
}

describe('dataUrlToBlob', () => {
    it('parses a base64 data URL', () => {
        const out = dataUrlToBlob(DATA_URL);
        expect(out).not.toBeNull();
        expect(out!.mime).toBe('audio/webm');
        expect(out!.blob.type).toBe('audio/webm');
    });
    it('returns null for a non-data / non-base64 URL', () => {
        expect(dataUrlToBlob('https://example.com/a.webm')).toBeNull();
        expect(dataUrlToBlob('data:audio/webm,notbase64')).toBeNull();
    });
});

describe('FeedbackAudioSync.prepareForPush', () => {
    beforeEach(() => sessionStorage.clear());

    it('uploads inline audio and swaps it for a storage path', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([makeEntry({ audioDataUrl: DATA_URL })]);

        const out = await sync.prepareForPush(sr);

        expect(adapter.uploadFeedbackAudio).toHaveBeenCalledWith('sr1/c1', expect.anything(), 'audio/webm');
        expect(out.entries[0].audioStoragePath).toBe('user1/sr1/c1');
        expect(out.entries[0].audioDataUrl).toBeUndefined();
    });

    it('is a no-op (same reference) when no entry has inline audio', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([makeEntry({ audioStoragePath: 'user1/sr1/c1' })]);

        const out = await sync.prepareForPush(sr);

        expect(out).toBe(sr);
        expect(adapter.uploadFeedbackAudio).not.toHaveBeenCalled();
    });

    it('keeps base64 when the upload fails, so playback still works and a retry can happen', async () => {
        const adapter = makeAdapter();
        adapter.uploadFeedbackAudio = vi.fn(async () => null);
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([makeEntry({ audioDataUrl: DATA_URL })]);

        const out = await sync.prepareForPush(sr);

        expect(out.entries[0].audioDataUrl).toBe(DATA_URL);
        expect(out.entries[0].audioStoragePath).toBeUndefined();
    });

    it('does not re-upload the same criterion twice in one session', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([makeEntry({ audioDataUrl: DATA_URL })]);

        await sync.prepareForPush(sr);
        await sync.prepareForPush(sr); // state still carries base64 until next hydrate

        expect(adapter.uploadFeedbackAudio).toHaveBeenCalledTimes(1);
    });

    it('uploads a re-recording (new content) even when the entry already has a storage path', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const reRecorded = 'data:audio/webm;base64,' + btoa('different-audio-bytes');
        const sr = makeSr([makeEntry({ audioDataUrl: reRecorded, audioStoragePath: 'user1/sr1/c1-old' })]);

        const out = await sync.prepareForPush(sr);

        expect(adapter.uploadFeedbackAudio).toHaveBeenCalledWith('sr1/c1', expect.anything(), 'audio/webm');
        expect(out.entries[0].audioStoragePath).toBe('user1/sr1/c1'); // the freshly-uploaded path, not the old one
        expect(out.entries[0].audioDataUrl).toBeUndefined();
    });

    it('re-uploads when the same criterion gets different content in one session', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const v2 = 'data:audio/webm;base64,' + btoa('take-two');

        await sync.prepareForPush(makeSr([makeEntry({ audioDataUrl: DATA_URL })]));
        await sync.prepareForPush(makeSr([makeEntry({ audioDataUrl: v2 })]));

        expect(adapter.uploadFeedbackAudio).toHaveBeenCalledTimes(2);
    });
});

describe('FeedbackAudioSync.prepareForPush with a recording kept on this device', () => {
    beforeEach(() => sessionStorage.clear());

    async function deviceRecording(bytes = 'device-audio'): Promise<string> {
        const key = await storeFeedbackAudio(new Blob([bytes], { type: 'audio/ogg' }));
        expect(key).toMatch(/^fba_/);
        return key!;
    }

    it('uploads the stored blob and pushes the storage path, never the device key', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const key = await deviceRecording();
        const guard = vi.fn();

        const out = await sync.prepareForPush(makeSr([makeEntry({ audioBlobKey: key })]), guard);

        expect(guard).toHaveBeenCalledTimes(1);
        expect(adapter.uploadFeedbackAudio).toHaveBeenCalledWith('sr1/c1', expect.any(Blob), 'audio/ogg');
        expect(out.entries[0]).toMatchObject({ audioStoragePath: 'user1/sr1/c1' });
        expect(out.entries[0]).not.toHaveProperty('audioBlobKey');
        expect(out.entries[0].audioDataUrl).toBeUndefined();
    });

    it('reuses the upload for the same recording within a session', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([makeEntry({ audioBlobKey: await deviceRecording() })]);

        await sync.prepareForPush(sr);
        const again = await sync.prepareForPush(sr);

        expect(adapter.uploadFeedbackAudio).toHaveBeenCalledTimes(1);
        expect(again.entries[0].audioStoragePath).toBe('user1/sr1/c1');
    });

    it('inlines the bytes when the upload fails, so the server copy still has the recording', async () => {
        const adapter = makeAdapter();
        adapter.uploadFeedbackAudio = vi.fn(async () => null);
        const sync = new FeedbackAudioSync(adapter);

        const out = await sync.prepareForPush(makeSr([makeEntry({ audioBlobKey: await deviceRecording('x') })]));

        expect(out.entries[0].audioDataUrl).toBe('data:audio/ogg;base64,' + btoa('x'));
        expect(out.entries[0]).not.toHaveProperty('audioBlobKey');
    });

    it('drops a key whose recording is gone and keeps the path the server already has', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([makeEntry({ audioBlobKey: 'fba_missing', audioStoragePath: 'user1/sr1/c1' })]);

        const out = await sync.prepareForPush(sr);

        expect(adapter.uploadFeedbackAudio).not.toHaveBeenCalled();
        expect(out.entries[0]).toEqual(makeEntry({ audioStoragePath: 'user1/sr1/c1' }));
    });

    it('fails the push when a device recording cannot be read, so it is retried with the recording', async () => {
        vi.stubGlobal('indexedDB', {});
        const media = await import('../../mediaStore');
        const read = vi.spyOn(media, 'getBlob').mockRejectedValueOnce(new Error('read failed'));
        try {
            const adapter = makeAdapter();
            const sync = new FeedbackAudioSync(adapter);

            await expect(sync.prepareForPush(makeSr([makeEntry({ audioBlobKey: 'fba_k' })]))).rejects.toThrow(
                'read failed'
            );
            expect(adapter.uploadFeedbackAudio).not.toHaveBeenCalled();
        } finally {
            read.mockRestore();
            vi.unstubAllGlobals();
        }
    });

    it('keeps the server copy of a recording whose device copy is gone and that has no path', async () => {
        const adapter = makeAdapter();
        vi.mocked(adapter.fetchStoredFeedbackAudio).mockResolvedValueOnce({ audioDataUrl: DATA_URL });
        const sync = new FeedbackAudioSync(adapter);

        const out = await sync.prepareForPush(makeSr([makeEntry({ audioBlobKey: 'fba_sr1.c1.v1' })]));

        expect(adapter.fetchStoredFeedbackAudio).toHaveBeenCalledWith('sr1', 'c1');
        expect(out.entries[0]).toEqual(makeEntry({ audioDataUrl: DATA_URL }));
    });

    it('fails the push when the server copy of a lost recording cannot be read', async () => {
        const adapter = makeAdapter();
        vi.mocked(adapter.fetchStoredFeedbackAudio).mockRejectedValueOnce(new Error('offline'));
        const sync = new FeedbackAudioSync(adapter);

        await expect(sync.prepareForPush(makeSr([makeEntry({ audioBlobKey: 'fba_gone' })]))).rejects.toThrow('offline');
    });

    it('inlines a device recording into a share link', async () => {
        const sync = new FeedbackAudioSync(makeAdapter());
        const key = await deviceRecording('shared');

        const out = await sync.inlineForShare(makeSr([makeEntry({ audioBlobKey: key })]));

        expect(out.entries[0].audioDataUrl).toBe('data:audio/ogg;base64,' + btoa('shared'));
        expect(out.entries[0]).not.toHaveProperty('audioBlobKey');
    });
});

describe('FeedbackAudioSync.inlineForShare', () => {
    it('signs stored paths into audioDataUrl for a self-contained link', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([makeEntry({ audioStoragePath: 'user1/sr1/c1' })]);

        const out = await sync.inlineForShare(sr);

        expect(adapter.getFeedbackAudioSignedUrl).toHaveBeenCalledWith('user1/sr1/c1', expect.any(Number));
        expect(out.entries[0].audioDataUrl).toContain('https://example.com/user1/sr1/c1');
    });

    it('leaves entries that already carry base64 untouched', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([makeEntry({ audioDataUrl: DATA_URL, audioStoragePath: 'user1/sr1/c1' })]);

        const out = await sync.inlineForShare(sr);

        expect(out).toBe(sr);
        expect(adapter.getFeedbackAudioSignedUrl).not.toHaveBeenCalled();
    });
});

describe('FeedbackAudioSync.resolveUrl', () => {
    beforeEach(() => sessionStorage.clear());

    it('caches the signed URL in sessionStorage', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);

        const a = await sync.resolveUrl('user1/sr1/c1');
        const b = await sync.resolveUrl('user1/sr1/c1');

        expect(a).toBe(b);
        expect(adapter.getFeedbackAudioSignedUrl).toHaveBeenCalledTimes(1);
    });
});

describe('FeedbackAudioSync.resolvePortalUrl', () => {
    it('resolves through the service-role resolver, keyed by grade and criterion', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);

        const url = await sync.resolvePortalUrl('sr1', 'c1');

        expect(adapter.getPortalFeedbackAudioSignedUrl).toHaveBeenCalledWith('sr1', 'c1');
        expect(url).toBe('https://portal.example.com/sr1/c1?token=xyz');
    });

    it('returns an empty string when the resolver has no URL', async () => {
        const adapter = makeAdapter();
        adapter.getPortalFeedbackAudioSignedUrl = vi.fn(async () => null);
        const sync = new FeedbackAudioSync(adapter);

        expect(await sync.resolvePortalUrl('sr1', 'c1')).toBe('');
    });
});

describe('FeedbackAudioSync.prepareForPush guard', () => {
    it('checks the guard before each upload and stops at the first refusal', async () => {
        const adapter = makeAdapter();
        const sync = new FeedbackAudioSync(adapter);
        const sr = makeSr([
            makeEntry({ criterionId: 'c1', audioDataUrl: DATA_URL }),
            makeEntry({ criterionId: 'c2', audioDataUrl: 'data:audio/webm;base64,' + btoa('other-bytes') }),
        ]);
        let calls = 0;
        const guard = vi.fn(() => {
            if (++calls === 2) throw new Error('account changed');
        });

        await expect(sync.prepareForPush(sr, guard)).rejects.toThrow('account changed');

        expect(guard).toHaveBeenCalledTimes(2);
        expect(adapter.uploadFeedbackAudio).toHaveBeenCalledTimes(1);
    });

    it('does not call the guard when there is nothing to upload', async () => {
        const guard = vi.fn();
        const sr = makeSr([makeEntry()]);
        await new FeedbackAudioSync(makeAdapter()).prepareForPush(sr, guard);
        expect(guard).not.toHaveBeenCalled();
    });
});
