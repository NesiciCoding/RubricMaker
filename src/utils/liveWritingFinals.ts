import type { CefrLevel, LiveWritingFinalText, LiveWritingSelfRating } from '../types';
import { computeEssayStats } from './essayTextStats';
import { htmlToPlainText } from './essayUtils';

/**
 * One handed-in (or missing) text of a live-writing round, with the numbers the finals view shows.
 * The gallery cards and the per-student table both read these rows, so a statistic is computed once
 * and the two views cannot disagree.
 */
export interface LiveWritingFinalRow {
    text: LiveWritingFinalText;
    /** 1-based position in the server's order: the anonymous "Text n" label, stable across sorts. */
    number: number;
    sentenceCount: number;
    avgWordsPerSentence: number;
    /** Plain text for the card excerpt; the spotlight renders the sanitised HTML instead. */
    excerpt: string;
}

export function buildFinalRows(texts: LiveWritingFinalText[]): LiveWritingFinalRow[] {
    return texts.map((text, index) => {
        const stats = computeEssayStats(text.contentHtml);
        return {
            text,
            number: index + 1,
            sentenceCount: stats.sentenceCount,
            avgWordsPerSentence: stats.avgWordsPerSentence,
            excerpt: htmlToPlainText(text.contentHtml),
        };
    });
}

const CEFR_ORDER: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const SELF_RATING_ORDER: Record<LiveWritingSelfRating, number> = { unhappy: 0, neutral: 1, happy: 2 };

export function medianWordCount(rows: LiveWritingFinalRow[]): number {
    const values = rows.map((row) => row.text.wordCount).sort((a, b) => a - b);
    if (values.length === 0) return 0;
    const middle = Math.floor(values.length / 2);
    return values.length % 2 === 0 ? Math.round((values[middle - 1] + values[middle]) / 2) : values[middle];
}

/** The middle CEFR estimate (the upper one of an even pair); undefined when no text has one. */
export function medianCefr(rows: LiveWritingFinalRow[]): CefrLevel | undefined {
    const indexes = rows
        .map((row) => (row.text.cefrEstimate ? CEFR_ORDER.indexOf(row.text.cefrEstimate) : -1))
        .filter((index) => index >= 0)
        .sort((a, b) => a - b);
    return indexes.length === 0 ? undefined : CEFR_ORDER[indexes[Math.floor(indexes.length / 2)]];
}

export type FinalsGallerySort = 'votes' | 'words' | 'time';

/** Gallery order: most votes (ties by hand-in time), longest first, or handed in first. */
export function sortGalleryRows(rows: LiveWritingFinalRow[], mode: FinalsGallerySort): LiveWritingFinalRow[] {
    const handedIn = (row: LiveWritingFinalRow) => row.text.handedInAt ?? '';
    const sorted = [...rows];
    if (mode === 'words') sorted.sort((a, b) => b.text.wordCount - a.text.wordCount);
    else if (mode === 'time') sorted.sort((a, b) => handedIn(a).localeCompare(handedIn(b)));
    else sorted.sort((a, b) => b.text.votesReceived - a.text.votesReceived || handedIn(a).localeCompare(handedIn(b)));
    return sorted;
}

export type FinalsColumn = 'student' | 'words' | 'sentences' | 'cefr' | 'votes' | 'selfCheck' | 'handedIn' | 'grading';

export interface FinalsTableSort {
    column: FinalsColumn;
    direction: 'asc' | 'desc';
}

function columnValue(row: LiveWritingFinalRow, column: Exclude<FinalsColumn, 'student'>): number | undefined {
    const { text } = row;
    switch (column) {
        case 'words':
            return text.wordCount;
        case 'sentences':
            return row.sentenceCount;
        case 'cefr':
            return text.cefrEstimate ? CEFR_ORDER.indexOf(text.cefrEstimate) : undefined;
        case 'votes':
            return text.votesReceived;
        case 'selfCheck':
            return text.selfRating ? SELF_RATING_ORDER[text.selfRating] : undefined;
        case 'handedIn':
            return text.handedInAt ? Date.parse(text.handedInAt) : undefined;
        case 'grading':
            return text.gradingSubmissionId ? 1 : 0;
    }
}

/**
 * The table's order. `label` is what the student column shows — the anonymous "Text n" or, once
 * names are revealed, the name — so sorting by student follows what the teacher sees. Rows without
 * a value (no CEFR estimate, no self-check, not handed in) go last in either direction, and ties
 * keep the server's order.
 */
export function sortTableRows(
    rows: LiveWritingFinalRow[],
    sort: FinalsTableSort,
    label: (row: LiveWritingFinalRow) => string
): LiveWritingFinalRow[] {
    const sign = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
        if (sort.column === 'student') {
            return sign * label(a).localeCompare(label(b), undefined, { numeric: true }) || a.number - b.number;
        }
        const left = columnValue(a, sort.column);
        const right = columnValue(b, sort.column);
        if (left === undefined || right === undefined) {
            if (left === right) return a.number - b.number;
            return left === undefined ? 1 : -1;
        }
        return sign * (left - right) || a.number - b.number;
    });
}
