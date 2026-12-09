import { nanoid } from './nanoid';
import type { GjtItem } from '../types';

/** Sentences from a file: a missing or repeated id gets a fresh one so no two sentences share an answer slot. */
export function importGjtItems(raw: unknown): GjtItem[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const seen = new Set<string>();
    const items = raw.flatMap((entry): GjtItem[] => {
        if (!entry || typeof entry !== 'object') return [];
        const record = entry as Record<string, unknown>;
        if (typeof record.sentence !== 'string') return [];
        const id = typeof record.id === 'string' && record.id && !seen.has(record.id) ? record.id : nanoid();
        seen.add(id);
        const corrections = Array.isArray(record.corrections)
            ? record.corrections.filter((c): c is string => typeof c === 'string' && c.trim() !== '')
            : [];
        return [
            {
                id,
                sentence: record.sentence,
                ...(typeof record.grammatical === 'boolean' ? { grammatical: record.grammatical } : {}),
                ...(corrections.length > 0 ? { corrections } : {}),
                ...(typeof record.grammarItemId === 'string' && record.grammarItemId
                    ? { grammarItemId: record.grammarItemId }
                    : {}),
            },
        ];
    });
    return items.length > 0 ? items : undefined;
}

/** A whole number of seconds per sentence, in the range the editor offers; anything else means untimed. */
export function importGjtSeconds(raw: unknown): number | undefined {
    return typeof raw === 'number' && Number.isFinite(raw) && raw >= 2 ? Math.min(60, Math.round(raw)) : undefined;
}
