import { describe, expect, it } from 'vitest';
import { i18nReady } from '../i18n';
import type { Test, TestQuestion } from '../types';
import { DEFAULT_EXAM_EXPORT_OPTIONS, answerSpaceFor, paperInstructions } from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { convertQuestionType } from '../utils/questionTypeConvert';

const ipa: TestQuestion = {
    id: 'q',
    type: 'short-answer',
    prompt: 'Transcribe "good".',
    points: 1,
    ipaInput: true,
    expectedAnswers: ['/ɡʊd/'],
};
const plain: TestQuestion = { ...ipa, ipaInput: undefined };
const testOf = (questions: TestQuestion[]): Test =>
    ({ id: 't', name: 'T', questions, requireSEB: false, shuffleQuestions: false, createdAt: '2026-01-01' }) as Test;

describe('IPA short answer on paper', () => {
    it('uses the same answer line as a plain short answer', () => {
        expect(answerSpaceFor(ipa)).toEqual(answerSpaceFor(plain));
        expect(answerSpaceFor(ipa).kind).toBe('short');
    });

    it('adds an instruction only for the IPA version', () => {
        expect(paperInstructions(ipa)).toEqual([{ key: 'paper_ipa' }]);
        expect(paperInstructions(plain)).toEqual([]);
    });

    it('prints the instruction in the booklet', async () => {
        await i18nReady;
        const html = buildExamBookletHtml(testOf([ipa]), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('IPA');
    });

    it('drops the IPA settings when the question becomes another type, and keeps the answers', () => {
        const converted = convertQuestionType({ ...ipa, ipaTolerance: { ignoreStress: true } }, 'cloze');
        expect(converted.question.ipaInput).toBeUndefined();
        expect(converted.question.ipaTolerance).toBeUndefined();
        expect(converted.question.expectedAnswers).toEqual(['/ɡʊd/']);
        expect(converted.dropped).toContain('ipaInput');
    });
});
