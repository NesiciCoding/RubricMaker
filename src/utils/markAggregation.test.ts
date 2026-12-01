import { describe, expect, it } from 'vitest';
import { marksForStudent, summarizeByStudent, summarizeClass, summarizeMarks } from './markAggregation';
import type { DocumentMark } from '../types';

const mark = (id: string, attachmentId: string, symbolId: string, status: DocumentMark['status'] = 'noted') =>
    ({
        id,
        attachmentId,
        symbolId,
        status,
        anchor: { from: 1, to: 2 },
        authorId: 't',
        createdAt: '',
    }) as DocumentMark;

const attachments = [
    { id: 'a1', studentId: 's1' },
    { id: 'a2', studentId: 's2' },
    { id: 'a3', studentId: undefined },
];
const marks = [
    mark('1', 'a1', 'sp'),
    mark('2', 'a1', 'sp', 'accepted'),
    mark('3', 'a1', 'del'),
    mark('4', 'a1', 'del', 'rejected'),
    mark('5', 'a2', 'sp'),
    mark('6', 'a3', 'sp'),
];

describe('markAggregation', () => {
    it('counts by symbol, most frequent first, ignoring rejected marks', () => {
        expect(summarizeMarks(marks.filter((m) => m.attachmentId === 'a1'))).toEqual({
            total: 3,
            accepted: 1,
            bySymbol: [
                { symbolId: 'sp', count: 2 },
                { symbolId: 'del', count: 1 },
            ],
        });
    });

    it('breaks ties by symbol id so the order is stable', () => {
        const { bySymbol } = summarizeMarks([mark('1', 'a', 'tr'), mark('2', 'a', 'del')]);
        expect(bySymbol.map((s) => s.symbolId)).toEqual(['del', 'tr']);
    });

    it('reads empty for no marks and for only rejected marks', () => {
        expect(summarizeMarks([]).total).toBe(0);
        expect(summarizeMarks([mark('1', 'a', 'sp', 'rejected')]).bySymbol).toEqual([]);
    });

    it('finds a student’s marks through their attachments only', () => {
        expect(marksForStudent(marks, attachments, 's2').map((m) => m.id)).toEqual(['5']);
        expect(marksForStudent(marks, attachments, 'nobody')).toEqual([]);
    });

    it('summarises per student, skipping students with no marks and documents with no owner', () => {
        const byStudent = summarizeByStudent(marks, attachments);
        expect([...byStudent.keys()].sort()).toEqual(['s1', 's2']);
        expect(byStudent.get('s2')?.total).toBe(1);
    });

    it('summarises a class from its members’ documents', () => {
        expect(summarizeClass(marks, attachments, ['s1', 's2']).total).toBe(4);
        expect(summarizeClass(marks, attachments, ['s2']).bySymbol).toEqual([{ symbolId: 'sp', count: 1 }]);
        expect(summarizeClass(marks, attachments, []).total).toBe(0);
    });
});
