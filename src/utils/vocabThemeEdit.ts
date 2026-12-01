import type { VocabTheme, VocabThemeCategory } from '../types';
import { nanoid } from './nanoid';

export const VOCAB_THEME_COLORS = [
    '#2563eb',
    '#0284c7',
    '#0d9488',
    '#16a34a',
    '#ca8a04',
    '#ea580c',
    '#dc2626',
    '#db2777',
    '#7c3aed',
    '#475569',
];

export function addVocabCategory(categories: VocabThemeCategory[], labelEn: string): VocabThemeCategory[] {
    const label = labelEn.trim();
    if (!label) return categories;
    return [
        ...categories,
        {
            id: `vt-${nanoid(8)}`,
            labelEn: label,
            labelNl: label,
            color: VOCAB_THEME_COLORS[categories.length % VOCAB_THEME_COLORS.length],
            items: [],
        },
    ];
}

export function updateVocabCategory(
    categories: VocabThemeCategory[],
    categoryId: string,
    patch: Partial<Pick<VocabThemeCategory, 'labelEn' | 'labelNl' | 'color'>>
): VocabThemeCategory[] {
    return categories.map((c) => (c.id === categoryId ? { ...c, ...patch } : c));
}

export function removeVocabCategory(categories: VocabThemeCategory[], categoryId: string): VocabThemeCategory[] {
    return categories.filter((c) => c.id !== categoryId);
}

export function addVocabTheme(
    categories: VocabThemeCategory[],
    categoryId: string,
    labelEn: string
): VocabThemeCategory[] {
    const label = labelEn.trim();
    if (!label) return categories;
    const theme: VocabTheme = { id: `vt-${nanoid(8)}`, labelEn: label, labelNl: label };
    return categories.map((c) => (c.id === categoryId ? { ...c, items: [...c.items, theme] } : c));
}

export function updateVocabTheme(
    categories: VocabThemeCategory[],
    themeId: string,
    patch: Partial<Pick<VocabTheme, 'labelEn' | 'labelNl'>>
): VocabThemeCategory[] {
    return categories.map((c) => ({ ...c, items: c.items.map((i) => (i.id === themeId ? { ...i, ...patch } : i)) }));
}

export function removeVocabTheme(categories: VocabThemeCategory[], themeId: string): VocabThemeCategory[] {
    return categories.map((c) => ({ ...c, items: c.items.filter((i) => i.id !== themeId) }));
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/**
 * Validates a theme list a colleague exported, so a shared school list can't smuggle in malformed data.
 * Ids are kept (links elsewhere point at them) but must be unique; a missing Dutch label falls back to English.
 */
export function parseVocabThemesJson(raw: string): VocabThemeCategory[] | null {
    let data: unknown;
    try {
        data = JSON.parse(raw);
    } catch {
        return null;
    }
    const list = Array.isArray(data) ? data : (data as { vocabThemes?: unknown } | null)?.vocabThemes;
    if (!Array.isArray(list)) return null;

    const seen = new Set<string>();
    const unique = (id: unknown): string | null => {
        if (!isText(id) || seen.has(id)) return null;
        seen.add(id);
        return id;
    };

    const categories: VocabThemeCategory[] = [];
    for (const c of list as Record<string, unknown>[]) {
        const id = c && unique(c.id);
        if (!id || !isText(c.labelEn) || !Array.isArray(c.items)) return null;
        const items: VocabTheme[] = [];
        for (const i of c.items as Record<string, unknown>[]) {
            const itemId = i && unique(i.id);
            if (!itemId || !isText(i.labelEn)) return null;
            items.push({
                id: itemId,
                labelEn: i.labelEn.trim(),
                labelNl: isText(i.labelNl) ? i.labelNl.trim() : i.labelEn.trim(),
            });
        }
        categories.push({
            id,
            labelEn: c.labelEn.trim(),
            labelNl: isText(c.labelNl) ? c.labelNl.trim() : c.labelEn.trim(),
            color: typeof c.color === 'string' && HEX_COLOR.test(c.color) ? c.color : VOCAB_THEME_COLORS[0],
            items,
        });
    }
    return categories;
}
