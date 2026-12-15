import type { Rubric, ScoreEntry } from './rubric';

export type PronunciationErrorType =
    'word_stress' | 'sentence_stress' | 'th_sound' | 'connected_speech' | 'vowel_sound' | 'final_consonant';

export interface PronunciationMark {
    errorType: PronunciationErrorType;
    note?: string;
}

/** Metadata for an audio/video recording attached to a SpeakingSession. The blob itself lives only in IndexedDB (mediaStore). */
export interface SessionRecording {
    id: string;
    mediaType: 'audio' | 'video';
    mimeType: string;
    durationSec: number;
    sizeBytes: number;
    createdAt: string;
    storagePath?: string;
    synced?: boolean;
}

export interface SpeakingSession {
    id: string;
    rubricId: string;
    studentId: string;
    /** Ungraded, retakeable practice attempt vs. the graded one; undefined = assessment (back-compat) */
    mode?: 'practice' | 'assessment';
    /** Teacher-configured speaking time limit in seconds */
    durationSeconds: number;
    /** Actual elapsed time when the session was stopped */
    elapsedSeconds: number;
    pronunciationMarks: PronunciationMark[];
    entries: ScoreEntry[];
    overallComment: string;
    gradedAt: string;
    rubricSnapshot?: Rubric;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    recordings?: SessionRecording[];
}
