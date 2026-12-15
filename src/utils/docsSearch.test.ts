import { describe, expect, it } from 'vitest';
import { countDocsMatches, findDocsMatchRanges, normalizeDocsQuery } from './docsSearch';

describe('docsSearch', () => {
    it('normalizes case, accents and inner whitespace of the query', () => {
        expect(normalizeDocsQuery('  Résultats   DU  test ')).toBe('resultats du test');
        expect(normalizeDocsQuery('')).toBe('');
    });

    it('counts case- and accent-insensitive matches without overlap', () => {
        expect(countDocsMatches('Les résultats, puis RESULTATS', normalizeDocsQuery('résultats'))).toBe(2);
        expect(countDocsMatches('aaaa', 'aa')).toBe(2);
        expect(countDocsMatches('anything', '')).toBe(0);
    });

    it('maps ranges back to offsets in the original text', () => {
        const text = 'Die Übersicht: übersicht';
        const ranges = findDocsMatchRanges(text, normalizeDocsQuery('ubersicht'));
        expect(ranges.map(([start, end]) => text.slice(start, end))).toEqual(['Übersicht', 'übersicht']);
    });

    it('keeps a decomposed accent inside the match instead of splitting it off', () => {
        const decomposed = 'cafe' + String.fromCharCode(0x301);
        const text = `${decomposed} and caf${String.fromCharCode(0xe9)}`;
        const ranges = findDocsMatchRanges(text, 'cafe');
        expect(ranges.map(([start, end]) => text.slice(start, end))).toEqual([
            decomposed,
            `caf${String.fromCharCode(0xe9)}`,
        ]);
    });
});
