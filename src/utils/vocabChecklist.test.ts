import { describe, expect, it } from 'vitest';
import type { CefrLevel, TestQuestion } from '../types';
import { vocabChecklistResult } from '../../supabase/functions/_shared/testScoring';
import {
    buildVocabChecklist,
    importVocabChecklistItems,
    importVocabFalseAlarmLimit,
    parseVocabWordLines,
    vocabProfileText,
    vocabWordLines,
    withVocabWords,
} from './vocabChecklist';
import { PSEUDOWORDS } from '../data/pseudowords';

const index = new Map<string, CefrLevel>([
    ['walk', 'A1'],
    ['walked', 'A1'],
    ['walking', 'A1'],
    ['cat', 'A1'],
    ['cats', 'A1'],
    ['hotel', 'A1'],
    ['house', 'A1'],
    ['journey', 'A2'],
    ['borrow', 'A2'],
    ['ancient', 'B1'],
    ["don't", 'A1'],
]);

describe('buildVocabChecklist', () => {
    const options = { bands: ['A1', 'A2'] as CefrLevel[], perBand: 5, pseudoRatio: 1 / 3, language: 'en', seed: 'q1' };

    it('takes base words of the chosen bands and mixes in pseudowords for the requested share', () => {
        const items = buildVocabChecklist(index, { ...options, firstLanguage: 'nl' });
        const real = items.filter((item) => !item.pseudo);
        expect(real.map((item) => item.word).sort()).toEqual(['borrow', 'cat', 'house', 'journey', 'walk']);
        expect(real.every((item) => item.band === 'A1' || item.band === 'A2')).toBe(true);
        const pseudo = items.filter((item) => item.pseudo);
        expect(pseudo).toHaveLength(3);
        expect(pseudo.every((item) => PSEUDOWORDS.en.includes(item.word) && item.band === undefined)).toBe(true);
        expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
    });

    it('is the same list, in the same order, for the same seed', () => {
        const words = (seed: string) => buildVocabChecklist(index, { ...options, seed }).map((item) => item.word);
        expect(words('q1')).toEqual(words('q1'));
    });

    it('keeps words Dutch shares unless no first language is given', () => {
        expect(buildVocabChecklist(index, options).some((item) => item.word === 'hotel')).toBe(true);
        expect(buildVocabChecklist(index, { ...options, pseudoRatio: 0 }).every((item) => !item.pseudo)).toBe(true);
    });
});

describe('word lines', () => {
    it('parses "word | band" lines and writes them back', () => {
        const lines = parseVocabWordLines('kitchen | a1\n\n journey|B2 \nladder | Z9');
        expect(lines).toEqual([{ word: 'kitchen', band: 'A1' }, { word: 'journey', band: 'B2' }, { word: 'ladder' }]);
        expect(
            vocabWordLines([
                { id: '1', word: 'kitchen', band: 'A1' },
                { id: '2', word: 'ladder' },
            ])
        ).toBe('kitchen | A1\nladder');
    });

    it('keeps the ids of words that stay and leaves the other list alone', () => {
        const question: TestQuestion = {
            id: 'q',
            type: 'vocab-checklist',
            prompt: '',
            points: 1,
            vocabChecklistItems: [
                { id: 'k', word: 'kitchen', band: 'A1' },
                { id: 'p', word: 'blorth', pseudo: true },
            ],
        };
        const next = withVocabWords(question, [{ word: 'kitchen', band: 'A2' }, { word: 'ladder' }], false);
        expect(next).toHaveLength(3);
        expect(next.find((item) => item.word === 'kitchen')).toEqual({ id: 'k', word: 'kitchen', band: 'A2' });
        expect(next.find((item) => item.word === 'blorth')).toEqual({ id: 'p', word: 'blorth', pseudo: true });
        expect(next.find((item) => item.word === 'ladder')?.id).not.toBe('k');
        expect(withVocabWords(question, [], true).some((item) => item.pseudo)).toBe(false);
    });
});

describe('import', () => {
    it('keeps valid words, bands and pseudo flags, with fresh ids for repeats', () => {
        const items = importVocabChecklistItems([
            { id: 'a', word: ' kitchen ', band: 'a1' },
            { id: 'a', word: 'blorth', pseudo: true, band: 'B1' },
            { word: '' },
            { word: 'ladder', band: 'X' },
            'nope',
        ]);
        expect(items).toHaveLength(3);
        expect(items?.[0]).toEqual({ id: 'a', word: 'kitchen', band: 'A1' });
        expect(items?.[1]).toMatchObject({ word: 'blorth', pseudo: true });
        expect(items?.[1].id).not.toBe('a');
        expect(items?.[1]).not.toHaveProperty('band');
        expect(items?.[2]).not.toHaveProperty('band');
        expect(importVocabChecklistItems([])).toBeUndefined();
        expect(importVocabFalseAlarmLimit(0.3)).toBe(0.3);
        expect(importVocabFalseAlarmLimit(30)).toBeUndefined();
    });
});

describe('vocabProfileText', () => {
    it('lists each band’s corrected score, then the false-alarm rate', () => {
        const question: TestQuestion = {
            id: 'q',
            type: 'vocab-checklist',
            prompt: '',
            points: 1,
            vocabChecklistItems: [
                { id: 'k', word: 'kitchen', band: 'A1' },
                { id: 'x', word: 'ladder' },
                { id: 'p', word: 'blorth', pseudo: true },
                { id: 'q', word: 'trindle', pseudo: true },
            ],
        };
        const result = vocabChecklistResult(question, '{"k":true,"x":true,"p":true}');
        expect(vocabProfileText(result, 'false alarms', 'no band')).toBe('A1 50% · no band 50% · false alarms 50%');
    });
});
