import type { CSSProperties } from 'react';
import type { FlashcardStyle, FlashcardStyleFont } from '../types';
import { DEFAULT_FLASHCARD_STYLE, FLASHCARD_STYLE_FONTS, getFlashcardStylePreset } from '../data/flashcardStyles';
import { contrastRatio } from './contrastCheck';

const HEX = /^#[0-9a-f]{6}$/i;
const TEXT_SIZES = ['small', 'medium', 'large'] as const;
const ALIGNS = ['center', 'start'] as const;
const CORNERS = ['square', 'rounded', 'round'] as const;
const BORDERS = ['none', 'thin', 'thick'] as const;
const PATTERNS = ['none', 'lines', 'grid', 'dots'] as const;
const SAVED_ID = /^[\w-]{1,64}$/;

function pick<T extends string>(allowed: readonly T[], value: unknown, fallback: T): T {
    return allowed.includes(value as T) ? (value as T) : fallback;
}

/**
 * A deck's style with every field valid, so rendering never has to guess. A deck document can come
 * from an older client, an import or another device, and colours end up in inline CSS, so anything
 * that is not a known option or a plain hex colour falls back to the preset's value.
 */
export function resolveFlashcardStyle(style: FlashcardStyle | undefined): FlashcardStyle {
    if (!style) return DEFAULT_FLASHCARD_STYLE;
    const preset = getFlashcardStylePreset(style.presetId);
    const c = style.colors;
    const colors = c && HEX.test(c.background) && HEX.test(c.text) && HEX.test(c.accent) ? { ...c } : undefined;
    return {
        presetId: preset.presetId,
        ...(colors ? { colors } : {}),
        font: pick<FlashcardStyleFont>(FLASHCARD_STYLE_FONTS, style.font, preset.font),
        textSize: pick(TEXT_SIZES, style.textSize, preset.textSize),
        align: pick(ALIGNS, style.align, preset.align),
        corners: pick(CORNERS, style.corners, preset.corners),
        border: pick(BORDERS, style.border, preset.border),
        pattern: pick(PATTERNS, style.pattern, preset.pattern),
        ...(typeof style.savedStyleId === 'string' && SAVED_ID.test(style.savedStyleId)
            ? { savedStyleId: style.savedStyleId }
            : {}),
    };
}

function sameColors(a: FlashcardStyle['colors'], b: FlashcardStyle['colors']): boolean {
    if (!a || !b) return a === b;
    return (
        a.background.toLowerCase() === b.background.toLowerCase() &&
        a.text.toLowerCase() === b.text.toLowerCase() &&
        a.accent.toLowerCase() === b.accent.toLowerCase()
    );
}

/** Whether two styles look the same; which preset or saved style they came from does not matter. */
export function sameFlashcardLook(a: FlashcardStyle, b: FlashcardStyle): boolean {
    return (
        sameColors(a.colors, b.colors) &&
        a.font === b.font &&
        a.textSize === b.textSize &&
        a.align === b.align &&
        a.corners === b.corners &&
        a.border === b.border &&
        a.pattern === b.pattern
    );
}

/** Whether the style differs from what it started from: the preset, or the saved style passed as `base`. */
export function isFlashcardStyleEdited(
    style: FlashcardStyle,
    base: FlashcardStyle = getFlashcardStylePreset(style.presetId)
): boolean {
    return !sameFlashcardLook(style, base);
}

/** The style to store on a deck: nothing for an untouched classic card, so existing decks stay as they are. */
export function storedFlashcardStyle(style: FlashcardStyle): FlashcardStyle | undefined {
    return style.presetId === 'classic' && !style.savedStyleId && !isFlashcardStyleEdited(style) ? undefined : style;
}

/** Text-on-background contrast, or null when the card uses the theme's colours (held to AAA by the palette tests). */
export function flashcardStyleContrast(style: FlashcardStyle): number | null {
    return style.colors ? contrastRatio(style.colors.text, style.colors.background) : null;
}

export function flashcardFontStack(font: FlashcardStyleFont): string | undefined {
    switch (font) {
        case 'theme':
            return undefined;
        case 'Georgia':
            return "Georgia, 'Times New Roman', serif";
        case 'Playfair Display':
            return "'Playfair Display', Georgia, serif";
        case 'Special Elite':
        case 'Courier Prime':
            return `'${font}', 'Courier New', monospace`;
        default:
            return `'${font}', system-ui, sans-serif`;
    }
}

const FRONT_SIZE = { small: '1.2rem', medium: '1.5rem', large: '2rem' } as const;
const BACK_SIZE = { small: '1rem', medium: '1.2rem', large: '1.5rem' } as const;
const RADIUS = { square: '4px', rounded: 'var(--radius-lg)', round: '28px' } as const;

function patternImage(
    pattern: FlashcardStyle['pattern'],
    accent: string
): Pick<CSSProperties, 'backgroundImage' | 'backgroundSize'> {
    const ink = `color-mix(in srgb, ${accent} 24%, transparent)`;
    switch (pattern) {
        case 'lines':
            return { backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 31px, ${ink} 31px 32px)` };
        case 'grid':
            return {
                backgroundImage: `linear-gradient(${ink} 1px, transparent 1px), linear-gradient(90deg, ${ink} 1px, transparent 1px)`,
                backgroundSize: '24px 24px',
            };
        case 'dots':
            return { backgroundImage: `radial-gradient(${ink} 1.5px, transparent 2px)`, backgroundSize: '18px 18px' };
        default:
            return {};
    }
}

/** The card itself: background, ink, font, frame. Laid over the `.card` class, which supplies the theme look. */
export function flashcardSurfaceStyle(style: FlashcardStyle): CSSProperties {
    const accent = style.colors?.accent ?? 'var(--accent)';
    const borderColor = style.colors ? accent : style.border === 'thick' ? 'var(--accent)' : 'var(--border)';
    return {
        ...(style.colors ? { backgroundColor: style.colors.background, color: style.colors.text } : {}),
        ...patternImage(style.pattern, accent),
        fontFamily: flashcardFontStack(style.font),
        textAlign: style.align,
        borderRadius: RADIUS[style.corners],
        border:
            style.border === 'none'
                ? '1px solid transparent'
                : `${style.border === 'thick' ? 4 : 1}px solid ${borderColor}`,
    };
}

export interface FlashcardFaceStyles {
    front: CSSProperties;
    back: CSSProperties;
    /** Phonetic, part of speech and example: dimmed on the theme card, the card's own ink on a coloured one. */
    muted: CSSProperties;
    divider: CSSProperties;
}

export function flashcardFaceStyles(style: FlashcardStyle): FlashcardFaceStyles {
    const ink = style.colors?.text;
    return {
        front: { fontSize: FRONT_SIZE[style.textSize] },
        back: { fontSize: BACK_SIZE[style.textSize] },
        muted: { color: ink ?? 'var(--text-muted)' },
        divider: {
            borderTopColor: ink ? `color-mix(in srgb, ${ink} 35%, transparent)` : 'var(--border)',
        },
    };
}
