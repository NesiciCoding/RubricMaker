import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ScoreEntry, StudentRubric } from '../../types';
import * as media from '../mediaStore';
import {
    checkFeedbackAudioStore,
    clearFeedbackAudioBlobs,
    deleteFeedbackAudio,
    feedbackAudioNeedsInline,
    isFeedbackAudioGradeErased,
    markFeedbackAudioGradesErased,
    readFeedbackAudioBlob,
    getFeedbackAudioBlob,
    holdFeedbackAudio,
    inlineDeviceFeedbackAudio,
    migratedFeedbackAudioKey,
    pruneOrphanedFeedbackAudio,
    referencedFeedbackAudioKeys,
    storeFeedbackAudio,
    storeFeedbackAudioAs,
} from '../feedbackAudioStore';
import { addToPendingQueue } from '../../store/storage';

vi.mock('../mediaStore', async () => (await import('../../test-utils/memoryMediaStore')).memoryMediaStore());

const records = (media as unknown as { records: Map<string, media.MediaRecord> }).records;
const DAY = 24 * 60 * 60 * 1000;

function grade(id: string, entries: Partial<ScoreEntry>[]): StudentRubric {
    return {
        id,
        rubricId: 'r1',
        studentId: 's1',
        entries: entries.map((e, i) => ({
            criterionId: `c${i}`,
            levelId: null,
            checkedSubItems: [],
            comment: '',
            ...e,
        })),
        createdAt: '2026-01-01',
        updatedAt: '2026-01-02T10:00:00.000Z',
    } as unknown as StudentRubric;
}

/** A blob stored by an earlier session: not protected as written in this one, and past the grace period. */
function oldBlob(id: string) {
    records.set(id, { id, blob: new Blob(['old']), mimeType: 'audio/webm', createdAt: new Date(0).toISOString() });
}

beforeEach(() => {
    records.clear();
    localStorage.clear();
});

describe('feedbackAudioStore', () => {
    it('stores a recording under a fresh namespaced key and reads it back', async () => {
        const key = await storeFeedbackAudio(new Blob(['voice'], { type: 'audio/webm' }));

        expect(key).toMatch(/^fba_/);
        expect(await (await getFeedbackAudioBlob(key!))!.text()).toBe('voice');
    });

    it('reports a failed write as no key, so the caller keeps the audio inline', async () => {
        vi.spyOn(media, 'putBlob').mockRejectedValueOnce(new Error('quota'));
        expect(await storeFeedbackAudio(new Blob(['voice']))).toBeNull();
    });

    it('reads strictly for an upload, but a reader sees a failed read as no recording', async () => {
        vi.stubGlobal('indexedDB', {});
        const read = vi.spyOn(media, 'getBlob').mockRejectedValue(new Error('read failed'));
        try {
            await expect(readFeedbackAudioBlob('fba_k')).rejects.toThrow('read failed');
            expect(await getFeedbackAudioBlob('fba_k')).toBeNull();
        } finally {
            read.mockRestore();
            vi.unstubAllGlobals();
        }
    });

    it('needs inline recordings without a device store, and after the store refused a write', async () => {
        expect(feedbackAudioNeedsInline()).toBe(true);
        vi.stubGlobal('indexedDB', {});
        try {
            await checkFeedbackAudioStore();
            expect(feedbackAudioNeedsInline()).toBe(false);
            expect(records.size).toBe(0);

            vi.spyOn(media, 'putBlob').mockRejectedValueOnce(new Error('quota'));
            await checkFeedbackAudioStore();
            expect(feedbackAudioNeedsInline()).toBe(true);

            await storeFeedbackAudio(new Blob(['voice']));
            expect(feedbackAudioNeedsInline()).toBe(false);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('remembers erased grades so a pending migration skips them', () => {
        expect(isFeedbackAudioGradeErased('sr-erased')).toBe(false);
        markFeedbackAudioGradesErased(['sr-erased']);
        expect(isFeedbackAudioGradeErased('sr-erased')).toBe(true);
    });

    it('derives a stable migration key from the saved version', () => {
        const sr = grade('sr1', [{}]);
        expect(migratedFeedbackAudioKey(sr, 'c0')).toBe(migratedFeedbackAudioKey({ ...sr }, 'c0'));
        expect(migratedFeedbackAudioKey(sr, 'c0')).not.toBe(
            migratedFeedbackAudioKey({ ...sr, updatedAt: '2026-02-01' }, 'c0')
        );
    });

    it('collects the keys grades refer to', () => {
        const keys = referencedFeedbackAudioKeys(
            [grade('a', [{ audioBlobKey: 'fba_1' }, {}])],
            [grade('b', [{ audioBlobKey: 'fba_2' }])]
        );
        expect(keys).toEqual(new Set(['fba_1', 'fba_2']));
    });

    describe('pruneOrphanedFeedbackAudio', () => {
        it('deletes old recordings no grade refers to and leaves other namespaces alone', async () => {
            oldBlob('fba_orphan');
            oldBlob('fba_kept');
            oldBlob('att_file');
            oldBlob('recording-1');

            await pruneOrphanedFeedbackAudio(new Set(['fba_kept']));

            expect([...records.keys()].sort()).toEqual(['att_file', 'fba_kept', 'recording-1']);
        });

        it('keeps a recording younger than a day, which a draft in another tab may hold', async () => {
            records.set('fba_recent', {
                id: 'fba_recent',
                blob: new Blob(['x']),
                mimeType: 'audio/webm',
                createdAt: new Date(Date.now() - DAY / 2).toISOString(),
            });
            await pruneOrphanedFeedbackAudio(new Set());
            expect(records.has('fba_recent')).toBe(true);
            await pruneOrphanedFeedbackAudio(new Set(), Date.now() + DAY);
            expect(records.has('fba_recent')).toBe(false);
        });

        it('keeps a recording made in this session', async () => {
            const key = (await storeFeedbackAudio(new Blob(['x'])))!;
            await pruneOrphanedFeedbackAudio(new Set(), Date.now() + 2 * DAY);
            expect(records.has(key)).toBe(true);
        });

        it('keeps a recording an open draft holds, until it is released', async () => {
            oldBlob('fba_draft');
            const release = holdFeedbackAudio(['fba_draft']);
            await pruneOrphanedFeedbackAudio(new Set());
            expect(records.has('fba_draft')).toBe(true);
            release();
            await pruneOrphanedFeedbackAudio(new Set());
            expect(records.has('fba_draft')).toBe(false);
        });

        it('keeps a recording a grade in the pending sync queue refers to', async () => {
            oldBlob('fba_queued');
            addToPendingQueue({
                entity: 'studentRubric',
                action: 'upsert',
                payload: grade('sr-q', [{ audioBlobKey: 'fba_queued' }]),
                entityId: 'sr-q',
            });
            await pruneOrphanedFeedbackAudio(new Set());
            expect(records.has('fba_queued')).toBe(true);
        });
    });

    it('deletes given recordings and wipes only this namespace on clear', async () => {
        oldBlob('fba_a');
        oldBlob('fba_b');
        oldBlob('att_file');
        await deleteFeedbackAudio(['fba_a']);
        expect(records.has('fba_a')).toBe(false);

        await clearFeedbackAudioBlobs();
        expect([...records.keys()]).toEqual(['att_file']);
    });

    it('waits for a write still in flight before wiping, so it cannot commit afterwards', async () => {
        const original = media.putBlob;
        let resume!: () => void;
        const paused = new Promise<void>((r) => (resume = r));
        vi.spyOn(media, 'putBlob').mockImplementationOnce(async (...args) => {
            await paused;
            return original(...args);
        });
        const stored = storeFeedbackAudio(new Blob(['old account']));

        const cleared = clearFeedbackAudioBlobs();
        resume();
        await Promise.all([stored, cleared]);

        expect([...records.keys()].filter((k) => k.startsWith('fba_'))).toEqual([]);
    });

    it('waits for every overlapping write to the same key before wiping, not only the latest', async () => {
        const original = media.putBlob;
        let resumeFirst!: () => void;
        const firstPaused = new Promise<void>((r) => (resumeFirst = r));
        vi.spyOn(media, 'putBlob').mockImplementationOnce(async (...args) => {
            await firstPaused;
            return original(...args);
        });
        const first = storeFeedbackAudioAs('fba_same', new Blob(['first']));
        await storeFeedbackAudioAs('fba_same', new Blob(['second']));

        const cleared = clearFeedbackAudioBlobs();
        await new Promise((r) => setTimeout(r, 0));
        resumeFirst();
        await Promise.all([first, cleared]);

        expect(records.has('fba_same')).toBe(false);
    });

    it('reports the recordings it could not delete', async () => {
        await storeFeedbackAudioAs('fba_a', new Blob(['a']));
        await storeFeedbackAudioAs('fba_b', new Blob(['b']));
        vi.spyOn(media, 'deleteBlob').mockRejectedValueOnce(new Error('blocked'));

        expect(await deleteFeedbackAudio(['fba_a', 'fba_b'])).toEqual(['fba_a']);
        expect(records.has('fba_b')).toBe(false);
    });

    it('inlines device recordings for a record that leaves the device', async () => {
        await storeFeedbackAudioAs('fba_k', new Blob(['hi'], { type: 'audio/webm' }));
        const sr = grade('sr1', [{ audioBlobKey: 'fba_k' }, { audioBlobKey: 'fba_gone' }, { comment: 'x' }]);

        const out = await inlineDeviceFeedbackAudio(sr);

        expect(out.entries[0]).not.toHaveProperty('audioBlobKey');
        expect(out.entries[0].audioDataUrl).toBe('data:audio/webm;base64,' + btoa('hi'));
        expect(out.entries[1]).not.toHaveProperty('audioBlobKey');
        expect(out.entries[1].audioDataUrl).toBeUndefined();
        expect(out.entries[2]).toBe(sr.entries[2]);
        const plain = grade('sr2', [{}]);
        expect(await inlineDeviceFeedbackAudio(plain)).toBe(plain);
    });
});
