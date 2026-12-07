import type { TestOption, TestQuestion, TwoPartQuestion } from '../types';
import { nanoid } from './nanoid';
import { parseTwoPartResponse, type TwoPartKey } from '../../supabase/functions/_shared/testScoring.ts';

export { TWO_PART_KEYS, type TwoPartKey } from '../../supabase/functions/_shared/testScoring.ts';

function isMulti(question: TestQuestion, part: TwoPartKey): boolean {
    return part === 'a' ? !!question.twoPart?.a.multi : !!question.twoPart?.b.multi;
}

/**
 * One part of a two-part question as the plain question type it looks like to the student, so the
 * runner, the preview and the queue reuse the multiple-choice, multiple-response and hot-text surfaces.
 */
export function twoPartSubQuestion(question: TestQuestion, part: TwoPartKey): TestQuestion {
    const spec = question.twoPart;
    const id = `${question.id}:${part}`;
    if (part === 'b' && spec?.b.mode === 'evidence') {
        return {
            ...question,
            id,
            type: 'hot-text',
            prompt: spec.b.prompt,
            hotTextPassage: spec.b.hotTextPassage ?? '',
            hotTextCorrectIndices: spec.b.hotTextCorrectIndices,
        };
    }
    const side = part === 'a' ? spec?.a : spec?.b;
    return {
        ...question,
        id,
        type: isMulti(question, part) ? 'multiple-response' : 'multiple-choice',
        prompt: side?.prompt ?? '',
        options: side?.options ?? [],
        partialCredit: false,
    };
}

/** The part's answer in the string form its sub-question's surface reads. */
export function twoPartSubValue(question: TestQuestion, response: string, part: TwoPartKey): string {
    const picks = parseTwoPartResponse(question, response)[part];
    const evidence = part === 'b' && question.twoPart?.b.mode === 'evidence';
    if (evidence || isMulti(question, part)) return picks.length > 0 ? JSON.stringify(picks) : '';
    return typeof picks[0] === 'string' ? picks[0] : '';
}

/** The whole composite response with one part replaced by its sub-question's new value. */
export function withTwoPartSubValue(question: TestQuestion, response: string, part: TwoPartKey, value: string): string {
    const current = parseTwoPartResponse(question, response);
    const evidence = part === 'b' && question.twoPart?.b.mode === 'evidence';
    let picks: (string | number)[];
    if (evidence || isMulti(question, part)) {
        try {
            const parsed: unknown = value ? JSON.parse(value) : [];
            picks = Array.isArray(parsed) ? parsed : [];
        } catch {
            picks = [];
        }
    } else {
        picks = value ? [value] : [];
    }
    const next = { ...current, [part]: picks };
    const encode = (key: TwoPartKey) => {
        const list = next[key];
        const keepList = (key === 'b' && question.twoPart?.b.mode === 'evidence') || isMulti(question, key);
        return keepList ? list : list[0];
    };
    if (next.a.length === 0 && next.b.length === 0) return '';
    return JSON.stringify({ a: encode('a'), b: encode('b') });
}

/**
 * Wraps each sentence of a plain passage in [[…]] so every sentence is pickable as evidence. A passage
 * that already marks fragments is returned unchanged.
 */
export function markSentences(passage: string): string {
    if (/\[\[[\s\S]*?\]\]/.test(passage)) return passage;
    return passage.replace(/[^.!?\n]+[.!?]+["'”’)]*|[^.!?\n]+$/g, (sentence) => {
        const lead = sentence.match(/^\s*/)![0];
        const body = sentence.slice(lead.length);
        return body.trim() ? `${lead}[[${body.trimEnd()}]]${body.slice(body.trimEnd().length)}` : sentence;
    });
}

function importOptions(raw: unknown): TestOption[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((o): TestOption[] => {
        if (!o || typeof o !== 'object') return [];
        const { text, isCorrect, feedback } = o as Record<string, unknown>;
        if (typeof text !== 'string') return [];
        return [
            {
                id: nanoid(),
                text,
                isCorrect: isCorrect === true,
                ...(typeof feedback === 'string' && feedback ? { feedback } : {}),
            },
        ];
    });
}

/** A two-part spec from an untrusted file, with fresh option ids; undefined when part A has no options. */
export function importTwoPart(raw: unknown): TwoPartQuestion | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const { a, b, scoring, partAWeight } = raw as Record<string, unknown>;
    if (!a || typeof a !== 'object' || !b || typeof b !== 'object') return undefined;
    const rawA = a as Record<string, unknown>;
    const rawB = b as Record<string, unknown>;
    const aOptions = importOptions(rawA.options);
    if (aOptions.length === 0) return undefined;
    const evidence = rawB.mode === 'evidence';
    const spec: TwoPartQuestion = {
        a: {
            prompt: typeof rawA.prompt === 'string' ? rawA.prompt : '',
            options: aOptions,
            ...(rawA.multi === true ? { multi: true } : {}),
        },
        b: {
            prompt: typeof rawB.prompt === 'string' ? rawB.prompt : '',
            mode: evidence ? 'evidence' : 'reason',
        },
    };
    if (evidence) {
        if (typeof rawB.hotTextPassage === 'string') spec.b.hotTextPassage = rawB.hotTextPassage;
        const indices = Array.isArray(rawB.hotTextCorrectIndices)
            ? rawB.hotTextCorrectIndices.filter((i): i is number => Number.isInteger(i) && i >= 0)
            : [];
        if (indices.length > 0) spec.b.hotTextCorrectIndices = indices;
    } else {
        spec.b.options = importOptions(rawB.options);
        if (rawB.multi === true) spec.b.multi = true;
    }
    if (scoring === 'independent' || scoring === 'all-or-nothing' || scoring === 'dependent') spec.scoring = scoring;
    if (typeof partAWeight === 'number' && partAWeight >= 0 && partAWeight <= 1) spec.partAWeight = partAWeight;
    return spec;
}
