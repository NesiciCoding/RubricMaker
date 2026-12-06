import type { FlashcardStyle, FlashcardStyleFont, FlashcardStylePresetId } from '../types';

/**
 * The preset card looks. Every preset's text colour reaches 7:1 (WCAG AAA) on its background;
 * `flashcardStyles.test.ts` holds them to that.
 */
export const FLASHCARD_STYLE_PRESETS: readonly FlashcardStyle[] = [
    {
        presetId: 'classic',
        font: 'theme',
        textSize: 'medium',
        align: 'center',
        corners: 'rounded',
        border: 'thin',
        pattern: 'none',
    },
    {
        presetId: 'index-card',
        colors: { background: '#fffdf3', text: '#1e293b', accent: '#c2410c' },
        font: 'Courier Prime',
        textSize: 'medium',
        align: 'start',
        corners: 'square',
        border: 'thin',
        pattern: 'lines',
    },
    {
        presetId: 'chalkboard',
        colors: { background: '#23392d', text: '#f8fafc', accent: '#b45309' },
        font: 'Special Elite',
        textSize: 'medium',
        align: 'center',
        corners: 'square',
        border: 'thick',
        pattern: 'none',
    },
    {
        presetId: 'bold',
        colors: { background: '#1e3a8a', text: '#ffffff', accent: '#fbbf24' },
        font: 'Bricolage Grotesque',
        textSize: 'large',
        align: 'center',
        corners: 'round',
        border: 'none',
        pattern: 'none',
    },
    {
        presetId: 'storybook',
        colors: { background: '#fbf5ea', text: '#3f2a1d', accent: '#9a3412' },
        font: 'Playfair Display',
        textSize: 'medium',
        align: 'center',
        corners: 'rounded',
        border: 'thick',
        pattern: 'none',
    },
    {
        presetId: 'night',
        colors: { background: '#0f172a', text: '#e2e8f0', accent: '#38bdf8' },
        font: 'Nunito',
        textSize: 'medium',
        align: 'center',
        corners: 'rounded',
        border: 'thin',
        pattern: 'dots',
    },
];

export const DEFAULT_FLASHCARD_STYLE = FLASHCARD_STYLE_PRESETS[0];

export const FLASHCARD_STYLE_FONTS: readonly FlashcardStyleFont[] = [
    'theme',
    'Inter',
    'Nunito',
    'Lato',
    'Bricolage Grotesque',
    'Playfair Display',
    'Special Elite',
    'Courier Prime',
    'Georgia',
];

export function getFlashcardStylePreset(id: FlashcardStylePresetId): FlashcardStyle {
    return FLASHCARD_STYLE_PRESETS.find((p) => p.presetId === id) ?? DEFAULT_FLASHCARD_STYLE;
}
