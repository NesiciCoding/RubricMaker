import { useEffect, useMemo, useRef, type Dispatch } from 'react';
import type { ScoreEntry, StudentRubric } from '../types';
import type { FeedbackAudioMove } from '../context/storeCore';
import { dataUrlToBlob } from '../utils/fileToDataUrl';
import { loadCachedStudentRubrics, localDataGeneration } from '../store/storage';
import {
    deleteFeedbackAudio,
    holdFeedbackAudio,
    isFeedbackAudioGradeErased,
    migratedFeedbackAudioKey,
    pruneOrphanedFeedbackAudio,
    referencedFeedbackAudioKeys,
    storeFeedbackAudioAs,
    trackFeedbackAudioMigration,
    noteStrandedFeedbackAudio,
} from '../services/feedbackAudioStore';

/**
 * Keeps saved grades' voice feedback in the IndexedDB blob store rather than inline. A recording
 * still inline as base64 (cached before this existed, hydrated from a record an older client
 * pushed, or restored from a backup) is moved into the store and the entry keeps its key; one the
 * store can't take stays inline and is not retried this session. Once per session it also prunes
 * recordings no grade refers to, so a device that never syncs doesn't keep them forever.
 */
export function useFeedbackAudioDeviceStore(
    studentRubrics: StudentRubric[],
    dispatch: Dispatch<{ type: 'FEEDBACK_AUDIO_STORED'; moves: FeedbackAudioMove[] }>
): void {
    const attempted = useRef(new Set<string>());
    const latest = useRef(studentRubrics);
    useEffect(() => {
        latest.current = studentRubrics;
    }, [studentRubrics]);

    useEffect(() => {
        let cancelled = false;
        // The connected-session grade cache is still being read from IndexedDB at boot, so it is
        // read here too: a grade only that cache holds must count as referring to its recordings.
        void loadCachedStudentRubrics()
            .then((cached) => {
                if (cancelled) return;
                return pruneOrphanedFeedbackAudio(referencedFeedbackAudioKeys(latest.current, cached));
            })
            .catch(() => {
                // a stray recording costs storage quota, not correctness
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const pending: FeedbackAudioMove[] = [];
        for (const sr of studentRubrics) {
            for (const e of sr.entries) {
                if (!e.audioDataUrl?.startsWith('data:')) continue;
                const audioBlobKey = migratedFeedbackAudioKey(sr, e.criterionId);
                if (attempted.current.has(audioBlobKey)) continue;
                attempted.current.add(audioBlobKey);
                pending.push({
                    studentRubricId: sr.id,
                    criterionId: e.criterionId,
                    audioDataUrl: e.audioDataUrl,
                    audioBlobKey,
                });
            }
        }
        if (pending.length === 0) return;
        const generation = localDataGeneration();
        const batch = (async () => {
            const written: FeedbackAudioMove[] = [];
            for (const move of pending) {
                // Erased or wiped while earlier writes ran: writing it now would put the recording back.
                if (generation !== localDataGeneration() || isFeedbackAudioGradeErased(move.studentRubricId)) continue;
                const parsed = dataUrlToBlob(move.audioDataUrl);
                if (parsed && (await storeFeedbackAudioAs(move.audioBlobKey, parsed.blob))) written.push(move);
            }
            // The reducer takes a move only while the grade still holds that exact recording. A copy whose
            // move it won't take (re-recorded, removed, erased or wiped meanwhile) would otherwise stay.
            const moves = written.filter((move) => {
                if (generation !== localDataGeneration() || isFeedbackAudioGradeErased(move.studentRubricId))
                    return false;
                const sr = latest.current.find((g) => g.id === move.studentRubricId);
                return sr?.entries.some(
                    (e) => e.criterionId === move.criterionId && e.audioDataUrl === move.audioDataUrl
                );
            });
            const referenced = referencedFeedbackAudioKeys(latest.current);
            const rejected = written.filter((m) => !moves.includes(m) && !referenced.has(m.audioBlobKey));
            if (moves.length > 0) dispatch({ type: 'FEEDBACK_AUDIO_STORED', moves });
            if (rejected.length > 0) {
                const failed = new Set(await deleteFeedbackAudio(rejected.map((m) => m.audioBlobKey)));
                noteStrandedFeedbackAudio(
                    rejected
                        .filter((m) => failed.has(m.audioBlobKey))
                        .map((m) => ({ studentRubricId: m.studentRubricId, key: m.audioBlobKey }))
                );
            }
            // A hydrate may bring the same recording back inline; it maps onto the same blob again.
            for (const move of moves) attempted.current.delete(move.audioBlobKey);
        })().catch(() => {
            // a copy left behind costs storage quota; the next session's prune removes it
        });
        trackFeedbackAudioMigration(
            pending.map((m) => m.studentRubricId),
            batch
        );
    }, [studentRubrics, dispatch]);
}

/** Keeps the recordings an open, unsaved grade draft refers to from being pruned. */
export function useHoldFeedbackAudio(entries: readonly ScoreEntry[] | undefined): void {
    const joined = useMemo(
        () =>
            (entries ?? [])
                .map((e) => e.audioBlobKey)
                .filter(Boolean)
                .join('\n'),
        [entries]
    );
    useEffect(() => (joined ? holdFeedbackAudio(joined.split('\n')) : undefined), [joined]);
}
