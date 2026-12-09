import { nanoid } from './nanoid';
import type { EiSentence } from '../types';

/** Sentences from a file: a missing or repeated id gets a fresh one so no two sentences share a recording. */
export function importEiSentences(raw: unknown): EiSentence[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const seen = new Set<string>();
    const sentences = raw.flatMap((entry): EiSentence[] => {
        if (!entry || typeof entry !== 'object') return [];
        const record = entry as Record<string, unknown>;
        if (typeof record.text !== 'string') return [];
        const id = typeof record.id === 'string' && record.id && !seen.has(record.id) ? record.id : nanoid();
        seen.add(id);
        return [
            {
                id,
                text: record.text,
                ...(typeof record.audioUrl === 'string' && record.audioUrl ? { audioUrl: record.audioUrl } : {}),
                ...(typeof record.syllables === 'number' && Number.isFinite(record.syllables) && record.syllables > 0
                    ? { syllables: Math.round(record.syllables) }
                    : {}),
            },
        ];
    });
    return sentences.length > 0 ? sentences : undefined;
}

/** How long a student has to repeat a sentence: a few seconds past the time it takes to say it, 10 s when its length is unknown. */
export function eiRecordSeconds(sentence: Pick<EiSentence, 'syllables'>): number {
    return sentence.syllables && sentence.syllables > 0
        ? Math.min(30, Math.max(5, Math.ceil(sentence.syllables * 0.5) + 4))
        : 10;
}
