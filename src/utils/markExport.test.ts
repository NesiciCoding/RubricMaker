import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));
const printForExport = vi.hoisted(() => vi.fn());
vi.mock('./pdfExport', async (importOriginal) => ({
    ...(await importOriginal<typeof import('./pdfExport')>()),
    printForExport,
}));

import { saveAs } from 'file-saver';
import { buildMarkedEssay, formatMarkLine } from './markExport';
import {
    exportEssayDocx,
    exportEssayMarkdown,
    exportEssayPdf,
    exportEssaysBatch,
    marksForSubmission,
} from './essayExport';
import { hashSnippet } from './proofRail';
import type { DocumentMark, EssaySubmission, Student } from '../types';

// ProseMirror positions: paragraph one opens at 0, its text starts at 1 ("I recieve the letter." is
// 21 characters, so the paragraph closes at 23); paragraph two's text starts at 24.
const HTML = '<p>I recieve the letter.</p><p>Second paragraph here.</p>';

function mark(overrides: Partial<DocumentMark> & Pick<DocumentMark, 'id' | 'symbolId' | 'anchor'>): DocumentMark {
    return {
        attachmentId: 'att',
        authorId: 't',
        status: 'noted',
        createdAt: '2026-10-01T10:00:00Z',
        ...overrides,
    };
}

const spelling = mark({
    id: 'm1',
    symbolId: 'sp',
    anchor: { from: 3, to: 10 },
    snippetHash: hashSnippet('recieve'),
    payload: { text: 'receive' },
});
const deletion = mark({
    id: 'm2',
    symbolId: 'del',
    anchor: { from: 24, to: 30 },
    snippetHash: hashSnippet('Second'),
});

describe('buildMarkedEssay', () => {
    it('returns the input untouched when there is nothing to draw', () => {
        expect(buildMarkedEssay({ html: HTML, marks: [] })).toEqual({ html: HTML, listByParagraph: [] });
        const rejected = { ...spelling, status: 'rejected' as const };
        expect(buildMarkedEssay({ html: HTML, marks: [rejected] })).toEqual({ html: HTML, listByParagraph: [] });
    });

    it('wraps the marked words in the family cue and puts a chip after them', () => {
        const { html } = buildMarkedEssay({ html: HTML, marks: [spelling, deletion] });
        const doc = new DOMParser().parseFromString(html, 'text/html');
        expect(doc.querySelector('u.proof-cue-replace')?.textContent).toBe('recieve');
        expect(doc.querySelector('s.proof-cue-delete')?.textContent).toBe('Second');
        expect(Array.from(doc.querySelectorAll('sup.proof-cue-chip')).map((el) => el.textContent)).toEqual([
            'sp',
            'del',
        ]);
        expect(doc.body.textContent).toContain('I recieve');
    });

    it('lists each mark under its paragraph with the instruction and replacement', () => {
        const { listByParagraph } = buildMarkedEssay({ html: HTML, marks: [deletion, spelling] });
        expect(listByParagraph.map((i) => [i.block, i.symbolId, i.snippet, i.replacement])).toEqual([
            [1, 'sp', 'recieve', 'receive'],
            [2, 'del', 'Second', null],
        ]);
        expect(formatMarkLine(listByParagraph[0])).toBe(`sp  recieve → receive — ${listByParagraph[0].label}`);
    });

    it('drops stale and out-of-bounds anchors instead of drawing them on other words', () => {
        const stale = mark({ id: 's', symbolId: 'sp', anchor: { from: 3, to: 10 }, snippetHash: hashSnippet('other') });
        const outside = mark({ id: 'o', symbolId: 'sp', anchor: { from: 500, to: 510 } });
        const result = buildMarkedEssay({ html: HTML, marks: [stale, outside] });
        expect(result).toEqual({ html: HTML, listByParagraph: [] });
    });

    it('keeps overlapping marks and two marks ending on the same spot', () => {
        const wide = mark({ id: 'w', symbolId: 'ul', anchor: { from: 1, to: 10 } });
        const { html, listByParagraph } = buildMarkedEssay({ html: HTML, marks: [wide, spelling] });
        expect(listByParagraph).toHaveLength(2);
        expect(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('sup.proof-cue-chip')).toHaveLength(
            2
        );
    });
});

describe('marksForSubmission', () => {
    it('keeps marks drawn on the essay body or on a given attachment', () => {
        const own = mark({ id: 'a', symbolId: 'sp', anchor: { from: 1, to: 2 }, attachmentId: 'x', essayId: 'sub' });
        const attached = mark({ id: 'b', symbolId: 'sp', anchor: { from: 1, to: 2 }, attachmentId: 'att' });
        const other = mark({ id: 'c', symbolId: 'sp', anchor: { from: 1, to: 2 }, attachmentId: 'y', essayId: 'z' });
        expect(marksForSubmission([own, attached, other], { id: 'sub' }).map((m) => m.id)).toEqual(['a']);
        expect(marksForSubmission([own, attached, other], { id: 'sub' }, 'att').map((m) => m.id)).toEqual(['a', 'b']);
    });
});

const submission = {
    id: 'sub',
    teacherKey: 'tk',
    assignmentStudentId: 's',
    assignmentRubricId: 'r',
    contentHtml: HTML,
    wordCount: 8,
    submittedAt: '2026-10-01T10:00:00Z',
} as EssaySubmission;
const assignment = { title: 'Essay' };
const student: Student = { id: 's', name: 'Sam', classId: 'c' };

async function documentXml(blob: Blob): Promise<string> {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(blob);
    return zip.file('word/document.xml')!.async('string');
}

describe('marked essay exports', () => {
    beforeEach(() => {
        vi.mocked(saveAs).mockClear();
        printForExport.mockClear();
    });

    it('DOCX: strike and underline runs sit on the marked words and the list follows', async () => {
        await exportEssayDocx(assignment, student, submission, undefined, undefined, [spelling, deletion]);
        const xml = await documentXml(vi.mocked(saveAs).mock.calls[0][0] as Blob);
        expect(xml).toMatch(/<w:strike\/>[\s\S]*?<w:t[^>]*>Second<\/w:t>/);
        expect(xml).toMatch(/<w:u [^>]*\/>[\s\S]*?<w:t[^>]*>recieve<\/w:t>/);
        expect(xml).toContain('recieve → receive');
        expect(xml).toContain('¶1');
        expect(xml).toContain('¶2');
    });

    it('DOCX: an unmarked essay exports exactly as before', async () => {
        await exportEssayDocx(assignment, student, submission);
        await exportEssayDocx(assignment, student, submission, undefined, undefined, []);
        const [first, second] = await Promise.all(
            vi.mocked(saveAs).mock.calls.map(([blob]) => documentXml(blob as Blob))
        );
        expect(second).toBe(first);
        expect(first).not.toContain('¶');
    });

    it('PDF: the print document carries the cues and the list', async () => {
        await exportEssayPdf(assignment, student, submission, undefined, [spelling]);
        const html = printForExport.mock.calls[0][0] as string;
        expect(html).toContain('proof-cue');
        expect(html).toContain('proof-mark-list--print');
        expect(html).toContain('recieve → receive');
    });

    it('PDF: an unmarked essay prints no cue or list', async () => {
        await exportEssayPdf(assignment, student, submission);
        const html = printForExport.mock.calls[0][0] as string;
        expect(html).not.toContain('proof-');
    });

    it('Markdown: the list is appended while the body keeps no cues', async () => {
        await exportEssayMarkdown(assignment, student, submission, (name) => name, [spelling]);
        const md = await (vi.mocked(saveAs).mock.calls[0][0] as Blob).text();
        expect(md).toContain('I recieve the letter.');
        expect(md).toContain('- sp  recieve → receive');
        expect(md).not.toContain('proof-cue');
    });

    it('a batch applies each entry its own marks', async () => {
        await exportEssaysBatch(
            [
                { assignment, student, submission, marks: [spelling] },
                { assignment, student, submission },
            ],
            'pdf',
            'combined'
        );
        const html = printForExport.mock.calls[0][0] as string;
        expect(html.match(/proof-mark-list--print/g)).toHaveLength(1);
    });
});
