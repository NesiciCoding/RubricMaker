import type { MiscueCode, ReadingMark, TestAnswer, TestQuestion } from '../types';
import {
    READ_ALOUD_DEFAULT_SECONDS,
    readAloudMeasures,
    readAloudPoints,
    type ReadAloudMeasures,
} from '../../supabase/functions/_shared/testScoring';
import { parseAudioResponse } from './audioResponseCode';

/**
 * The marks after marking a word: a word carries one of substitution, omission or self-correction
 * (marking the same code again clears it); an insertion sits in the gap after the word and toggles on
 * its own; 'clear' removes both.
 */
export function withReadingMark(marks: ReadingMark[], wordIndex: number, action: MiscueCode | 'clear'): ReadingMark[] {
    if (action === 'clear') return marks.filter((m) => m.wordIndex !== wordIndex);
    if (action === 'insert') {
        const has = marks.some((m) => m.wordIndex === wordIndex && m.code === 'insert');
        return has
            ? marks.filter((m) => !(m.wordIndex === wordIndex && m.code === 'insert'))
            : [...marks, { wordIndex, code: 'insert' }];
    }
    const current = marks.find((m) => m.wordIndex === wordIndex && m.code !== 'insert');
    const others = marks.filter((m) => m.wordIndex !== wordIndex || m.code === 'insert');
    return current?.code === action ? others : [...others, { wordIndex, code: action }];
}

/** Accuracy and rate of one recording under the given marks. */
export function readAloudResponseMeasures(
    question: TestQuestion,
    response: string | undefined,
    marks: readonly ReadingMark[],
    lastWordIndex: number | undefined
): ReadAloudMeasures {
    return readAloudMeasures(question.readAloudPassage ?? '', marks, {
        lastWordIndex,
        durationSec: parseAudioResponse(response)?.durationSec,
        timeLimitSec: question.readAloudTimeLimit ?? READ_ALOUD_DEFAULT_SECONDS,
    });
}

/** The points the teacher's marks give: the accuracy share by reading level (see readAloudPoints). */
export function readAloudAnswerPoints(
    question: TestQuestion,
    response: string | undefined,
    marks: ReadingMark[],
    lastWordIndex: number | undefined
): number {
    return readAloudPoints(question.points, readAloudResponseMeasures(question, response, marks, lastWordIndex));
}

/** The measures of a marked answer; null until the teacher has marked it. */
export function markedReadAloudMeasures(
    question: TestQuestion,
    answer: TestAnswer | undefined
): ReadAloudMeasures | null {
    if (!answer?.readingMarks || !parseAudioResponse(answer.response)) return null;
    return readAloudResponseMeasures(question, answer.response, answer.readingMarks, answer.lastWordIndex);
}

/** "accuracy 96 % · 84 WCPM" style text for exports and grids; null until the answer is marked. */
export function readAloudSummary(
    question: TestQuestion,
    answer: TestAnswer | undefined,
    labels: { accuracy: string; wcpm: string }
): string | null {
    const measures = markedReadAloudMeasures(question, answer);
    if (!measures) return null;
    const parts = [`${labels.accuracy} ${Math.round(measures.accuracy * 100)}%`];
    if (measures.wcpm !== null) parts.push(`${Math.round(measures.wcpm)} ${labels.wcpm}`);
    return parts.join(' · ');
}
