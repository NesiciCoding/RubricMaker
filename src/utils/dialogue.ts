import { nanoid } from './nanoid';
import type { DialogueSpec, DialogueTurn } from '../types';

export function defaultDialogue(): DialogueSpec {
    return {
        situation: '',
        turns: [
            { id: nanoid(), speaker: 'A', text: '' },
            { id: nanoid(), speaker: 'B', isGap: true },
        ],
    };
}

/** A dialogue from a file: turns need a speaker; a missing or repeated id gets a fresh one. Undefined when nothing usable is left. */
export function importDialogue(raw: unknown): DialogueSpec | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const record = raw as Record<string, unknown>;
    if (!Array.isArray(record.turns)) return undefined;
    const seen = new Set<string>();
    const turns = record.turns.flatMap((entry): DialogueTurn[] => {
        if (!entry || typeof entry !== 'object') return [];
        const turn = entry as Record<string, unknown>;
        if (typeof turn.speaker !== 'string') return [];
        const id = typeof turn.id === 'string' && turn.id && !seen.has(turn.id) ? turn.id : nanoid();
        seen.add(id);
        const isGap = turn.isGap === true;
        return [
            {
                id,
                speaker: turn.speaker,
                ...(!isGap && typeof turn.text === 'string' ? { text: turn.text } : {}),
                ...(isGap ? { isGap: true } : {}),
            },
        ];
    });
    return turns.length > 0
        ? { situation: typeof record.situation === 'string' ? record.situation : '', turns }
        : undefined;
}

/** The dialogue as printed: the situation, then a line per turn with the gap as a ruled blank. */
export function dialogueBookletLines(spec: DialogueSpec | undefined): {
    situation: string;
    lines: { speaker: string; text: string; gap: boolean }[];
} {
    return {
        situation: spec?.situation.trim() ?? '',
        lines: (spec?.turns ?? []).map((turn) => ({
            speaker: turn.speaker.trim(),
            text: turn.isGap ? '' : (turn.text ?? '').trim(),
            gap: !!turn.isGap,
        })),
    };
}
