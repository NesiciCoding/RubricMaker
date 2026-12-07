import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import type { Test, TestQuestion } from '../types';
import {
    COMBINE_LINES,
    DEFAULT_EXAM_EXPORT_OPTIONS,
    answerSpaceFor,
    paperInstructions,
} from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { exportExamDocx } from '../utils/testExamExportDocx';
import { parseTestJson } from '../utils/testImport';
import { parseQuestionBankJson } from '../utils/questionBankImport';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { convertQuestionType } from '../utils/questionTypeConvert';

const saved: Blob[] = [];
vi.mock('file-saver', () => ({ saveAs: (blob: Blob) => saved.push(blob) }));

const combine: TestQuestion = {
    id: 'c',
    type: 'key-word-transformation',
    prompt: '',
    points: 2,
    combineSources: ['The hotel was expensive.', 'We stayed there for a week.'],
    keyWord: 'although',
    expectedAnswers: ['although the hotel was expensive // we stayed there for a week'],
};
const testOf = (questions: TestQuestion[]): Test =>
    ({ id: 't', name: 'T', questions, requireSEB: false, shuffleQuestions: false, createdAt: '2026-01-01' }) as Test;

describe('sentence combining builder checks', () => {
    it('needs no prompt but at least two sentences to join', () => {
        expect(testQuestionIssues(combine)).toEqual([]);
        expect(testQuestionIssues({ ...combine, combineSources: ['One.', '  '] })).toEqual(['too_few_combine_sources']);
        expect(testQuestionIssues({ ...combine, combineSources: undefined })).toContain('empty_prompt');
    });
});

describe('sentence combining on paper', () => {
    it('drops the word-limit line unless the teacher set one', () => {
        expect(paperInstructions(combine)).toEqual([{ key: 'paper_combine' }]);
        expect(paperInstructions({ ...combine, answerWordLimit: { min: 6, max: 20 } })).toEqual([
            { key: 'paper_combine' },
            { key: 'paper_combine_limit', params: { min: 6, max: 20 } },
        ]);
        expect(paperInstructions({ ...combine, combineSources: undefined })).toEqual([
            { key: 'paper_kwt', params: { min: 2, max: 5 } },
        ]);
    });

    it('leaves writing lines for a whole sentence and a short box for a frame with a gap', () => {
        expect(answerSpaceFor(combine)).toEqual({ kind: 'lines', lineCount: COMBINE_LINES });
        expect(answerSpaceFor({ ...combine, gappedSentence: 'The hotel was expensive ___.' })).toEqual({
            kind: 'short',
        });
    });

    it('lists the sentences in the HTML and .docx booklets', async () => {
        const html = buildExamBookletHtml(testOf([combine]), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('<li>The hotel was expensive.</li><li>We stayed there for a week.</li>');

        saved.length = 0;
        await exportExamDocx(testOf([combine]), { attachmentMode: 'inline', scanMarkers: false });
        const zip = await JSZip.loadAsync(saved[0]);
        const name = Object.keys(zip.files).find((f) => f.endsWith('-booklet.docx'))!;
        const doc = await JSZip.loadAsync(await zip.files[name].async('arraybuffer'));
        const xml = await doc.files['word/document.xml'].async('string');
        expect(xml).toContain('1. The hotel was expensive.');
        expect(xml).toContain('2. We stayed there for a week.');
    });
});

describe('sentence combining import and conversion', () => {
    it('reads the sentences from a test file and a bank file, for key word transformation only', () => {
        const fields = { ...combine, prompt: 'Join the sentences.', combineSources: ['A.', 7, 'B.'] };
        expect(parseTestJson(JSON.stringify({ name: 'T', questions: [fields] })).tests[0].questions[0]).toMatchObject({
            combineSources: ['A.', 'B.'],
        });
        expect(
            parseQuestionBankJson(JSON.stringify({ items: [{ question: fields }] })).items[0]?.question
        ).toMatchObject({ combineSources: ['A.', 'B.'] });
        const shortAnswer = { ...fields, type: 'short-answer' };
        expect(
            parseTestJson(JSON.stringify({ name: 'T', questions: [shortAnswer] })).tests[0].questions[0].combineSources
        ).toBeUndefined();
    });

    it('drops the sentences when the question becomes another type and keeps its grammar links', () => {
        const tagged: TestQuestion = { ...combine, linkedGrammarItemIds: ['gr-relative-clause'] };
        const { question, dropped } = convertQuestionType(tagged, 'short-answer');
        expect(question.combineSources).toBeUndefined();
        expect(dropped).toContain('combineSources');
        const back = convertQuestionType({ ...tagged, type: 'translation' }, 'key-word-transformation').question;
        expect(back.linkedGrammarItemIds).toEqual(tagged.linkedGrammarItemIds);
    });
});
