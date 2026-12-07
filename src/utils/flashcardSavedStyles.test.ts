import { describe, it, expect } from 'vitest';
import type { FlashcardStyle, SavedFlashcardStyle } from '../types';
import { getFlashcardStylePreset } from '../data/flashcardStyles';
import {
    MAX_FLASHCARD_STYLE_NAME,
    MAX_SAVED_FLASHCARD_STYLES,
    applySavedFlashcardStyle,
    deleteSavedFlashcardStyle,
    flashcardStyleOrigin,
    newDeckFlashcardStyle,
    renameSavedFlashcardStyle,
    saveFlashcardStyle,
    savedFlashcardStyles,
    updateSavedFlashcardStyle,
} from './flashcardSavedStyles';
import { isFlashcardStyleEdited, resolveFlashcardStyle, storedFlashcardStyle } from './flashcardStyle';

const bold = getFlashcardStylePreset('bold');
const mine: SavedFlashcardStyle = { id: 'a', name: 'Mine', style: { ...bold, align: 'start' } };

describe('savedFlashcardStyles', () => {
    it('is empty without saved styles', () => {
        expect(savedFlashcardStyles({})).toEqual([]);
        expect(savedFlashcardStyles({ flashcardSavedStyles: 'nope' as unknown as SavedFlashcardStyle[] })).toEqual([]);
    });

    it('drops malformed and duplicate entries, trims names and validates styles', () => {
        const raw = [
            mine,
            { ...mine, name: 'Duplicate id' },
            null,
            { id: 'b', name: '   ', style: bold },
            { id: 'c', name: 'No style' },
            { id: 4, name: 'Numeric id', style: bold },
            { id: 'd', name: `  ${'x'.repeat(60)}  `, style: { ...bold, font: 'Comic Sans', savedStyleId: 'd' } },
        ] as unknown as SavedFlashcardStyle[];
        const out = savedFlashcardStyles({ flashcardSavedStyles: raw });
        expect(out.map((s) => s.id)).toEqual(['a', 'd']);
        expect(out[1].name).toHaveLength(MAX_FLASHCARD_STYLE_NAME);
        expect(out[1].style).toEqual(bold);
    });

    it('keeps at most the maximum', () => {
        const many = Array.from({ length: 30 }, (_, i) => ({ ...mine, id: `s${i}` }));
        expect(savedFlashcardStyles({ flashcardSavedStyles: many })).toHaveLength(MAX_SAVED_FLASHCARD_STYLES);
    });
});

describe('saved style origin', () => {
    it('measures a deck applied from a saved style against that style', () => {
        const applied = applySavedFlashcardStyle(mine);
        expect(applied.savedStyleId).toBe('a');
        const origin = flashcardStyleOrigin(applied, [mine]);
        expect(origin.saved).toBe(mine);
        expect(isFlashcardStyleEdited(applied, origin.base)).toBe(false);
        expect(isFlashcardStyleEdited(applied)).toBe(true);
    });

    it('falls back to the preset when the saved style is gone', () => {
        const origin = flashcardStyleOrigin({ ...bold, savedStyleId: 'gone' }, [mine]);
        expect(origin.saved).toBeUndefined();
        expect(origin.base).toBe(bold);
    });

    it('keeps the link through resolve and storage, rejecting odd ids', () => {
        const applied = applySavedFlashcardStyle(mine);
        expect(resolveFlashcardStyle(applied).savedStyleId).toBe('a');
        expect(resolveFlashcardStyle({ ...bold, savedStyleId: 'x y"' }).savedStyleId).toBeUndefined();
        const classicSaved = { ...getFlashcardStylePreset('classic'), savedStyleId: 'a' };
        expect(storedFlashcardStyle(classicSaved)).toBe(classicSaved);
    });
});

describe('editing the saved styles', () => {
    it('saves a style without its link and with a clean name', () => {
        const result = saveFlashcardStyle([mine], '  New one ', { ...bold, savedStyleId: 'a' } as FlashcardStyle);
        expect(result!.list).toHaveLength(2);
        expect(result!.saved.name).toBe('New one');
        expect(result!.saved.style).toEqual(bold);
        expect(result!.saved.id).not.toBe('a');
    });

    it('refuses a blank name or a full library', () => {
        expect(saveFlashcardStyle([], '  ', bold)).toBeNull();
        const full = Array.from({ length: MAX_SAVED_FLASHCARD_STYLES }, (_, i) => ({ ...mine, id: `s${i}` }));
        expect(saveFlashcardStyle(full, 'More', bold)).toBeNull();
    });

    it('updates and renames only the chosen style', () => {
        const other = { ...mine, id: 'b', name: 'Other' };
        const updated = updateSavedFlashcardStyle([mine, other], 'b', { ...bold, savedStyleId: 'b' });
        expect(updated[0]).toBe(mine);
        expect(updated[1].style).toEqual(bold);
        const renamed = renameSavedFlashcardStyle([mine, other], 'a', ' Renamed ');
        expect(renamed.map((s) => s.name)).toEqual(['Renamed', 'Other']);
        expect(renameSavedFlashcardStyle([mine], 'a', '   ')[0].name).toBe('Mine');
    });

    it('deletes a style, clearing the default only when it was that style', () => {
        const other = { ...mine, id: 'b' };
        expect(
            deleteSavedFlashcardStyle({ flashcardSavedStyles: [mine, other], flashcardDefaultStyleId: 'a' }, 'a')
        ).toEqual({
            flashcardSavedStyles: [other],
            flashcardDefaultStyleId: undefined,
        });
        expect(
            deleteSavedFlashcardStyle({ flashcardSavedStyles: [mine, other], flashcardDefaultStyleId: 'b' }, 'a')
        ).toEqual({
            flashcardSavedStyles: [other],
            flashcardDefaultStyleId: 'b',
        });
    });
});

describe('newDeckFlashcardStyle', () => {
    it('applies the default saved style, if it still exists', () => {
        expect(newDeckFlashcardStyle({})).toBeUndefined();
        expect(
            newDeckFlashcardStyle({ flashcardSavedStyles: [mine], flashcardDefaultStyleId: 'gone' })
        ).toBeUndefined();
        expect(newDeckFlashcardStyle({ flashcardSavedStyles: [mine], flashcardDefaultStyleId: 'a' })).toEqual(
            applySavedFlashcardStyle(mine)
        );
    });
});
