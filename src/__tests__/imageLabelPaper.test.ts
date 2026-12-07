import { describe, expect, it } from 'vitest';
import '../i18n';
import type { StudentTest, Test, TestQuestion } from '../types';
import {
    DEFAULT_EXAM_EXPORT_OPTIONS,
    answerKeyText,
    answerSpaceFor,
    imageLabelBookletData,
    paperInstructions,
    subItemCount,
} from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { gridAnswerModel, gridLettersToResponse } from '../utils/examGridAnswers';
import { choiceLettersToResponse } from '../utils/examScanAnswers';
import { formatCorrectAnswer, formatGivenAnswer } from '../utils/testAnswerText';
import { cellState } from '../utils/responseCells';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { calcTestItemAnalysis } from '../utils/testSummaryAggregator';
import { parseTestJson } from '../utils/testImport';
import { parseQuestionBankJson } from '../utils/questionBankImport';
import { convertQuestionType } from '../utils/questionTypeConvert';

const labels: TestQuestion = {
    id: 'il',
    type: 'image-label',
    prompt: 'Label the house.',
    points: 2,
    imageUrl: 'https://example.com/house.png',
    imageLabelZones: [
        { id: 'roof', rect: { x: 10, y: 5, w: 80, h: 30 }, correctLabel: 'roof', altText: 'the top' },
        { id: 'door', rect: { x: 40, y: 60, w: 20, h: 35 }, correctLabel: 'door', altText: 'the middle' },
    ],
    imageLabelDistractors: ['garden'],
};
const hotspot: TestQuestion = {
    ...labels,
    imageLabelMode: 'hotspot',
    imageLabelZones: labels.imageLabelZones!.map(({ correctLabel: _l, ...zone }) => ({
        ...zone,
        isTarget: zone.id === 'door',
    })),
};
const testOf = (questions: TestQuestion[]): Test =>
    ({ id: 't', name: 'T', questions, requireSEB: false, shuffleQuestions: false, createdAt: '2026-01-01' }) as Test;

describe('image-label on paper', () => {
    it('letters the labels alphabetically and keys each zone with its letter', () => {
        expect(imageLabelBookletData(labels).labels).toEqual([
            { letter: 'A', text: 'door' },
            { letter: 'B', text: 'garden' },
            { letter: 'C', text: 'roof' },
        ]);
        expect(answerKeyText(labels)).toBe('1 → C (roof) · 2 → A (door)');
        expect(answerKeyText(hotspot)).toBe('2');
        expect(subItemCount(labels)).toBe(2);
    });

    it('answers labels on a bubble grid and hotspots on numbered bubbles', () => {
        expect(answerSpaceFor(labels)).toEqual({ kind: 'grid', gridRows: 2, optionLetters: ['A', 'B', 'C'] });
        expect(answerSpaceFor(hotspot)).toEqual({ kind: 'choice', optionLetters: ['1', '2'], multiSelect: true });
        expect(paperInstructions(labels)).toEqual([{ key: 'paper_image_label', params: { letters: 'A–C' } }]);
        expect(paperInstructions(hotspot)).toEqual([{ key: 'paper_image_hotspot' }]);
    });

    it('prints the picture once, with a numbered marker on each zone', () => {
        const html = buildExamBookletHtml(testOf([labels]), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html.match(/house\.png/g)).toHaveLength(1);
        expect(html).toContain('left:40%;top:60%;width:20%;height:35%');
        expect(html).toContain('<strong>C</strong>&nbsp;&nbsp;roof');
    });

    it('turns scanned letters and numbers back into the online answer', () => {
        const model = gridAnswerModel(labels)!;
        expect(model.rows.map((row) => row.label)).toEqual(['1 (the top)', '2 (the middle)']);
        expect(JSON.parse(gridLettersToResponse(model, ['C', 'A']))).toEqual({ roof: 'roof', door: 'door' });
        expect(model.fromResponse('{"roof":"ROOF","door":"nope"}')).toEqual(['roof', null]);
        expect(gridAnswerModel(hotspot)).toBeNull();
        expect(JSON.parse(choiceLettersToResponse(hotspot, ['2', '9'], ['1', '2']))).toEqual(['door']);
    });
});

describe('image-label answers in results and exports', () => {
    it('writes zones by number and description', () => {
        const answer = { questionId: 'il', response: '{"roof":"roof"}' };
        expect(formatGivenAnswer(labels, answer)).toBe('1 (the top) → roof; 2 (the middle) → ___');
        expect(formatCorrectAnswer(labels)).toBe('1 (the top) → roof; 2 (the middle) → door');
        expect(formatGivenAnswer(hotspot, { questionId: 'il', response: '["door"]' })).toBe('2 (the middle)');
        expect(formatCorrectAnswer(hotspot)).toBe('2 (the middle)');
    });

    it('shows a cell as empty, right or wrong', () => {
        expect(cellState(labels, { questionId: 'il', response: '{"roof":""}' })).toBe('empty');
        expect(cellState(labels, { questionId: 'il', response: '{"roof":"roof","door":"door"}' })).toBe('correct');
        expect(cellState(hotspot, { questionId: 'il', response: '["roof"]' })).toBe('incorrect');
        expect(cellState(hotspot, { questionId: 'il', response: '[]' })).toBe('empty');
    });

    it('reports how often the class got each zone right', () => {
        const attempt = (studentId: string, response: string): StudentTest => ({
            id: `st-${studentId}`,
            testId: 't',
            studentId,
            status: 'submitted',
            startedAt: '2026-01-01',
            answers: [{ questionId: 'il', response }],
        });
        const [row] = calcTestItemAnalysis(
            [attempt('a', '{"roof":"roof","door":"door"}'), attempt('b', '{"roof":"roof","door":"garden"}')],
            testOf([labels])
        );
        expect(row.partAccuracy).toEqual([
            { label: '#1 roof', accuracy: 1 },
            { label: '#2 door', accuracy: 0.5 },
        ]);
    });
});

describe('image-label in the builder and files', () => {
    it('flags a missing picture, description, label, target and overlapping zones', () => {
        expect(testQuestionIssues(labels)).toEqual([]);
        expect(testQuestionIssues(hotspot)).toEqual([]);
        expect(testQuestionIssues({ ...labels, imageUrl: undefined, imageLabelZones: [] })).toEqual([
            'no_image_label_image',
            'no_image_label_zones',
        ]);
        const [roof, door] = labels.imageLabelZones!;
        expect(
            testQuestionIssues({
                ...labels,
                imageLabelZones: [
                    { ...roof, altText: ' ' },
                    { ...door, correctLabel: '', rect: { ...roof.rect } },
                ],
            })
        ).toEqual(['image_label_zone_no_alt', 'image_label_zone_no_label', 'image_label_zones_overlap']);
        expect(
            testQuestionIssues({
                ...hotspot,
                imageLabelZones: hotspot.imageLabelZones!.map((z) => ({ ...z, isTarget: false })),
            })
        ).toEqual(['no_image_label_target']);
    });

    it('imports zones, extra labels and mode from a test file and a bank file', () => {
        const fields = {
            prompt: 'Label it',
            type: 'image-label',
            points: 2,
            imageUrl: 'https://example.com/x.png',
            imageLabelMode: 'hotspot',
            imageLabelDistractors: ['garden', 3],
            imageLabelZones: [{ id: 'z', rect: { x: 0, y: 0, w: 10, h: 10 }, altText: 'a', isTarget: true }],
        };
        const fromTest = parseTestJson(JSON.stringify({ name: 'T', questions: [fields] })).tests[0].questions[0];
        expect(fromTest).toMatchObject({
            type: 'image-label',
            imageLabelMode: 'hotspot',
            imageLabelDistractors: ['garden'],
            imageLabelZones: [{ id: 'z', isTarget: true, altText: 'a' }],
        });
        const fromBank = parseQuestionBankJson(JSON.stringify({ items: [{ question: fields }] })).items[0]?.question;
        expect(fromBank).toMatchObject({
            type: 'image-label',
            imageLabelMode: 'hotspot',
            imageLabelDistractors: ['garden'],
            imageLabelZones: [{ id: 'z', isTarget: true }],
        });
    });

    it('keeps the picture but drops the zones when the type changes', () => {
        const { question, dropped } = convertQuestionType(labels, 'multiple-choice');
        expect(question.imageUrl).toBe(labels.imageUrl);
        expect(question.imageLabelZones).toBeUndefined();
        expect(dropped).toEqual(['imageLabelZones', 'imageLabelDistractors']);
        expect(convertQuestionType(question, 'image-label').question).toMatchObject({
            imageLabelZones: [],
            imageLabelMode: 'labels',
        });
    });
});
