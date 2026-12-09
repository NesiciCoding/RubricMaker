import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../i18n';
import type { TestQuestion } from '../types';
import EiMarker from '../components/Tests/EiMarker';
import {
    autoGradeVerdict,
    autoScoreResponse,
    eiPoints,
    parseEiRecordings,
    stripEiKey,
} from '../../supabase/functions/_shared/testScoring';
import { eiRecordSeconds, importEiSentences } from '../utils/eiImport';
import { formatGivenAnswer } from '../utils/testAnswerText';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { convertQuestionType } from '../utils/questionTypeConvert';
import { answerSpaceFor } from '../utils/testExamContent';

const question: TestQuestion = {
    id: 'ei',
    type: 'elicited-imitation',
    prompt: 'Repeat.',
    points: 8,
    eiSentences: [
        { id: 'a', text: 'I like tea.', syllables: 4 },
        { id: 'b', text: 'She has lived here since last summer.', syllables: 10, audioUrl: 'https://x.test/b.mp3' },
    ],
};
const rec = { dataUri: 'data:audio/webm;base64,AAAA', mimeType: 'audio/webm', durationSec: 3 };
const response = JSON.stringify({ a: rec, b: rec });

describe('elicited imitation scoring', () => {
    it('derives points from the 0-4 marks and counts an unmarked sentence as 0', () => {
        expect(eiPoints(question, { a: 4, b: 4 })).toBe(8);
        expect(eiPoints(question, { a: 4, b: 0 })).toBe(4);
        expect(eiPoints(question, { a: 2 })).toBe(2);
        expect(eiPoints(question, undefined)).toBe(0);
        expect(eiPoints(question, { a: 9, b: -3 })).toBe(4);
        expect(eiPoints({ ...question, eiSentences: [] }, { a: 4 })).toBe(0);
    });

    it('is always a teacher decision and auto-scores nothing', () => {
        expect(autoScoreResponse(question, response)).toBe(0);
        expect(autoGradeVerdict(question, response)).toMatchObject({ confident: false, reason: 'manual-type' });
    });

    it('keeps an id such as toString out of the inherited keys', () => {
        expect(parseEiRecordings('{}').toString).toBeUndefined();
        expect(Object.keys(parseEiRecordings(''))).toEqual([]);
    });

    it('counts only recordings of sentences that still exist', () => {
        const rec = { dataUri: 'data:audio/webm;base64,AAAA', mimeType: 'audio/webm', durationSec: 1 };
        const text = formatGivenAnswer(
            { ...question, eiSentences: [{ id: 'a', text: 'One.' }] },
            { questionId: 'ei', response: JSON.stringify({ a: rec, b: rec }) }
        );
        expect(text).toContain('1/1');
    });

    it('reads only real audio recordings from the answer', () => {
        expect(Object.keys(parseEiRecordings(response))).toEqual(['a', 'b']);
        expect(parseEiRecordings(JSON.stringify({ a: { dataUri: 'https://evil.test/x' }, b: null }))).toEqual({});
        expect(parseEiRecordings('not json')).toEqual({});
    });
});

describe('elicited imitation student payload', () => {
    it('sends the text only for a sentence that has no clip', () => {
        expect(stripEiKey(question.eiSentences)).toEqual([
            { id: 'a', text: 'I like tea.', syllables: 4 },
            { id: 'b', audioUrl: 'https://x.test/b.mp3', syllables: 10 },
        ]);
        expect(stripEiKey(undefined)).toEqual([]);
    });

    it.each(['get-test-assignment', 'next-placement-question'])('%s strips the sentences', (name) => {
        const source = readFileSync(resolve(__dirname, `../../supabase/functions/${name}/index.ts`), 'utf8');
        expect(source).toMatch(/\beiSentences,\n[\s\S]*?\.\.\.rest\n/);
        expect(source).toContain('eiSentences: stripEiKey(eiSentences)');
    });
});

describe('EiMarker', () => {
    it('lets the teacher mark each sentence and shows the points that follow', () => {
        let marks: Record<string, number> = {};
        const { rerender } = render(
            <EiMarker question={question} response={response} marks={marks} onChange={(m) => (marks = m)} />
        );
        fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '4' } });
        expect(marks).toEqual({ a: 4 });
        rerender(<EiMarker question={question} response={response} marks={marks} onChange={(m) => (marks = m)} />);
        expect(screen.getByText(/4 of 8|4 \/ 8|Points: 4/)).toBeTruthy();
        expect(document.querySelectorAll('audio')).toHaveLength(2);
    });

    it('shows marks read-only without an onChange', () => {
        render(<EiMarker question={question} response={response} marks={{ a: 3 }} />);
        expect(screen.queryByRole('combobox')).toBeNull();
        expect(screen.getByText('3 / 4')).toBeTruthy();
    });
});

describe('elicited imitation helpers', () => {
    it('imports sentences with repaired ids and a plausible syllable count', () => {
        const items = importEiSentences([
            { id: 'x', text: 'One.', syllables: 2.4 },
            { id: 'x', text: 'Two.', syllables: -1 },
            { text: 5 },
        ]);
        expect(items).toHaveLength(2);
        expect(new Set(items?.map((s) => s.id)).size).toBe(2);
        expect(items?.[0].syllables).toBe(2);
        expect(items?.[1].syllables).toBeUndefined();
        expect(importEiSentences([])).toBeUndefined();
    });

    it('gives longer sentences more time within bounds', () => {
        expect(eiRecordSeconds({})).toBe(10);
        expect(eiRecordSeconds({ syllables: 2 })).toBe(5);
        expect(eiRecordSeconds({ syllables: 20 })).toBe(14);
        expect(eiRecordSeconds({ syllables: 500 })).toBe(30);
    });

    it('needs a sentence, formats the answer, converts and has no paper form', () => {
        expect(testQuestionIssues({ ...question, eiSentences: [{ id: 'a', text: ' ' }] })).toContain('ei_no_sentences');
        expect(testQuestionIssues(question)).toEqual([]);
        expect(
            testQuestionIssues({
                ...question,
                eiSentences: [...(question.eiSentences ?? []), { id: 'z', text: '', audioUrl: 'https://x/a.mp3' }],
            })
        ).toContain('ei_sentence_no_text');
        expect(formatGivenAnswer(question, { questionId: 'ei', response })).toContain('2/2');
        expect(convertQuestionType(question, 'short-answer').question.eiSentences).toBeUndefined();
        expect(
            convertQuestionType({ ...question, type: 'short-answer', eiSentences: undefined }, 'elicited-imitation')
                .question.eiSentences
        ).toHaveLength(1);
        expect(answerSpaceFor(question)).toEqual({ kind: 'none' });
    });
});
