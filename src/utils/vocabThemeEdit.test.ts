import { describe, it, expect } from 'vitest';
import { DEFAULT_VOCAB_THEME_CATEGORIES } from '../data/vocabThemes';
import {
    addVocabCategory,
    addVocabTheme,
    parseVocabThemesJson,
    removeVocabCategory,
    removeVocabTheme,
    updateVocabCategory,
    updateVocabTheme,
} from './vocabThemeEdit';

describe('vocabThemeEdit', () => {
    it('adds a category and a theme, ignoring blank names', () => {
        expect(addVocabCategory([], '  ')).toEqual([]);
        const cats = addVocabCategory([], 'Sports');
        expect(cats).toHaveLength(1);
        expect(cats[0]).toMatchObject({ labelEn: 'Sports', labelNl: 'Sports', items: [] });
        expect(addVocabTheme(cats, cats[0].id, '')).toBe(cats);
        const withTheme = addVocabTheme(cats, cats[0].id, ' Football ');
        expect(withTheme[0].items[0]).toMatchObject({ labelEn: 'Football', labelNl: 'Football' });
    });

    it('renames, recolours and removes without touching the rest', () => {
        const [a, b] = DEFAULT_VOCAB_THEME_CATEGORIES;
        const list = [a, b];
        const renamed = updateVocabCategory(list, a.id, { labelNl: 'Anders' });
        expect(renamed[0].labelNl).toBe('Anders');
        expect(renamed[1]).toBe(b);
        const themeId = a.items[0].id;
        expect(updateVocabTheme(list, themeId, { labelEn: 'X' })[0].items[0].labelEn).toBe('X');
        expect(removeVocabTheme(list, themeId)[0].items.map((i) => i.id)).not.toContain(themeId);
        expect(removeVocabCategory(list, a.id)).toEqual([b]);
    });

    it('round-trips the starter set through JSON', () => {
        const parsed = parseVocabThemesJson(JSON.stringify({ vocabThemes: DEFAULT_VOCAB_THEME_CATEGORIES }));
        expect(parsed).toEqual(
            DEFAULT_VOCAB_THEME_CATEGORIES.map((c) => ({
                ...c,
                items: c.items.map(({ id, labelEn, labelNl }) => ({ id, labelEn, labelNl })),
            }))
        );
    });

    it('rejects malformed or duplicate-id input', () => {
        expect(parseVocabThemesJson('not json')).toBeNull();
        expect(parseVocabThemesJson('{"a":1}')).toBeNull();
        expect(parseVocabThemesJson('[{"id":"c","labelEn":"A"}]')).toBeNull();
        const dup = [{ id: 'c', labelEn: 'A', items: [{ id: 'c', labelEn: 'B' }] }];
        expect(parseVocabThemesJson(JSON.stringify(dup))).toBeNull();
    });

    it('falls back to English for a missing Dutch name and a bad colour', () => {
        const raw = [{ id: 'c', labelEn: 'A', color: 'red', items: [{ id: 'i', labelEn: 'B' }] }];
        const [cat] = parseVocabThemesJson(JSON.stringify(raw))!;
        expect(cat.labelNl).toBe('A');
        expect(cat.color).toBe('#2563eb');
        expect(cat.items[0].labelNl).toBe('B');
    });
});
