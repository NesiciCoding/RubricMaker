import { describe, expect, it } from 'vitest';
import type { LiveWritingFinalText } from '../types';
import { buildFinalRows, medianCefr, medianWordCount, sortGalleryRows, sortTableRows } from './liveWritingFinals';

function text(overrides: Partial<LiveWritingFinalText>): LiveWritingFinalText {
    return {
        participantId: 'p',
        studentId: 's',
        displayName: 'Student',
        contentHtml: '<p>One short sentence. Another one here.</p>',
        wordCount: 6,
        votesReceived: 0,
        hidden: false,
        handedInAt: '2026-01-01T10:00:00Z',
        ...overrides,
    };
}

describe('buildFinalRows', () => {
    it('numbers the texts in server order and computes each statistic once', () => {
        const rows = buildFinalRows([
            text({ participantId: 'a', contentHtml: '<p>I write. You <b>read</b> it.</p>' }),
            text({ participantId: 'b' }),
        ]);
        expect(rows.map((row) => row.number)).toEqual([1, 2]);
        expect(rows[0].sentenceCount).toBe(2);
        expect(rows[0].avgWordsPerSentence).toBe(2.5);
        expect(rows[0].excerpt).toBe('I write. You read it.');
    });
});

describe('class medians', () => {
    it('takes the median word count and the middle CEFR estimate, ignoring texts without one', () => {
        const rows = buildFinalRows([
            text({ wordCount: 10, cefrEstimate: 'A2' }),
            text({ wordCount: 30, cefrEstimate: 'B2' }),
            text({ wordCount: 20 }),
            text({ wordCount: 41, cefrEstimate: 'B1' }),
        ]);
        expect(medianWordCount(rows)).toBe(25);
        expect(medianCefr(rows)).toBe('B1');
        expect(medianWordCount([])).toBe(0);
        expect(medianCefr(buildFinalRows([text({})]))).toBeUndefined();
    });
});

describe('sortGalleryRows', () => {
    const rows = buildFinalRows([
        text({ participantId: 'a', votesReceived: 2, wordCount: 5, handedInAt: '2026-01-01T10:02:00Z' }),
        text({ participantId: 'b', votesReceived: 4, wordCount: 9, handedInAt: '2026-01-01T10:03:00Z' }),
        text({ participantId: 'c', votesReceived: 2, wordCount: 7, handedInAt: '2026-01-01T10:01:00Z' }),
    ]);
    const ids = (sorted: typeof rows) => sorted.map((row) => row.text.participantId);

    it('orders by votes (ties by hand-in time), length or hand-in time', () => {
        expect(ids(sortGalleryRows(rows, 'votes'))).toEqual(['b', 'c', 'a']);
        expect(ids(sortGalleryRows(rows, 'words'))).toEqual(['b', 'c', 'a']);
        expect(ids(sortGalleryRows(rows, 'time'))).toEqual(['c', 'a', 'b']);
    });
});

describe('sortTableRows', () => {
    const rows = buildFinalRows([
        text({ participantId: 'a', displayName: 'Zoë', wordCount: 40, cefrEstimate: 'B1', selfRating: 'happy' }),
        text({ participantId: 'b', displayName: 'Adam', wordCount: 12 }),
        text({ participantId: 'c', displayName: 'Mila', wordCount: 40, cefrEstimate: 'A2', handedInAt: undefined }),
    ]);
    const ids = (sorted: typeof rows) => sorted.map((row) => row.text.participantId);
    const anonymous = (row: (typeof rows)[number]) => `Text ${row.number + 9}`;

    it('sorts the student column by what it shows, numbers in numeric order', () => {
        expect(ids(sortTableRows(rows, { column: 'student', direction: 'asc' }, anonymous))).toEqual(['a', 'b', 'c']);
        const byName = (row: (typeof rows)[number]) => row.text.displayName;
        expect(ids(sortTableRows(rows, { column: 'student', direction: 'asc' }, byName))).toEqual(['b', 'c', 'a']);
    });

    it('breaks ties by server order and keeps missing values last in both directions', () => {
        expect(ids(sortTableRows(rows, { column: 'words', direction: 'desc' }, anonymous))).toEqual(['a', 'c', 'b']);
        expect(ids(sortTableRows(rows, { column: 'cefr', direction: 'asc' }, anonymous))).toEqual(['c', 'a', 'b']);
        expect(ids(sortTableRows(rows, { column: 'cefr', direction: 'desc' }, anonymous))).toEqual(['a', 'c', 'b']);
        expect(ids(sortTableRows(rows, { column: 'selfCheck', direction: 'desc' }, anonymous))).toEqual([
            'a',
            'b',
            'c',
        ]);
        expect(ids(sortTableRows(rows, { column: 'handedIn', direction: 'asc' }, anonymous))).toEqual(['a', 'b', 'c']);
    });
});
