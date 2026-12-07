import { gapAnswerCounts } from '../../supabase/functions/_shared/testScoring';
import type { GapWordLimit } from '../types';

/** The id the rule line carries, so every gap input can point at it with aria-describedby. */
export const gapWordLimitRuleId = (questionId: string) => `gap-word-limit-${questionId}`;

/** The words that count against the limit: with "and/or a number" the first number is free. */
export function gapLimitUsed(limit: GapWordLimit, text: string): number {
    const { words, numbers } = gapAnswerCounts(text);
    return limit.allowNumber ? words + Math.max(0, numbers - 1) : words + numbers;
}

/** A word limit from a file: kept only with a whole number of words of at least one. */
export function importGapWordLimit(raw: unknown): GapWordLimit | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const { maxWords, allowNumber } = raw as Record<string, unknown>;
    if (typeof maxWords !== 'number' || !Number.isInteger(maxWords) || maxWords < 1) return undefined;
    return { maxWords, ...(allowNumber === true ? { allowNumber: true } : {}) };
}
