import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ScoreEntry, StudentRubric } from '../../types';
import { useFeedbackAudioDeviceStore, useHoldFeedbackAudio } from '../useFeedbackAudioDeviceStore';
import { markFeedbackAudioGradesErased, takeStrandedFeedbackAudio } from '../../services/feedbackAudioStore';

const store = vi.hoisted(() => ({
    storeFeedbackAudioAs: vi.fn(async (_key: string, _blob: Blob) => true),
    deleteFeedbackAudio: vi.fn(async (_keys: Iterable<string>): Promise<string[]> => []),
    pruneOrphanedFeedbackAudio: vi.fn(async (_keys: ReadonlySet<string>) => {}),
    release: vi.fn(),
    holdFeedbackAudio: vi.fn((_keys: readonly string[]) => store.release),
}));
vi.mock('../../services/feedbackAudioStore', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../services/feedbackAudioStore')>()),
    storeFeedbackAudioAs: store.storeFeedbackAudioAs,
    deleteFeedbackAudio: store.deleteFeedbackAudio,
    pruneOrphanedFeedbackAudio: store.pruneOrphanedFeedbackAudio,
    holdFeedbackAudio: store.holdFeedbackAudio,
}));
const cache = vi.hoisted(() => ({ rows: [] as StudentRubric[] }));
vi.mock('../../store/storage', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../store/storage')>()),
    loadCachedStudentRubrics: async () => cache.rows,
}));

const INLINE = 'data:audio/webm;base64,aGk=';

function entry(over: Partial<ScoreEntry> = {}): ScoreEntry {
    return { criterionId: 'c1', levelId: null, checkedSubItems: [], comment: '', ...over };
}
function grade(id: string, entries: ScoreEntry[]): StudentRubric {
    return {
        id,
        rubricId: 'r1',
        studentId: 's1',
        entries,
        createdAt: 'x',
        updatedAt: 'v1',
    } as unknown as StudentRubric;
}

beforeEach(() => {
    vi.clearAllMocks();
    store.storeFeedbackAudioAs.mockResolvedValue(true);
    cache.rows = [];
});

describe('useFeedbackAudioDeviceStore', () => {
    it('deletes the copy of a recording that was re-recorded while its move was being written', async () => {
        let release!: (ok: boolean) => void;
        store.storeFeedbackAudioAs.mockImplementationOnce(() => new Promise<boolean>((r) => (release = r)));
        const dispatch = vi.fn();
        const { rerender } = renderHook(({ grades }) => useFeedbackAudioDeviceStore(grades, dispatch), {
            initialProps: { grades: [grade('sr1', [entry({ audioDataUrl: INLINE })])] },
        });
        await waitFor(() => expect(store.storeFeedbackAudioAs).toHaveBeenCalledTimes(1));

        rerender({ grades: [grade('sr1', [entry({ audioBlobKey: 'fba_new' })])] });
        release(true);

        await waitFor(() => expect(store.deleteFeedbackAudio).toHaveBeenCalledWith(['fba_sr1.c1.v1']));
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('remembers a re-recorded copy it could not delete, so erasing its grade can retry it', async () => {
        let release!: (ok: boolean) => void;
        store.storeFeedbackAudioAs.mockImplementationOnce(() => new Promise<boolean>((r) => (release = r)));
        store.deleteFeedbackAudio.mockResolvedValueOnce(['fba_sr9.c1.v1']);
        const { rerender } = renderHook(({ grades }) => useFeedbackAudioDeviceStore(grades, vi.fn()), {
            initialProps: { grades: [grade('sr9', [entry({ audioDataUrl: INLINE })])] },
        });
        await waitFor(() => expect(store.storeFeedbackAudioAs).toHaveBeenCalledTimes(1));

        rerender({ grades: [grade('sr9', [entry({ audioBlobKey: 'fba_new' })])] });
        release(true);

        await waitFor(() => expect(store.deleteFeedbackAudio).toHaveBeenCalledWith(['fba_sr9.c1.v1']));
        await waitFor(() => expect(takeStrandedFeedbackAudio(['sr9'])).toEqual(['fba_sr9.c1.v1']));
        expect(takeStrandedFeedbackAudio(['sr9'])).toEqual([]);
    });

    it('does not write the recording of a grade erased while an earlier write was pending', async () => {
        let release!: (ok: boolean) => void;
        store.storeFeedbackAudioAs.mockImplementationOnce(() => new Promise<boolean>((r) => (release = r)));
        const dispatch = vi.fn();
        const grades = [
            grade('sr1', [entry({ audioDataUrl: INLINE })]),
            grade('sr-gone', [entry({ audioDataUrl: INLINE })]),
        ];
        renderHook(() => useFeedbackAudioDeviceStore(grades, dispatch));
        await waitFor(() => expect(store.storeFeedbackAudioAs).toHaveBeenCalledTimes(1));

        markFeedbackAudioGradesErased(['sr-gone']);
        release(true);

        await waitFor(() => expect(dispatch).toHaveBeenCalled());
        expect(store.storeFeedbackAudioAs).toHaveBeenCalledTimes(1);
        expect(dispatch.mock.calls[0][0].moves.map((m: { studentRubricId: string }) => m.studentRubricId)).toEqual([
            'sr1',
        ]);
    });

    it('moves saved inline recordings into the device store under a stable key', async () => {
        const dispatch = vi.fn();
        const grades = [grade('sr1', [entry({ audioDataUrl: INLINE }), entry({ criterionId: 'c2' })])];

        renderHook(() => useFeedbackAudioDeviceStore(grades, dispatch));

        await waitFor(() =>
            expect(dispatch).toHaveBeenCalledWith({
                type: 'FEEDBACK_AUDIO_STORED',
                moves: [
                    { studentRubricId: 'sr1', criterionId: 'c1', audioDataUrl: INLINE, audioBlobKey: 'fba_sr1.c1.v1' },
                ],
            })
        );
        expect(store.storeFeedbackAudioAs).toHaveBeenCalledTimes(1);
        expect(await store.storeFeedbackAudioAs.mock.calls[0][1].text()).toBe('hi');
    });

    it('leaves a recording inline when the store refuses it, without retrying every render', async () => {
        store.storeFeedbackAudioAs.mockResolvedValue(false);
        const dispatch = vi.fn();
        const grades = [grade('sr1', [entry({ audioDataUrl: INLINE })])];
        const { rerender } = renderHook(({ list }) => useFeedbackAudioDeviceStore(list, dispatch), {
            initialProps: { list: grades },
        });
        await waitFor(() => expect(store.storeFeedbackAudioAs).toHaveBeenCalledTimes(1));

        rerender({ list: [...grades] });

        await Promise.resolve();
        expect(store.storeFeedbackAudioAs).toHaveBeenCalledTimes(1);
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('prunes once at boot against the grades in state and in the device cache', async () => {
        cache.rows = [grade('cached', [entry({ audioBlobKey: 'fba_cached' })])];
        const grades = [grade('sr1', [entry({ audioBlobKey: 'fba_state' })])];
        const { rerender } = renderHook(({ list }) => useFeedbackAudioDeviceStore(list, vi.fn()), {
            initialProps: { list: grades },
        });

        await waitFor(() => expect(store.pruneOrphanedFeedbackAudio).toHaveBeenCalledTimes(1));
        expect(store.pruneOrphanedFeedbackAudio.mock.calls[0][0]).toEqual(new Set(['fba_state', 'fba_cached']));
        rerender({ list: [...grades] });
        await Promise.resolve();
        expect(store.pruneOrphanedFeedbackAudio).toHaveBeenCalledTimes(1);
    });
});

describe('useHoldFeedbackAudio', () => {
    it('holds the keys a draft refers to and releases them when they change or it closes', () => {
        const { rerender, unmount } = renderHook(({ entries }) => useHoldFeedbackAudio(entries), {
            initialProps: { entries: [entry({ audioBlobKey: 'fba_1' }), entry({ criterionId: 'c2' })] },
        });
        expect(store.holdFeedbackAudio).toHaveBeenCalledWith(['fba_1']);

        rerender({ entries: [entry({ audioBlobKey: 'fba_1' })] });
        expect(store.holdFeedbackAudio).toHaveBeenCalledTimes(1);

        rerender({ entries: [entry({ audioBlobKey: 'fba_2' })] });
        expect(store.release).toHaveBeenCalledTimes(1);
        expect(store.holdFeedbackAudio).toHaveBeenLastCalledWith(['fba_2']);

        unmount();
        expect(store.release).toHaveBeenCalledTimes(2);
    });
});
