import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import type { Test, TestQuestion } from '../types';
import { renderClozeSegments } from '../utils/clozeParse';
import { clozeLines, clozeTableRows, effectiveClozeLayout } from '../utils/clozeLayout';
import { gapLimitUsed, importGapWordLimit } from '../utils/gapWordLimit';
import { DEFAULT_EXAM_EXPORT_OPTIONS, paperInstructions } from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { exportExamDocx } from '../utils/testExamExportDocx';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { convertQuestionType } from '../utils/questionTypeConvert';
import { parseTestJson } from '../utils/testImport';
import { parseQuestionBankJson } from '../utils/questionBankImport';

const saved: Blob[] = [];
vi.mock('file-saver', () => ({ saveAs: (blob: Blob) => saved.push(blob) }));

const table: TestQuestion = {
    id: 'tc',
    type: 'cloze',
    points: 2,
    prompt: 'Day | Activity\nMonday | {{swimming|a swim}}\nTuesday | visit to the {{museum}}',
    gapWordLimit: { maxWords: 2, allowNumber: true },
    clozeLayout: 'table',
};
const testOf = (questions: TestQuestion[]): Test =>
    ({ id: 't', name: 'T', questions, requireSEB: false, shuffleQuestions: false, createdAt: '2026-01-01' }) as Test;
const text = (cell: ReturnType<typeof clozeTableRows>[number][number]) =>
    cell.map((s) => (s.type === 'gap' ? `[${s.gap.index}]` : s.text)).join('');

describe('cloze layouts', () => {
    it('splits lines at breaks and cells at |, keeping gaps whole and their alternatives out of the split', () => {
        const rows = clozeTableRows(renderClozeSegments(table.prompt));
        expect(rows.map((row) => row.map(text))).toEqual([
            ['Day', 'Activity'],
            ['Monday', '[0]'],
            ['Tuesday', 'visit to the [1]'],
        ]);
        expect(clozeLines(renderClozeSegments('First {{a}}\n\n  \nSecond'))).toHaveLength(2);
        expect(effectiveClozeLayout(undefined)).toBe('prose');
        expect(effectiveClozeLayout('notes')).toBe('notes');
    });

    it('prints the rule line and the table in the booklet', () => {
        expect(paperInstructions(table)).toEqual([
            { key: 'paper_cloze' },
            { key: 'paper_gap_word_limit_number', params: { count: 2 } },
        ]);
        expect(paperInstructions({ ...table, gapWordLimit: { maxWords: 1 } })[1]).toEqual({
            key: 'paper_gap_word_limit',
            params: { count: 1 },
        });
        const html = buildExamBookletHtml(testOf([table]), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('Write NO MORE THAN 2 WORDS AND/OR A NUMBER for each answer.');
        expect(html).toMatch(/<th [^>]*>Day<\/th><th [^>]*>Activity<\/th>/);
        expect(html).toMatch(/<td [^>]*>visit to the <span [^>]*>\(2\)<\/span><\/td>/);
        const notes = buildExamBookletHtml(
            testOf([{ ...table, clozeLayout: 'notes', prompt: 'Open: {{10am}}\nPrice: {{£5}}' }]),
            DEFAULT_EXAM_EXPORT_OPTIONS
        );
        expect(notes).toMatch(/<div>Open: <span [^>]*>\(1\)<\/span><\/div><div>Price: /);
    });

    it('draws the table in the .docx booklet', async () => {
        saved.length = 0;
        await exportExamDocx(testOf([table]), { attachmentMode: 'inline', scanMarkers: false });
        const zip = await JSZip.loadAsync(saved[0]);
        const name = Object.keys(zip.files).find((f) => f.endsWith('-booklet.docx'))!;
        const xml = await (
            await JSZip.loadAsync(await zip.files[name].async('arraybuffer'))
        ).files['word/document.xml'].async('string');
        expect(xml).toContain('<w:tblHeader/>');
        expect(xml).toContain('>Tuesday<');
        expect(xml).not.toContain('Day | Activity');
    });
});

describe('gap word limit in the builder and files', () => {
    it('counts the words used against the limit, the first number free with “and/or a number”', () => {
        expect(gapLimitUsed({ maxWords: 2, allowNumber: true }, 'two tickets 15')).toBe(2);
        expect(gapLimitUsed({ maxWords: 2 }, 'two tickets 15')).toBe(3);
    });

    it('warns when an accepted answer breaks its own limit', () => {
        expect(testQuestionIssues(table)).toEqual([]);
        expect(testQuestionIssues({ ...table, gapWordLimit: { maxWords: 1 } })).toEqual(['gap_answer_over_limit']);
    });

    it('drops the limit and layout when the cloze becomes a dropdown cloze', () => {
        const { question, dropped } = convertQuestionType(table, 'cloze-dropdown');
        expect(question.gapWordLimit).toBeUndefined();
        expect(dropped).toEqual(expect.arrayContaining(['gapWordLimit', 'clozeLayout']));
    });

    it('imports a usable limit and layout from a test file and a bank file', () => {
        expect(importGapWordLimit({ maxWords: 3, allowNumber: 'yes' })).toEqual({ maxWords: 3 });
        expect(importGapWordLimit({ maxWords: 0 })).toBeUndefined();
        expect(importGapWordLimit('2')).toBeUndefined();
        const fields = {
            prompt: 'Open at {{10am}}',
            type: 'cloze',
            points: 1,
            gapWordLimit: { maxWords: 2, allowNumber: true },
            clozeLayout: 'notes',
        };
        const expected = { gapWordLimit: { maxWords: 2, allowNumber: true }, clozeLayout: 'notes' };
        expect(parseTestJson(JSON.stringify({ name: 'T', questions: [fields] })).tests[0].questions[0]).toMatchObject(
            expected
        );
        expect(
            parseQuestionBankJson(JSON.stringify({ items: [{ question: { ...fields, clozeLayout: 'grid' } }] }))
                .items[0]?.question?.clozeLayout
        ).toBeUndefined();
    });
});
