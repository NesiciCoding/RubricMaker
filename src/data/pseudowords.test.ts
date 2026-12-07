import { describe, expect, it } from 'vitest';
import { CEFR_WORD_LEVELS } from './cefrLevels';
import { PSEUDOWORDS } from './pseudowords';

describe('PSEUDOWORDS', () => {
    it('holds no word of the CEFR index, and no duplicates', () => {
        for (const [language, words] of Object.entries(PSEUDOWORDS)) {
            expect(
                words.filter((word) => CEFR_WORD_LEVELS.has(word)),
                language
            ).toEqual([]);
            expect(new Set(words).size, language).toBe(words.length);
            expect(
                words.every((word) => /^[a-z]+$/.test(word)),
                language
            ).toBe(true);
        }
    });

    it('has enough English pseudowords for a full checklist', () => {
        expect(PSEUDOWORDS.en.length).toBeGreaterThanOrEqual(60);
    });
});
