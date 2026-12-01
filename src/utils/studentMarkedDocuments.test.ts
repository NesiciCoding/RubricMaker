import { describe, expect, it } from 'vitest';
import { parseMarkedDocuments } from './studentMarkedDocuments';

const row = (over: Record<string, unknown> = {}) => ({
    attachment_id: 'a1',
    student_id: 's1',
    name: 'Essay.html',
    storage_path: 'u/a1',
    shared_at: '2026-12-01T00:00:00Z',
    marks: [
        { id: 'm2', symbolId: 'del', anchor: { from: 20, to: 25 }, status: 'noted', note: 'cut this' },
        { id: 'm1', symbolId: 'sp', anchor: { from: 3, to: 8 }, status: 'proposed', snippetHash: 'h' },
    ],
    ...over,
});

describe('parseMarkedDocuments', () => {
    it('returns marks in reading order with no author', () => {
        const [doc] = parseMarkedDocuments([row()]);
        expect(doc!.marks.map((m) => m.id)).toEqual(['m1', 'm2']);
        expect(doc!.marks.every((m) => m.authorId === '' && m.attachmentId === 'a1')).toBe(true);
        expect(doc!.marks[1]!.note).toBe('cut this');
        expect(doc!.marks[0]).not.toHaveProperty('note');
    });

    it('drops malformed marks and withdrawn ones, and skips a document left with none', () => {
        const docs = parseMarkedDocuments([
            row({
                marks: [
                    { id: 'x', symbolId: 'sp', anchor: { from: 5, to: 5 } },
                    { id: 'y', symbolId: 'sp', anchor: { from: 1, to: 2 }, status: 'rejected' },
                    'junk',
                    null,
                ],
            }),
            row({
                attachment_id: 'a2',
                marks: [{ id: 'ok', symbolId: 'sp', anchor: { from: 1, to: 2 }, status: 'weird' }],
            }),
        ]);
        expect(docs.map((d) => d.attachmentId)).toEqual(['a2']);
        expect(docs[0]!.marks[0]!.status).toBe('noted');
    });

    it('skips rows missing what the page needs, and tolerates a non-array', () => {
        expect(parseMarkedDocuments(null)).toEqual([]);
        expect(parseMarkedDocuments([row({ storage_path: null }), row({ student_id: undefined }), 5])).toEqual([]);
    });

    it('lists the most recently released document first', () => {
        const docs = parseMarkedDocuments([
            row({ attachment_id: 'old', shared_at: '2026-01-01T00:00:00Z' }),
            row({ attachment_id: 'new', shared_at: '2026-12-01T00:00:00Z' }),
        ]);
        expect(docs.map((d) => d.attachmentId)).toEqual(['new', 'old']);
    });

    it('never copies a replacement text or any other field the server did not intend to send', () => {
        const [doc] = parseMarkedDocuments([
            row({
                marks: [
                    {
                        id: 'm',
                        symbolId: 'sp',
                        anchor: { from: 1, to: 2 },
                        payload: { text: 'ANSWER' },
                        appliedEdit: true,
                    },
                ],
            }),
        ]);
        expect(JSON.stringify(doc)).not.toContain('ANSWER');
        expect(doc!.marks[0]).not.toHaveProperty('payload');
        expect(doc!.marks[0]).not.toHaveProperty('appliedEdit');
    });
});
