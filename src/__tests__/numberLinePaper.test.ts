import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import type { Test, TestQuestion } from '../types';
import {
    DEFAULT_EXAM_EXPORT_OPTIONS,
    answerSpaceFor,
    numberLineBookletMarkers,
    paperInstructions,
    subItemCount,
} from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { exportExamDocx } from '../utils/testExamExportDocx';
import { numberLineTicks } from '../utils/numberLineScale';
import { importNumberLine, importNumberLineBands, importNumberLineTargets } from '../utils/numberLineImport';
import { parseTestJson } from '../utils/testImport';
import { parseQuestionBankJson } from '../utils/questionBankImport';
import { formatCorrectAnswer, formatGivenAnswer } from '../utils/testAnswerText';
import { cellState } from '../utils/responseCells';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { calcTestItemAnalysis } from '../utils/testSummaryAggregator';
import { convertQuestionType } from '../utils/questionTypeConvert';
import type { StudentTest } from '../types';

const saved: Blob[] = [];
vi.mock('file-saver', () => ({ saveAs: (blob: Blob) => saved.push(blob) }));

const timeline: TestQuestion = {
    id: 'nl',
    type: 'number-line',
    prompt: 'Place the events.',
    points: 2,
    numberLine: { min: 1900, max: 2000, step: 1, labels: [{ at: 1950, text: '1950' }] },
    numberLineTargets: [
        { id: 'moon', label: 'Moon landing', value: 1969 },
        { id: 'wall', value: 1989 },
    ],
};
const testOf = (questions: TestQuestion[]): Test =>
    ({ id: 't', name: 'T', questions, requireSEB: false, shuffleQuestions: false, createdAt: '2026-01-01' }) as Test;

describe('number line on paper', () => {
    it('places the ends and labels as ticks, a label at an end replacing its number', () => {
        expect(numberLineTicks(timeline.numberLine!)).toEqual([
            { percent: 0, text: '1900' },
            { percent: 50, text: '1950' },
            { percent: 100, text: '2000' },
        ]);
        expect(numberLineTicks({ min: 0, max: 1, labels: [{ at: 0, text: 'none' }] })[0]).toEqual({
            percent: 0,
            text: 'none',
        });
        expect(numberLineTicks({ min: 5, max: 5 })).toEqual([]);
    });

    it('prints the line on the answer sheet, the markers in the booklet', () => {
        expect(answerSpaceFor(timeline)).toEqual({ kind: 'number-line', numberLine: timeline.numberLine });
        expect(answerSpaceFor({ ...timeline, numberLine: undefined })).toEqual({ kind: 'subitems', subItemCount: 2 });
        expect(subItemCount(timeline)).toBe(2);
        expect(paperInstructions(timeline)).toEqual([{ key: 'paper_number_line' }]);
        expect(numberLineBookletMarkers(timeline)).toEqual([
            { number: 1, label: 'Moon landing' },
            { number: 2, label: '' },
        ]);
        const html = buildExamBookletHtml(testOf([timeline]), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('<li>Moon landing</li><li>Point 2</li>');
    });

    it('draws the line in the .docx answer sheet with its tick labels', async () => {
        saved.length = 0;
        await exportExamDocx(testOf([timeline]), { attachmentMode: 'inline', scanMarkers: false });
        const zip = await JSZip.loadAsync(saved[0]);
        const xmlOf = async (suffix: string) => {
            const name = Object.keys(zip.files).find((f) => f.endsWith(suffix))!;
            const doc = await JSZip.loadAsync(await zip.files[name].async('arraybuffer'));
            return doc.files['word/document.xml'].async('string');
        };
        const sheet = await xmlOf('-answer-sheet.docx');
        for (const tick of ['1900', '1950', '2000']) expect(sheet).toContain(`>${tick}<`);
        const booklet = await xmlOf('-booklet.docx');
        expect(booklet).toContain('Moon landing');
        expect(booklet).toContain('Point 2');
    });
});

describe('number line in files', () => {
    it('keeps a well-formed scale, markers and bands and drops the rest', () => {
        expect(importNumberLine({ min: 0, max: 10, step: -1, labels: [{ at: 5, text: 'half' }, { at: 'x' }] })).toEqual(
            { min: 0, max: 10, labels: [{ at: 5, text: 'half' }] }
        );
        expect(importNumberLine({ min: 0 })).toBeUndefined();
        const targets = importNumberLineTargets([{ id: 'a', value: 3 }, { id: 'a', label: 'b' }, 7])!;
        expect(targets).toHaveLength(2);
        expect(targets[0]).toEqual({ id: 'a', value: 3 });
        expect(targets[1].id).not.toBe('a');
        expect(targets[1].label).toBe('b');
        expect(
            importNumberLineBands([
                { withinPct: 5, credit: 2 },
                { withinPct: -1, credit: 1 },
            ])
        ).toEqual([{ withinPct: 5, credit: 1 }]);
        expect(importNumberLineBands([])).toBeUndefined();
    });

    it('imports a number line from a test file and a bank file', () => {
        const fields = {
            prompt: 'Place it',
            type: 'number-line',
            points: 1,
            numberLine: { min: 0, max: 1 },
            numberLineTargets: [{ id: 'q', value: 0.75 }],
            numberLineBands: [{ withinPct: 10, credit: 0.5 }],
        };
        const expected = {
            type: 'number-line',
            numberLine: { min: 0, max: 1 },
            numberLineTargets: [{ id: 'q', value: 0.75 }],
            numberLineBands: [{ withinPct: 10, credit: 0.5 }],
        };
        expect(parseTestJson(JSON.stringify({ name: 'T', questions: [fields] })).tests[0].questions[0]).toMatchObject(
            expected
        );
        expect(
            parseQuestionBankJson(JSON.stringify({ items: [{ question: fields }] })).items[0]?.question
        ).toMatchObject(expected);
    });
});

describe('number line in results and the builder', () => {
    it('writes each point by name, or by number with its place', () => {
        expect(formatGivenAnswer(timeline, { questionId: 'nl', response: '{"moon":1971}' })).toBe(
            'Moon landing: 1971; #2: ___'
        );
        expect(formatCorrectAnswer(timeline)).toBe('Moon landing: 1969; #2: 1989');
    });

    it('shows a cell as empty, right or wrong', () => {
        expect(cellState(timeline, { questionId: 'nl', response: '{}' })).toBe('empty');
        expect(cellState(timeline, { questionId: 'nl', response: '{"moon":1969,"wall":1989}' })).toBe('correct');
        expect(cellState(timeline, { questionId: 'nl', response: '{"moon":1971}' })).toBe('incorrect');
    });

    it('reports how often the class placed each point well enough for full credit', () => {
        const attempt = (studentId: string, response: string): StudentTest => ({
            id: `st-${studentId}`,
            testId: 't',
            studentId,
            status: 'submitted',
            startedAt: '2026-01-01',
            answers: [{ questionId: 'nl', response }],
        });
        const [row] = calcTestItemAnalysis(
            [attempt('a', '{"moon":1969,"wall":1989}'), attempt('b', '{"moon":1972,"wall":1950}')],
            testOf([timeline])
        );
        expect(row.partAccuracy).toEqual([
            { label: '#1 Moon landing', accuracy: 1 },
            { label: '#2 1989', accuracy: 0.5 },
        ]);
    });

    it('flags a line without length, without points, or with a point off the line', () => {
        expect(testQuestionIssues(timeline)).toEqual([]);
        expect(testQuestionIssues({ ...timeline, numberLine: { min: 5, max: 1 }, numberLineTargets: [] })).toEqual([
            'number_line_no_range',
            'number_line_no_targets',
        ]);
        expect(testQuestionIssues({ ...timeline, numberLineTargets: [{ id: 'x', value: 3000 }] })).toEqual([
            'number_line_target_off_scale',
        ]);
    });

    it('drops the line when the type changes, and starts a fresh one when it comes back', () => {
        const { question, dropped } = convertQuestionType(timeline, 'short-answer');
        expect(dropped).toEqual(['numberLine', 'numberLineTargets']);
        const back = convertQuestionType(question, 'number-line').question;
        expect(back.numberLine).toEqual({ min: 0, max: 100 });
        expect(back.numberLineTargets).toHaveLength(1);
    });
});
