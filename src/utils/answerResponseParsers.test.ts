import { describe, expect, it } from 'vitest';
import { parseCompositeAnswer, parseErrorPicks, parsePlacedWords } from './answerResponseParsers';

describe('answer response parsers', () => {
    it('reads well-formed responses', () => {
        expect(parseErrorPicks('{"0":"goes","2":""}')).toEqual({ 0: 'goes', 2: '' });
        expect(parsePlacedWords('["I","go"]')).toEqual(['I', 'go']);
    });

    it('treats wrong-shaped or malformed JSON as no answer', () => {
        for (const bad of ['', 'null', '5', '"x"', '[1]', '{nope']) {
            expect(parseErrorPicks(bad)).toEqual({});
        }
        for (const bad of ['', 'null', '{"0":"I"}', '5', '{nope']) {
            expect(parsePlacedWords(bad)).toEqual([]);
        }
        expect(parseErrorPicks('{"0":5}')).toEqual({ 0: '' });
        expect(parsePlacedWords('["I",3,null]')).toEqual(['I']);
    });
});

describe('parseCompositeAnswer', () => {
    const reason = {
        type: 'two-part',
        twoPart: { a: { prompt: '', options: [] }, b: { prompt: '', mode: 'reason' as const } },
    };
    const evidence = { ...reason, twoPart: { ...reason.twoPart, b: { prompt: '', mode: 'evidence' as const } } };

    it('reads both named parts, a single pick as a list of one', () => {
        expect(parseCompositeAnswer(reason, '{"a":"x","b":["r1","r2"]}')).toEqual({ a: ['x'], b: ['r1', 'r2'] });
        expect(parseCompositeAnswer(evidence, '{"a":["x"],"b":[0,3]}')).toEqual({ a: ['x'], b: [0, 3] });
    });

    it('treats bad JSON, missing keys and wrongly typed picks as empty', () => {
        expect(parseCompositeAnswer(reason, 'nope')).toEqual({ a: [], b: [] });
        expect(parseCompositeAnswer(reason, '{"b":"r1"}')).toEqual({ a: [], b: ['r1'] });
        expect(parseCompositeAnswer(evidence, '{"a":3,"b":["0"]}')).toEqual({ a: [], b: [] });
    });

    it('is null for a type that is not composite', () => {
        expect(parseCompositeAnswer({ type: 'cloze' }, '{"0":"x"}')).toBeNull();
    });
});
