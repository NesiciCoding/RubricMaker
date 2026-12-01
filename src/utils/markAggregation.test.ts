import { describe, expect, it } from 'vitest';
import type { DocumentMark } from '../types';
import { marksForStudent, studentIdForMark, summarizeMarks, summarizeMarksForStudents } from './markAggregation';

function mark(id: string, symbolId: string, extra: Partial<DocumentMark> = {}): DocumentMark {
    return {
        id,
        attachmentId: 'att-1',
        authorId: 't',
        symbolId,
        anchor: { from: 1, to: 2 },
        status: 'noted',
        createdAt: '2026-01-01',
        ...extra,
    };
}

const attachments = [
    { id: 'att-1', studentId: 's1' },
    { id: 'att-2', studentId: 's2' },
    { id: 'att-3', studentId: undefined },
];
const submissions = [{ id: 'sub-1', assignmentStudentId: 's2' }];

describe('summarizeMarks', () => {
    it('counts by symbol, most frequent first, ties by id', () => {
        const s = summarizeMarks([mark('1', 'tr'), mark('2', 'sp'), mark('3', 'sp'), mark('4', 'del')]);
        expect(s.total).toBe(4);
        expect(s.bySymbol.map((x) => [x.symbolId, x.count])).toEqual([
            ['sp', 2],
            ['del', 1],
            ['tr', 1],
        ]);
    });

    it('counts accepted corrections per symbol and per status', () => {
        const s = summarizeMarks([mark('1', 'ital', { status: 'accepted' }), mark('2', 'ital'), mark('3', 'sp')]);
        expect(s.bySymbol.find((x) => x.symbolId === 'ital')).toMatchObject({ count: 2, accepted: 1 });
        expect(s.byStatus).toEqual({ noted: 2, proposed: 0, accepted: 1, rejected: 0 });
    });

    it('does not count a rejected mark as feedback', () => {
        const s = summarizeMarks([mark('1', 'sp', { status: 'rejected' }), mark('2', 'sp')]);
        expect(s.total).toBe(1);
        expect(s.byStatus.rejected).toBe(1);
        expect(s.bySymbol[0]!.count).toBe(1);
    });

    it('reads an unknown symbol as advisory instead of throwing', () => {
        expect(summarizeMarks([mark('1', 'made-up')]).bySymbol[0]).toMatchObject({ family: 'advisory' });
    });

    it('is empty for no marks', () => {
        expect(summarizeMarks([])).toEqual({
            total: 0,
            byStatus: { noted: 0, proposed: 0, accepted: 0, rejected: 0 },
            bySymbol: [],
        });
    });
});

describe('student attribution', () => {
    it('resolves through the attachment, or through the essay submission', () => {
        expect(studentIdForMark(mark('1', 'sp'), attachments, submissions)).toBe('s1');
        expect(studentIdForMark(mark('2', 'sp', { essayId: 'sub-1' }), attachments, submissions)).toBe('s2');
    });

    it('leaves out marks whose document is gone or unowned', () => {
        expect(studentIdForMark(mark('1', 'sp', { attachmentId: 'gone' }), attachments)).toBeUndefined();
        expect(studentIdForMark(mark('2', 'sp', { attachmentId: 'att-3' }), attachments)).toBeUndefined();
    });

    it('filters one student and sums a class', () => {
        const marks = [
            mark('1', 'sp'),
            mark('2', 'sp', { attachmentId: 'att-2' }),
            mark('3', 'del', { essayId: 'sub-1' }),
        ];
        expect(marksForStudent(marks, 's1', attachments, submissions).map((m) => m.id)).toEqual(['1']);
        expect(summarizeMarksForStudents(marks, new Set(['s2']), attachments, submissions).total).toBe(2);
    });
});
