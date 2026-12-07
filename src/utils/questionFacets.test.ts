import { describe, it, expect } from 'vitest';
import {
    availableFacetKinds,
    decodeColumnFilter,
    encodeColumnFilter,
    facetOptions,
    groupQuestionColumns,
    questionFacetValues,
    questionMatchesFilter,
} from './questionFacets';
import type { Test, TestQuestion } from '../types';

const q = (id: string, extra: Partial<TestQuestion> = {}): TestQuestion => ({
    id,
    prompt: id,
    type: 'short-answer',
    points: 1,
    ...extra,
});

const test: Test = {
    id: 't',
    name: 'T',
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    sections: [
        { id: 'read', title: 'Reading', cefrLevel: 'B1' },
        { id: 'gram', title: '  ', cefrLevel: 'A2' },
    ],
    questions: [
        q('q1', {
            sectionId: 'gram',
            linkedGrammarItemIds: ['gr-past-simple-negative-question', 'gr-present-perfect-simple'],
        }),
        q('q2', { sectionId: 'read', linkedGrammarItemIds: ['gr-present-perfect-simple'] }),
        q('q3', {
            linkedStandards: [
                {
                    guid: 'std-1',
                    statementNotation: 'CCSS.RL.1',
                    description: 'Cite',
                    standardSetTitle: '',
                    jurisdictionTitle: '',
                },
            ],
            frameworkDescriptors: [
                {
                    descriptorId: 'analyse',
                    framework: 'blooms',
                    categoryId: 'analyse',
                    categoryLabelEn: 'Analyse',
                    categoryLabelNl: 'Analyseren',
                    categoryColor: '#000',
                    descriptionEn: 'Compare',
                    descriptionNl: 'Vergelijken',
                },
            ],
        }),
        q('q4', { sectionId: 'read' }),
    ],
};

describe('questionFacets', () => {
    it('labels an untitled section by its position', () => {
        expect(questionFacetValues(test, test.questions[0], 'section')).toEqual([
            { kind: 'section', key: 'gram', label: '2' },
        ]);
    });

    it('resolves retired grammar ids and labels them in the chosen language', () => {
        const values = questionFacetValues(test, test.questions[0], 'grammar', 'nl');
        expect(values.map((v) => v.key)).toEqual(['gr-past-simple-negative', 'gr-present-perfect-simple']);
        expect(values[0].label).toMatch(/ · /);
        expect(values[0].label).not.toContain('gr-past-simple-negative');
    });

    it('collects standards and non-grammar descriptors', () => {
        expect(questionFacetValues(test, test.questions[2], 'standard')[0].label).toBe('CCSS.RL.1');
        expect(questionFacetValues(test, test.questions[2], 'descriptor', 'nl')[0]).toEqual({
            kind: 'descriptor',
            key: 'blooms:analyse',
            label: 'Analyseren · Vergelijken',
        });
    });

    it('orders section options by the test and counts their questions', () => {
        expect(facetOptions(test, 'section').map((o) => [o.key, o.count])).toEqual([
            ['read', 2],
            ['gram', 1],
        ]);
        expect(facetOptions(test, 'cefr').map((o) => o.key)).toEqual(['A2', 'B1']);
    });

    it('counts a link repeated on one question once', () => {
        const std = { guid: 'g', description: 'Cite', standardSetTitle: '', jurisdictionTitle: '' };
        const repeated: Test = { ...test, questions: [q('x', { linkedStandards: [std, std] })] };
        expect(questionFacetValues(repeated, repeated.questions[0], 'standard')).toHaveLength(1);
        expect(facetOptions(repeated, 'standard').map((o) => o.count)).toEqual([1]);
    });

    it('offers only facets the test uses', () => {
        expect(availableFacetKinds(test)).toEqual(['section', 'grammar', 'standard', 'descriptor', 'cefr']);
        expect(availableFacetKinds({ ...test, sections: [], questions: [q('x')] })).toEqual([]);
    });

    it('matches a filter on any of a question’s values', () => {
        const filter = { kind: 'grammar' as const, key: 'gr-present-perfect-simple' };
        expect(test.questions.filter((x) => questionMatchesFilter(test, x, filter)).map((x) => x.id)).toEqual([
            'q1',
            'q2',
        ]);
        expect(questionMatchesFilter(test, test.questions[3], null)).toBe(true);
    });

    it('groups columns by facet with untagged columns last', () => {
        const groups = groupQuestionColumns(test, test.questions, (x) => x, 'section');
        expect(groups.map((g) => [g.key, g.columns.map((c) => c.id)])).toEqual([
            ['read', ['q2', 'q4']],
            ['gram', ['q1']],
            [null, ['q3']],
        ]);
    });

    it('files a multi-tagged question under the preferred value', () => {
        const plain = groupQuestionColumns(test, test.questions.slice(0, 2), (x) => x, 'grammar');
        expect(plain.map((g) => g.key)).toEqual(['gr-past-simple-negative', 'gr-present-perfect-simple']);
        const preferred = groupQuestionColumns(
            test,
            test.questions.slice(0, 2),
            (x) => x,
            'grammar',
            'en',
            'gr-present-perfect-simple'
        );
        expect(preferred.map((g) => [g.key, g.columns.length])).toEqual([['gr-present-perfect-simple', 2]]);
    });

    it('returns one unlabelled group when not grouping', () => {
        expect(groupQuestionColumns(test, test.questions, (x) => x, null)).toEqual([
            { key: null, label: null, columns: test.questions },
        ]);
    });

    it('round-trips a filter through its select value, keys with separators included', () => {
        const filter = { kind: 'descriptor' as const, key: 'cefr::odd' };
        expect(decodeColumnFilter(encodeColumnFilter(filter))).toEqual(filter);
        expect(decodeColumnFilter('')).toBeNull();
        expect(decodeColumnFilter('bogus::x')).toBeNull();
    });
});
