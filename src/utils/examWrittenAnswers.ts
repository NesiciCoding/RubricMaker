/**
 * The paper form of questions answered with a written word or phrase per numbered part: a typed
 * gap (cloze), an error-correction line or a paradigm-table cell. The scanner does not read these, so scan review enters
 * them by hand through this model, which numbers the parts as the booklet does and writes the
 * response the online test saves (the scorer reads it unchanged).
 */

import type { TestQuestion } from '../types';
import { paradigmGaps, parseClozeGaps, parseErrorPassage } from '../../supabase/functions/_shared/testScoring';
import { paradigmRowLabel } from './paradigmTable';

export interface WrittenPart {
    /** The part's printed number. */
    number: number;
    /** What the booklet shows for the part, when it shows text (an error-correction fragment). */
    text?: string;
}

export interface WrittenPartsModel {
    parts: WrittenPart[];
    /** What was written per part, into the response; '' when every part is blank. Text is kept as typed (the scorer trims), so a review input can hold a trailing space mid-word. */
    toResponse(texts: string[]): string;
    /** The text per part of a stored response. */
    fromResponse(response: string): string[];
}

function parseRecord(response: string): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(response);
        return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

/** A tick, the paper's "already correct" mark for an error-correction part. */
const CORRECT_MARK = /^[✓✔√]$/;

export function writtenPartsModel(question: TestQuestion): WrittenPartsModel | null {
    if (question.type === 'cloze') {
        const keys = parseClozeGaps(question.prompt).map((gap) => String(gap.index));
        if (keys.length === 0) return null;
        return {
            parts: keys.map((_, i) => ({ number: i + 1 })),
            toResponse(texts) {
                const record: Record<string, string> = {};
                texts.forEach((text, i) => {
                    if (text.trim() !== '' && keys[i] !== undefined) record[keys[i]] = text;
                });
                return Object.keys(record).length > 0 ? JSON.stringify(record) : '';
            },
            fromResponse(response) {
                const record = parseRecord(response);
                return keys.map((key) => (typeof record[key] === 'string' ? (record[key] as string) : ''));
            },
        };
    }
    if (question.type === 'paradigm-table') {
        const gaps = paradigmGaps(question);
        if (gaps.length === 0) return null;
        const columns = question.paradigmColumns ?? [];
        const rows = new Map((question.paradigmRows ?? []).map((row) => [row.id, paradigmRowLabel(row, columns)]));
        const labels = new Map(columns.map((column) => [column.id, column.label]));
        return {
            parts: gaps.map((gap, i) => ({
                number: i + 1,
                text: [rows.get(gap.rowId), labels.get(gap.columnId)].filter(Boolean).join(' — ') || undefined,
            })),
            toResponse(texts) {
                const record: Record<string, string> = {};
                texts.forEach((text, i) => {
                    if (text.trim() !== '' && gaps[i]) record[gaps[i].key] = text;
                });
                return Object.keys(record).length > 0 ? JSON.stringify(record) : '';
            },
            fromResponse(response) {
                const record = parseRecord(response);
                return gaps.map((gap) => (typeof record[gap.key] === 'string' ? (record[gap.key] as string) : ''));
            },
        };
    }
    if (question.type === 'error-correction') {
        const fragments = parseErrorPassage(question.errorPassage ?? '').flatMap((s) =>
            s.type === 'fragment' ? [s] : []
        );
        if (fragments.length === 0) return null;
        return {
            parts: fragments.map((f) => ({ number: f.index + 1, text: f.text })),
            // Online, a part is picked as wrong by giving it a correction; on paper a tick or a blank line leaves it unpicked.
            toResponse(texts) {
                const record: Record<string, string> = {};
                texts.forEach((text, i) => {
                    const written = text.trim();
                    if (written !== '' && !CORRECT_MARK.test(written) && fragments[i]) {
                        record[fragments[i].index] = text;
                    }
                });
                return Object.keys(record).length > 0 ? JSON.stringify(record) : '';
            },
            fromResponse(response) {
                const record = parseRecord(response);
                return fragments.map((f) => (typeof record[f.index] === 'string' ? (record[f.index] as string) : ''));
            },
        };
    }
    return null;
}
