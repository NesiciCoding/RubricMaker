import { describe, it, expect } from 'vitest';
import i18next from 'i18next';
import en from '../en.json';
import nl from '../nl.json';
import fr from '../fr.json';
import de from '../de.json';
import es from '../es.json';

const locales: Record<string, Record<string, unknown>> = { en, nl, fr, de, es };
const nonEnglish = ['nl', 'fr', 'de', 'es'] as const;

function flatten(obj: Record<string, unknown>, prefix = '', out: Record<string, string> = {}): Record<string, string> {
    for (const [key, value] of Object.entries(obj)) {
        const keyPath = prefix ? `${prefix}.${key}` : key;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            flatten(value as Record<string, unknown>, keyPath, out);
        } else if (typeof value === 'string') {
            out[keyPath] = value;
        }
    }
    return out;
}

function placeholders(value: string): string[] {
    return [...new Set([...value.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((match) => match[1]))].sort();
}

// Examples that intentionally keep English syntax/content across locales.
const ALLOWED_ENGLISH_IDENTICAL = new Set([
    'tests.proofread_placeholder',
    'tests.translation_answers_placeholder',
    'tests.error_passage_placeholder',
    'tests.builder_targets_placeholder',
    'tests.kwt_answers_placeholder',
    'speaking.elapsed_time',
]);

const enFlat = flatten(en);

describe('locale interpolation parity', () => {
    for (const lang of nonEnglish) {
        it(`${lang}.json uses the same interpolation variables as en.json`, () => {
            const flat = flatten(locales[lang]);
            const mismatches: string[] = [];
            for (const [key, value] of Object.entries(enFlat)) {
                if (typeof flat[key] !== 'string') continue;
                const expected = placeholders(value);
                const actual = placeholders(flat[key]);
                if (expected.join(',') !== actual.join(',')) {
                    mismatches.push(`${key}: en[${expected.join(',')}] ${lang}[${actual.join(',')}]`);
                }
            }
            expect(mismatches).toEqual([]);
        });
    }

    it('interpolates tests.cloze_gap_preview in every locale', async () => {
        for (const lang of Object.keys(locales)) {
            const i18n = i18next.createInstance();
            await i18n.init({ lng: lang, resources: { [lang]: { translation: locales[lang] } } });
            const text = i18n.t('tests.cloze_gap_preview', { count: 3 });
            expect(text).toContain('3');
            expect(text).not.toContain('{{');
        }
    });

    it('keeps the literal cloze gap example in the formatting docs in every locale', async () => {
        for (const lang of Object.keys(locales)) {
            const i18n = i18next.createInstance();
            await i18n.init({ lng: lang, resources: { [lang]: { translation: locales[lang] } } });
            const example = `{{${i18n.t('docs.gr_test_rich_authoring_item_cloze_formatting_example')}}}`;
            const text = i18n.t('docs.gr_test_rich_authoring_item_cloze_formatting', { gapExample: example });
            expect(text).toContain(example);
            expect(text).not.toContain('{{gapExample}}');
        }
    });
});

describe('long untranslated strings', () => {
    it('has no English strings of 25+ characters left identical in all four non-English locales', () => {
        const flats = Object.fromEntries(nonEnglish.map((lang) => [lang, flatten(locales[lang])]));
        const untranslated = Object.entries(enFlat)
            .filter(
                ([key, value]) =>
                    value.length >= 25 &&
                    !ALLOWED_ENGLISH_IDENTICAL.has(key) &&
                    nonEnglish.every((lang) => flats[lang][key] === value)
            )
            .map(([key]) => key);
        expect(untranslated).toEqual([]);
    });
});
