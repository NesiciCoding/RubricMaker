// Domain model types, one file per domain. Import from 'src/types' (this barrel), not the files.

import type { CertaintyLevel, ConfidenceMode } from '@shared/testScoring.ts';
export type { MiscueCode, ReadingMark } from '@shared/testScoring.ts';
export type {
    EiSentence,
    RateCriterion,
    RateSampleSpec,
    GjtItem,
    GapWordLimit,
    ImageLabelMode,
    ImageLabelRect,
    ImageLabelZoneSpec as ImageLabelZone,
    NumberLineBand,
    NumberLineScale,
    NumberLineTargetSpec as NumberLineTarget,
} from '@shared/testScoring.ts';
export type { CertaintyLevel, ConfidenceMode };

export * from './analytics';
export * from './cefr';
export * from './documentMarks';
export * from './essays';
export * from './flashcards';
export * from './languageProfile';
export * from './liveWriting';
export * from './platform';
export * from './roster';
export * from './rubric';
export * from './scans';
export * from './speaking';
export * from './tests';
