import { describe, expect, it } from 'vitest';
import { MARK_GLYPHS } from './markGlyphs';
import {
    familyForShortcut,
    familyLabelKey,
    getGlyph,
    getSymbol,
    operationFor,
    PROOF_MARK_FAMILIES,
    PROOF_MARK_FAMILY_SHORTCUTS,
    PROOF_MARK_IDS,
    PROOF_MARKS,
    shortcutFor,
    symbolsByFamily,
    type ProofMarkFamily,
} from './proofMarks';
import en from '../locales/en.json';
import nl from '../locales/nl.json';
import fr from '../locales/fr.json';
import de from '../locales/de.json';
import es from '../locales/es.json';

const LOCALES: Record<string, Record<string, unknown>> = { en, nl, fr, de, es };

const OPERATIONS = [
    'deleteRange',
    'insertText',
    'splitBlock',
    'transposeRanges',
    'replaceRange',
    'setMark',
    'setBlockAttr',
    'setTextCase',
];

const ENTRIES = PROOF_MARK_IDS.map((id) => PROOF_MARKS[id]);

const PALETTE_KEYS = [
    'label',
    'codeField',
    'codePlaceholder',
    'codeHint',
    'codeResolved',
    'codeNoMatch',
    'codeAmbiguous',
    'codeApplied',
    'needSelection',
    'shortcut',
];

function resolve(bundle: Record<string, unknown>, key: string): unknown {
    return key
        .split('.')
        .reduce<unknown>(
            (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
            bundle
        );
}

describe('proofMarks registry', () => {
    it('registers the 19 seed symbols with unique ids', () => {
        expect(ENTRIES).toHaveLength(19);
        expect(new Set(PROOF_MARK_IDS).size).toBe(19);
        // The key is the id: a renamed key must not leave the stored id behind.
        for (const id of PROOF_MARK_IDS) expect(PROOF_MARKS[id].id, id).toBe(id);
    });

    it('covers exactly the glyphs the glyph table draws', () => {
        expect([...PROOF_MARK_IDS].sort()).toEqual((Object.keys(MARK_GLYPHS) as string[]).sort());
    });

    it('resolves every symbol to a glyph of a known kind', () => {
        for (const mark of ENTRIES) {
            const glyph = MARK_GLYPHS[mark.glyph];
            expect(glyph, mark.id).toBeDefined();
            expect(['stroke', 'letter'], mark.id).toContain(glyph.kind);
        }
    });

    it('maps every symbol to an operation or explicitly to advisory', () => {
        for (const mark of ENTRIES) {
            if (mark.family === 'advisory') {
                expect(mark.operation, mark.id).toBeNull();
            } else {
                expect(OPERATIONS, mark.id).toContain(mark.operation);
            }
        }
        expect(ENTRIES.filter((mark) => mark.family === 'advisory').map((mark) => mark.id)).toEqual(['query']);
    });

    it('groups every symbol into a declared family that the palette can render', () => {
        for (const mark of ENTRIES) {
            expect(PROOF_MARK_FAMILIES, mark.id).toContain(mark.family);
        }
        const used = new Set<ProofMarkFamily>(ENTRIES.map((mark) => mark.family));
        for (const family of PROOF_MARK_FAMILIES) {
            expect(used.has(family), family).toBe(true);
        }
        expect(used.size).toBe(PROOF_MARK_FAMILIES.length);
    });

    it('names every symbol and every family in all five locales', () => {
        for (const [lang, bundle] of Object.entries(LOCALES)) {
            for (const mark of ENTRIES) {
                const label = resolve(bundle, mark.labelKey);
                expect(typeof label, `${lang}: ${mark.labelKey}`).toBe('string');
                expect((label as string).trim().length, `${lang}: ${mark.labelKey}`).toBeGreaterThan(0);
            }
            for (const family of PROOF_MARK_FAMILIES) {
                expect(typeof resolve(bundle, `proofMarks.families.${family}`), `${lang}: ${family}`).toBe('string');
            }
        }
    });
});

describe('palette shortcuts', () => {
    it('gives every family its own digit, in palette order', () => {
        expect(PROOF_MARK_FAMILIES.map((family) => shortcutFor(family))).toEqual(['1', '2', '3', '4', '5', '6']);
        expect(Object.keys(PROOF_MARK_FAMILY_SHORTCUTS)).toHaveLength(PROOF_MARK_FAMILIES.length);
        expect(new Set(PROOF_MARK_FAMILIES.map((family) => shortcutFor(family))).size).toBe(PROOF_MARK_FAMILIES.length);
    });

    it('resolves a digit back to its family and refuses a digit nobody claimed', () => {
        for (const family of PROOF_MARK_FAMILIES) {
            expect(familyForShortcut(shortcutFor(family)), family).toBe(family);
        }
        expect(familyForShortcut('9')).toBeNull();
        expect(familyForShortcut('')).toBeNull();
    });

    it('names the locale key of every family', () => {
        for (const family of PROOF_MARK_FAMILIES) {
            expect(familyLabelKey(family)).toBe(`proofMarks.families.${family}`);
        }
    });
});

describe('palette locales', () => {
    it('names the palette in all five locales', () => {
        for (const [lang, bundle] of Object.entries(LOCALES)) {
            for (const key of PALETTE_KEYS) {
                const value = resolve(bundle, `proofMarks.palette.${key}`);
                expect(typeof value, `${lang}: proofMarks.palette.${key}`).toBe('string');
                expect((value as string).trim().length, `${lang}: proofMarks.palette.${key}`).toBeGreaterThan(0);
            }
        }
    });

    it('keeps the code hint and the shortcut placeholders, so the UI can fill them', () => {
        for (const [lang, bundle] of Object.entries(LOCALES)) {
            expect(resolve(bundle, 'proofMarks.palette.codeResolved'), lang).toContain('{{symbol}}');
            expect(resolve(bundle, 'proofMarks.palette.shortcut'), lang).toContain('{{family}}');
            expect(resolve(bundle, 'proofMarks.palette.shortcut'), lang).toContain('{{key}}');
        }
    });
});

describe('proofMarks accessors', () => {
    it('resolves every known id to its own entry, glyph and operation', () => {
        for (const id of PROOF_MARK_IDS) {
            expect(getSymbol(id), id).toBe(PROOF_MARKS[id]);
            expect(getGlyph(id), id).toBe(MARK_GLYPHS[PROOF_MARKS[id].glyph]);
            expect(operationFor(id), id).toBe(PROOF_MARKS[id].operation);
        }
    });

    it('falls back to the advisory query mark for an id this build no longer ships', () => {
        const stale = 'stet';
        expect(getSymbol(stale)).toBe(PROOF_MARKS.query);
        expect(getSymbol(stale).family).toBe('advisory');
        expect(getSymbol(stale).operation).toBeNull();
        expect(operationFor(stale)).toBeNull();
        expect(getGlyph(stale)).toBe(MARK_GLYPHS.query);
    });

    it('does not resolve an inherited name such as "constructor" to something other than a symbol', () => {
        const prototypePolluting = 'constructor';
        expect(getSymbol(prototypePolluting)).toBe(PROOF_MARKS.query);
        expect(operationFor(prototypePolluting)).toBeNull();
        expect(getGlyph(prototypePolluting)).toBe(MARK_GLYPHS.query);
    });

    it('groups the palette by family in palette order, each symbol exactly once', () => {
        const groups = symbolsByFamily();
        expect(groups.map((group) => group.family)).toEqual([...PROOF_MARK_FAMILIES]);
        expect(groups.map((group) => group.symbols.length)).toEqual([2, 6, 2, 5, 3, 1]);
        for (const group of groups) {
            for (const mark of group.symbols) expect(mark.family, mark.id).toBe(group.family);
        }
        const ids = groups.flatMap((group) => group.symbols.map((mark) => mark.id));
        expect(ids.slice().sort()).toEqual([...PROOF_MARK_IDS].sort());
    });
});
