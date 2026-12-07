import type { MarkingPointSpec } from '../types';
import { nanoid } from './nanoid';
import { importGrammarTag } from './grammarLinks';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Marking points from an untrusted file: phrasings must be strings, and a point without any is dropped. */
export function importMarkingPoints(raw: unknown): MarkingPointSpec[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const seen = new Set<string>();
    const points = raw.filter(isRecord).flatMap((point): MarkingPointSpec[] => {
        const accept = Array.isArray(point.accept)
            ? point.accept.filter((a): a is string => typeof a === 'string' && a.trim() !== '').map((a) => a.trim())
            : [];
        if (accept.length === 0) return [];
        const given = typeof point.id === 'string' && point.id && !seen.has(point.id) ? point.id : nanoid();
        seen.add(given);
        const label = typeof point.label === 'string' && point.label.trim() ? point.label.trim() : undefined;
        const grammarItemId = importGrammarTag(point.grammarItemId);
        return [{ id: given, accept, ...(label ? { label } : {}), ...(grammarItemId ? { grammarItemId } : {}) }];
    });
    return points.length > 0 ? points : undefined;
}

/** "Any N of these" from an untrusted file: a positive whole number, or nothing. */
export function importMarkingMax(raw: unknown): number | undefined {
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 ? raw : undefined;
}
