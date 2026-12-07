import { beforeAll, describe, expect, it } from 'vitest';
import { initTestI18n } from '../test-utils/initI18n';
import { stripParadigmKey } from '../../supabase/functions/_shared/testScoring';
import {
    acceptText,
    importParadigmTable,
    paradigmKeyText,
    paradigmRates,
    paradigmResponseText,
    paradigmRowLabel,
    parseAcceptText,
    parseParadigmBlock,
} from './paradigmTable';
import { formatCorrectAnswer, formatGivenAnswer } from './testAnswerText';
import { cellState } from './responseCells';
import { parseTestData } from './testImport';
import { parseQuestionBankJson } from './questionBankImport';
import type { TestQuestion } from '../types';

beforeAll(async () => {
    await initTestI18n();
});

const verbs: TestQuestion = {
    id: 'pt',
    prompt: 'Irregular verbs',
    type: 'paradigm-table',
    points: 4,
    paradigmColumns: [
        { id: 'inf', label: 'Infinitive' },
        { id: 'past', label: 'Past simple' },
        { id: 'pp', label: 'Past participle' },
    ],
    paradigmRows: [
        { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] }, pp: { accept: ['gone'] } } },
        { id: 'be', cells: { inf: { given: 'be' }, past: { accept: ['was', 'were'] }, pp: { accept: ['been'] } } },
    ],
};

describe('paradigm table text', () => {
    it('names a row by its first given cell', () => {
        expect(paradigmRowLabel(verbs.paradigmRows![1], verbs.paradigmColumns!)).toBe('be');
        expect(paradigmRowLabel({ id: 'x', cells: { inf: { given: ' ' } } }, verbs.paradigmColumns!)).toBe('');
    });

    it('writes the student answer and the key row by row, cell by cell', () => {
        const response = '{"go:past":"went","be:pp":"been"}';
        expect(paradigmResponseText(verbs, response)).toBe('go | [went] | [___]; be | [___] | [been]');
        expect(formatGivenAnswer(verbs, { questionId: 'pt', response })).toBe(
            'go | [went] | [___]; be | [___] | [been]'
        );
        expect(paradigmKeyText(verbs)).toBe('go | went | gone; be | was / were | been');
        expect(formatCorrectAnswer(verbs)).toBe(paradigmKeyText(verbs));
    });

    it('round-trips accepted alternatives as "a | b"', () => {
        expect(parseAcceptText(' was |were| ')).toEqual(['was', 'were']);
        expect(acceptText({ accept: ['was', 'were'] })).toBe('was | were');
        expect(acceptText(undefined)).toBe('');
    });
});

describe('parseParadigmBlock', () => {
    it('reads headings, gives the first column and turns the rest into gaps', () => {
        const parsed = parseParadigmBlock('infinitive\tpast\tparticiple\ngo\twent\tgone\nbe\twas|were\t\n')!;
        expect(parsed.columns.map((c) => c.label)).toEqual(['infinitive', 'past', 'participle']);
        const [inf, past, pp] = parsed.columns.map((c) => c.id);
        expect(parsed.rows.map((r) => r.cells)).toEqual([
            { [inf]: { given: 'go' }, [past]: { accept: ['went'] }, [pp]: { accept: ['gone'] } },
            { [inf]: { given: 'be' }, [past]: { accept: ['was', 'were'] }, [pp]: { given: '' } },
        ]);
    });

    it('accepts comma-separated text and refuses a block it cannot read as a table', () => {
        expect(parseParadigmBlock('a,b\nx,y')!.rows).toHaveLength(1);
        expect(parseParadigmBlock('only one line')).toBeNull();
        expect(parseParadigmBlock('single\ncolumn')).toBeNull();
    });
});

describe('paradigmRates', () => {
    it('counts right gap answers per column and per row, leaving out columns without gaps', () => {
        const rates = paradigmRates(verbs, ['{"go:past":"went","go:pp":"went","be:past":"was","be:pp":"been"}', '{}']);
        expect(rates.columns).toEqual([
            { id: 'past', label: 'Past simple', correct: 2, total: 4 },
            { id: 'pp', label: 'Past participle', correct: 1, total: 4 },
        ]);
        expect(rates.rows).toEqual([
            { id: 'go', label: 'go', correct: 1, total: 4 },
            { id: 'be', label: 'be', correct: 2, total: 4 },
        ]);
    });
});

describe('paradigm table cell state', () => {
    it('is empty until a gap holds text, then follows the score', () => {
        expect(cellState(verbs, { questionId: 'pt', response: '{"go:past":"  "}' })).toBe('empty');
        expect(cellState(verbs, { questionId: 'pt', response: 'null' })).toBe('empty');
        expect(cellState(verbs, { questionId: 'pt', response: '{"go:past":"went"}' })).toBe('incorrect');
        expect(
            cellState(verbs, {
                questionId: 'pt',
                response: '{"go:past":"went","go:pp":"gone","be:past":"were","be:pp":"been"}',
            })
        ).toBe('correct');
    });
});

describe('stripParadigmKey', () => {
    it('keeps given cells and empties every gap, so no accepted answer reaches the student', () => {
        expect(stripParadigmKey(verbs.paradigmRows)).toEqual([
            { id: 'go', cells: { inf: { given: 'go' }, past: {}, pp: {} } },
            { id: 'be', cells: { inf: { given: 'be' }, past: {}, pp: {} } },
        ]);
        expect(JSON.stringify(stripParadigmKey(verbs.paradigmRows))).not.toContain('went');
    });

    it('drops malformed rows instead of passing them through', () => {
        expect(stripParadigmKey('rows')).toEqual([]);
        expect(stripParadigmKey([null, { cells: {} }, { id: 'r', cells: { a: 'x', b: { given: 3 } } }])).toEqual([
            { id: 'r', cells: { a: {}, b: {} } },
        ]);
    });
});

describe('importing paradigm tables', () => {
    const file = {
        name: 'Verbs',
        questions: [
            {
                type: 'paradigm-table',
                prompt: 'Fill in the table',
                points: 2,
                paradigmScoring: 'per-row',
                paradigmColumns: [
                    { id: 'inf', label: 'Infinitive' },
                    { id: 'past', label: 'Past' },
                ],
                paradigmRows: [
                    { cells: { inf: { given: 'go' }, past: { accept: ['went', 7] } } },
                    { cells: { inf: { given: 'be' }, past: { accept: ['was', 'were'] }, nope: { given: 'x' } } },
                ],
            },
        ],
    };

    it('keeps the table through a test file with fresh ids and warns about a cell in an unknown column', () => {
        const result = parseTestData(file);
        const [question] = result.tests[0].questions;
        const [inf, past] = question.paradigmColumns!;
        expect(inf.id).not.toBe('inf');
        expect(question.paradigmScoring).toBe('per-row');
        expect(question.paradigmRows!.map((r) => r.cells)).toEqual([
            { [inf.id]: { given: 'go' }, [past.id]: { accept: ['went'] } },
            { [inf.id]: { given: 'be' }, [past.id]: { accept: ['was', 'were'] } },
        ]);
        expect(result.warnings.some((w) => w.key === 'importTest.warn_unknown_column')).toBe(true);
    });

    it('keeps the table through a question bank file', () => {
        const result = parseQuestionBankJson(JSON.stringify({ items: [{ question: file.questions[0] }] }));
        const question = result.items[0].question!;
        expect(question.type).toBe('paradigm-table');
        expect(question.paradigmRows).toHaveLength(2);
    });

    it('ignores a table without columns', () => {
        expect(importParadigmTable([], [{ cells: {} }])).toBeNull();
        expect(importParadigmTable(undefined, undefined)).toBeNull();
    });

    it('keeps a column’s grammar tag', () => {
        const parsed = importParadigmTable(
            [
                { label: 'Past', grammarItemId: 'gr-past-simple-irregular' },
                { label: 'Other', grammarItemId: ['x'] },
            ],
            []
        );
        expect(parsed?.columns[0].grammarItemId).toBe('gr-past-simple-irregular');
        expect(parsed?.columns[1]).not.toHaveProperty('grammarItemId');
    });
});
