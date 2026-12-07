import { describe, expect, it } from 'vitest';
import type { TestQuestion } from '../types';
import { encodeAudioResponse } from './audioResponseCode';
import { markedReadAloudMeasures, readAloudAnswerPoints, readAloudSummary, withReadingMark } from './readAloud';

// Ten words, read in 30 seconds.
const question: TestQuestion = {
    id: 'q',
    type: 'read-aloud',
    prompt: 'Read the text aloud.',
    points: 4,
    readAloudPassage: 'Sam walks his dog to the park before school starts.',
    readAloudTimeLimit: 60,
};
const response = encodeAudioResponse({ dataUri: 'data:audio/webm;base64,AA', mimeType: 'audio/webm', durationSec: 30 });
const labels = { accuracy: 'accuracy', wcpm: 'WCPM' };

describe('withReadingMark', () => {
    it('sets, replaces and toggles off one code per word', () => {
        const sub = withReadingMark([], 2, 'sub');
        expect(sub).toEqual([{ wordIndex: 2, code: 'sub' }]);
        expect(withReadingMark(sub, 2, 'omit')).toEqual([{ wordIndex: 2, code: 'omit' }]);
        expect(withReadingMark(sub, 2, 'sub')).toEqual([]);
    });

    it('keeps an insertion beside the word code, toggles it alone and clears both', () => {
        const both = withReadingMark(withReadingMark([], 4, 'self-correct'), 4, 'insert');
        expect(both).toEqual([
            { wordIndex: 4, code: 'self-correct' },
            { wordIndex: 4, code: 'insert' },
        ]);
        expect(withReadingMark(both, 4, 'sub')).toEqual([
            { wordIndex: 4, code: 'insert' },
            { wordIndex: 4, code: 'sub' },
        ]);
        expect(withReadingMark(both, 4, 'insert')).toEqual([{ wordIndex: 4, code: 'self-correct' }]);
        expect(withReadingMark([...both, { wordIndex: 1, code: 'omit' }], 4, 'clear')).toEqual([
            { wordIndex: 1, code: 'omit' },
        ]);
    });
});

describe('read-aloud answer measures', () => {
    it('gives the points of the reading level', () => {
        expect(readAloudAnswerPoints(question, response, [], undefined)).toBe(4);
        expect(readAloudAnswerPoints(question, response, [{ wordIndex: 0, code: 'sub' }], undefined)).toBe(2);
        expect(
            readAloudAnswerPoints(
                question,
                response,
                [
                    { wordIndex: 0, code: 'sub' },
                    { wordIndex: 1, code: 'omit' },
                ],
                undefined
            )
        ).toBe(0);
    });

    it('is null until the teacher has marked a recording', () => {
        expect(markedReadAloudMeasures(question, { questionId: 'q', response })).toBeNull();
        expect(markedReadAloudMeasures(question, { questionId: 'q', response: '', readingMarks: [] })).toBeNull();
        expect(markedReadAloudMeasures(question, undefined)).toBeNull();
        expect(
            markedReadAloudMeasures(question, { questionId: 'q', response, readingMarks: [], lastWordIndex: 4 })
        ).toMatchObject({ attempted: 5, wcpm: 10 });
    });

    it('summarises accuracy and rate in one line', () => {
        const answer = { questionId: 'q', response, readingMarks: [{ wordIndex: 3, code: 'omit' as const }] };
        expect(readAloudSummary(question, answer, labels)).toBe('accuracy 90% · 18 WCPM');
        expect(readAloudSummary(question, { questionId: 'q', response }, labels)).toBeNull();
        const silent = encodeAudioResponse({
            dataUri: 'data:audio/webm;base64,AA',
            mimeType: 'audio/webm',
            durationSec: 0,
        });
        expect(readAloudSummary(question, { ...answer, response: silent }, labels)).toBe('accuracy 90%');
    });
});
