import type { AppSettings, FlashcardStyle, SavedFlashcardStyle } from '../types';
import { getFlashcardStylePreset } from '../data/flashcardStyles';
import { resolveFlashcardStyle } from './flashcardStyle';
import { nanoid } from './nanoid';

export const MAX_SAVED_FLASHCARD_STYLES = 24;
export const MAX_FLASHCARD_STYLE_NAME = 40;

type StyleSettings = Pick<AppSettings, 'flashcardSavedStyles' | 'flashcardDefaultStyleId'>;

function lookOnly(style: FlashcardStyle): FlashcardStyle {
    const { savedStyleId: _savedStyleId, ...look } = resolveFlashcardStyle(style);
    return look;
}

function cleanName(name: string): string {
    return name.trim().slice(0, MAX_FLASHCARD_STYLE_NAME);
}

/**
 * The teacher's saved styles, safe to render. Settings sync from other devices and older clients,
 * so malformed entries are dropped, styles are validated and ids are kept unique.
 */
export function savedFlashcardStyles(settings: StyleSettings): SavedFlashcardStyle[] {
    const raw = settings.flashcardSavedStyles;
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: SavedFlashcardStyle[] = [];
    for (const entry of raw) {
        if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string' || !entry.style) continue;
        const name = cleanName(entry.name);
        if (!name || seen.has(entry.id)) continue;
        seen.add(entry.id);
        out.push({ id: entry.id, name, style: lookOnly(entry.style) });
        if (out.length === MAX_SAVED_FLASHCARD_STYLES) break;
    }
    return out;
}

/** What a deck's style is measured against: the saved style it was applied from, else its preset. */
export function flashcardStyleOrigin(
    style: FlashcardStyle,
    saved: readonly SavedFlashcardStyle[]
): { base: FlashcardStyle; saved?: SavedFlashcardStyle } {
    const from = style.savedStyleId ? saved.find((s) => s.id === style.savedStyleId) : undefined;
    return from ? { base: from.style, saved: from } : { base: getFlashcardStylePreset(style.presetId) };
}

/** A saved style as a deck's own copy, remembering where it came from. */
export function applySavedFlashcardStyle(saved: SavedFlashcardStyle): FlashcardStyle {
    return { ...saved.style, savedStyleId: saved.id };
}

export function saveFlashcardStyle(
    list: readonly SavedFlashcardStyle[],
    name: string,
    style: FlashcardStyle
): { list: SavedFlashcardStyle[]; saved: SavedFlashcardStyle } | null {
    const clean = cleanName(name);
    if (!clean || list.length >= MAX_SAVED_FLASHCARD_STYLES) return null;
    const saved = { id: nanoid(), name: clean, style: lookOnly(style) };
    return { list: [...list, saved], saved };
}

export function updateSavedFlashcardStyle(
    list: readonly SavedFlashcardStyle[],
    id: string,
    style: FlashcardStyle
): SavedFlashcardStyle[] {
    return list.map((s) => (s.id === id ? { ...s, style: lookOnly(style) } : s));
}

export function renameSavedFlashcardStyle(
    list: readonly SavedFlashcardStyle[],
    id: string,
    name: string
): SavedFlashcardStyle[] {
    const clean = cleanName(name);
    if (!clean) return [...list];
    return list.map((s) => (s.id === id ? { ...s, name: clean } : s));
}

/** Removes a saved style and, if it was the default for new decks, the default. Decks keep their copies. */
export function deleteSavedFlashcardStyle(
    settings: StyleSettings,
    id: string
): Required<Pick<StyleSettings, 'flashcardSavedStyles'>> & Pick<StyleSettings, 'flashcardDefaultStyleId'> {
    return {
        flashcardSavedStyles: savedFlashcardStyles(settings).filter((s) => s.id !== id),
        flashcardDefaultStyleId: settings.flashcardDefaultStyleId === id ? undefined : settings.flashcardDefaultStyleId,
    };
}

/** The style a new deck starts with: the default saved style, or none (the classic look). */
export function newDeckFlashcardStyle(settings: StyleSettings): FlashcardStyle | undefined {
    const id = settings.flashcardDefaultStyleId;
    const saved = id ? savedFlashcardStyles(settings).find((s) => s.id === id) : undefined;
    return saved ? applySavedFlashcardStyle(saved) : undefined;
}
