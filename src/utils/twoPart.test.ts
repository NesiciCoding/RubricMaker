import { describe, expect, it } from 'vitest';
import type { TestQuestion } from '../types';
import { markSentences, twoPartSubQuestion, twoPartSubValue, withTwoPartSubValue } from './twoPart';

const reason: TestQuestion = {
    id: 'q',
    type: 'two-part',
    prompt: 'Read the claim.',
    points: 2,
    twoPart: {
        a: { prompt: 'True?', options: [{ id: 'y', text: 'Yes', isCorrect: true }] },
        b: { prompt: 'Why?', mode: 'reason', multi: true, options: [{ id: 'r', text: 'R', isCorrect: true }] },
    },
};
const evidence: TestQuestion = {
    ...reason,
    twoPart: {
        ...reason.twoPart!,
        b: { prompt: 'Which line?', mode: 'evidence', hotTextPassage: '[[One.]] [[Two.]]' },
    },
};

describe('twoPartSubQuestion', () => {
    it('shows each part as the plain type it looks like', () => {
        expect(twoPartSubQuestion(reason, 'a')).toMatchObject({ id: 'q:a', type: 'multiple-choice', prompt: 'True?' });
        expect(twoPartSubQuestion(reason, 'b')).toMatchObject({ type: 'multiple-response', prompt: 'Why?' });
        expect(twoPartSubQuestion(evidence, 'b')).toMatchObject({
            type: 'hot-text',
            hotTextPassage: '[[One.]] [[Two.]]',
        });
    });
});

describe('two-part sub-values', () => {
    it('reads and writes each part without touching the other', () => {
        let response = withTwoPartSubValue(reason, '', 'b', '["r"]');
        expect(response).toBe('{"b":["r"]}');
        response = withTwoPartSubValue(reason, response, 'a', 'y');
        expect(JSON.parse(response)).toEqual({ a: 'y', b: ['r'] });
        expect(twoPartSubValue(reason, response, 'a')).toBe('y');
        expect(twoPartSubValue(reason, response, 'b')).toBe('["r"]');
        const picked = withTwoPartSubValue(evidence, response, 'b', '[1]');
        expect(JSON.parse(picked)).toEqual({ a: 'y', b: [1] });
        expect(twoPartSubValue(evidence, picked, 'b')).toBe('[1]');
        expect(twoPartSubValue(evidence, '', 'b')).toBe('');
        expect(withTwoPartSubValue(reason, '{"a":"y"}', 'a', '')).toBe('');
    });
});

describe('markSentences', () => {
    it('marks every sentence and leaves the spacing and line breaks alone', () => {
        expect(markSentences('Tom sat alone. "Go away!" he said.\nThen he cried')).toBe(
            '[[Tom sat alone.]] [["Go away!"]] [[he said.]]\n[[Then he cried]]'
        );
    });

    it('leaves a passage that already marks fragments as it is', () => {
        expect(markSentences('[[One.]] Two.')).toBe('[[One.]] Two.');
    });
});
