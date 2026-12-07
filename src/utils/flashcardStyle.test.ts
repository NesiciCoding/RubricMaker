import { describe, it, expect } from 'vitest';
import type { FlashcardStyle } from '../types';
import { DEFAULT_FLASHCARD_STYLE, FLASHCARD_STYLE_PRESETS, getFlashcardStylePreset } from '../data/flashcardStyles';
import {
    flashcardFaceStyles,
    flashcardFontStack,
    flashcardStyleContrast,
    flashcardSurfaceStyle,
    isFlashcardStyleEdited,
    resolveFlashcardStyle,
    storedFlashcardStyle,
} from './flashcardStyle';
import { AAA_NORMAL } from './contrastCheck';

const chalkboard = getFlashcardStylePreset('chalkboard');

describe('flashcard style presets', () => {
    it('has unique ids and starts with the classic theme look', () => {
        const ids = FLASHCARD_STYLE_PRESETS.map((p) => p.presetId);
        expect(new Set(ids).size).toBe(ids.length);
        expect(DEFAULT_FLASHCARD_STYLE.presetId).toBe('classic');
        expect(DEFAULT_FLASHCARD_STYLE.colors).toBeUndefined();
    });

    it.each(FLASHCARD_STYLE_PRESETS.filter((p) => p.colors).map((p) => [p.presetId, p] as const))(
        '%s text reaches AAA contrast on its background',
        (_id, preset) => {
            expect(flashcardStyleContrast(preset)).toBeGreaterThanOrEqual(AAA_NORMAL);
        }
    );

    it('resolves every preset to itself', () => {
        for (const preset of FLASHCARD_STYLE_PRESETS) {
            expect(resolveFlashcardStyle(preset)).toEqual(preset);
            expect(isFlashcardStyleEdited(preset)).toBe(false);
        }
    });

    it('falls back to classic for an unknown preset id', () => {
        expect(getFlashcardStylePreset('nope' as FlashcardStyle['presetId']).presetId).toBe('classic');
    });
});

describe('resolveFlashcardStyle', () => {
    it('gives the classic style to a deck without one', () => {
        expect(resolveFlashcardStyle(undefined)).toBe(DEFAULT_FLASHCARD_STYLE);
    });

    it('replaces unknown options with the preset’s and drops colours that are not plain hex', () => {
        const messy = {
            presetId: 'chalkboard',
            colors: { background: 'url(https://example.com/x.png)', text: '#ffffff', accent: '#000000' },
            font: 'Comic Sans',
            textSize: 'huge',
            align: 'center',
            corners: 'round',
            border: 'thick',
            pattern: 'stripes',
        } as unknown as FlashcardStyle;
        expect(resolveFlashcardStyle(messy)).toEqual({
            presetId: 'chalkboard',
            font: chalkboard.font,
            textSize: chalkboard.textSize,
            align: 'center',
            corners: 'round',
            border: 'thick',
            pattern: chalkboard.pattern,
        });
    });

    it('keeps valid custom colours', () => {
        const colors = { background: '#ABCDEF', text: '#000000', accent: '#123456' };
        expect(resolveFlashcardStyle({ ...chalkboard, colors }).colors).toEqual(colors);
    });
});

describe('isFlashcardStyleEdited / storedFlashcardStyle', () => {
    it('spots any change from the preset, ignoring colour case', () => {
        expect(isFlashcardStyleEdited({ ...chalkboard, align: 'start' })).toBe(true);
        expect(isFlashcardStyleEdited({ ...chalkboard, colors: undefined })).toBe(true);
        expect(isFlashcardStyleEdited({ ...DEFAULT_FLASHCARD_STYLE, colors: chalkboard.colors })).toBe(true);
        expect(
            isFlashcardStyleEdited({
                ...chalkboard,
                colors: { ...chalkboard.colors!, background: chalkboard.colors!.background.toUpperCase() },
            })
        ).toBe(false);
        expect(isFlashcardStyleEdited({ ...chalkboard, colors: { ...chalkboard.colors!, text: '#000000' } })).toBe(
            true
        );
        expect(isFlashcardStyleEdited({ ...chalkboard, colors: { ...chalkboard.colors!, accent: '#000000' } })).toBe(
            true
        );
    });

    it('stores nothing for the untouched classic style', () => {
        expect(storedFlashcardStyle(DEFAULT_FLASHCARD_STYLE)).toBeUndefined();
        const edited = { ...DEFAULT_FLASHCARD_STYLE, textSize: 'large' as const };
        expect(storedFlashcardStyle(edited)).toBe(edited);
        expect(storedFlashcardStyle(chalkboard)).toBe(chalkboard);
    });
});

describe('style to CSS', () => {
    it('leaves the theme colours alone for the classic card', () => {
        const css = flashcardSurfaceStyle(DEFAULT_FLASHCARD_STYLE);
        expect(css.backgroundColor).toBeUndefined();
        expect(css.color).toBeUndefined();
        expect(css.fontFamily).toBeUndefined();
        expect(css.border).toBe('1px solid var(--border)');
        expect(css.textAlign).toBe('center');
        expect(flashcardStyleContrast(DEFAULT_FLASHCARD_STYLE)).toBeNull();
    });

    it('paints a coloured card with its own frame', () => {
        const css = flashcardSurfaceStyle(chalkboard);
        expect(css.backgroundColor).toBe(chalkboard.colors!.background);
        expect(css.color).toBe(chalkboard.colors!.text);
        expect(css.border).toBe(`4px solid ${chalkboard.colors!.accent}`);
        expect(css.borderRadius).toBe('4px');
    });

    it('draws borders and patterns', () => {
        expect(flashcardSurfaceStyle({ ...DEFAULT_FLASHCARD_STYLE, border: 'none' }).border).toBe(
            '1px solid transparent'
        );
        expect(flashcardSurfaceStyle({ ...DEFAULT_FLASHCARD_STYLE, border: 'thick' }).border).toBe(
            '4px solid var(--accent)'
        );
        expect(flashcardSurfaceStyle({ ...DEFAULT_FLASHCARD_STYLE, pattern: 'lines' }).backgroundImage).toContain(
            'repeating-linear-gradient'
        );
        const grid = flashcardSurfaceStyle({ ...DEFAULT_FLASHCARD_STYLE, pattern: 'grid' });
        expect(grid.backgroundSize).toBe('24px 24px');
        const dots = flashcardSurfaceStyle({ ...chalkboard, pattern: 'dots' });
        expect(dots.backgroundImage).toContain(chalkboard.colors!.accent);
        expect(flashcardSurfaceStyle(DEFAULT_FLASHCARD_STYLE).backgroundImage).toBeUndefined();
    });

    it('names a font stack with a fallback of the same kind', () => {
        expect(flashcardFontStack('theme')).toBeUndefined();
        expect(flashcardFontStack('Georgia')).toContain('serif');
        expect(flashcardFontStack('Playfair Display')).toContain('serif');
        expect(flashcardFontStack('Courier Prime')).toContain('monospace');
        expect(flashcardFontStack('Special Elite')).toContain('monospace');
        expect(flashcardFontStack('Nunito')).toBe("'Nunito', system-ui, sans-serif");
    });

    it('sizes the text and keeps secondary text in the card’s ink on a coloured card', () => {
        const classic = flashcardFaceStyles(DEFAULT_FLASHCARD_STYLE);
        expect(classic.front.fontSize).toBe('1.5rem');
        expect(classic.muted.color).toBe('var(--text-muted)');
        expect(classic.divider.borderTopColor).toBe('var(--border)');
        const big = flashcardFaceStyles({ ...chalkboard, textSize: 'large' });
        expect(big.front.fontSize).toBe('2rem');
        expect(big.back.fontSize).toBe('1.5rem');
        expect(big.muted.color).toBe(chalkboard.colors!.text);
        expect(flashcardFaceStyles({ ...chalkboard, textSize: 'small' }).front.fontSize).toBe('1.2rem');
    });
});
