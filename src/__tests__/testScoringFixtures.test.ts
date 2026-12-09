import { describe, expect, it } from 'vitest';
import {
    autoGradeVerdict,
    isSentenceCombining,
    keyWordLimit,
    keyWordPresent,
    autoScoreResponse,
    cbmScore,
    supportsConfidence,
    chunkWordings,
    compositePartCorrectness,
    stripTwoPartKey,
    stripVocabChecklistKey,
    vocabChecklistResult,
    readAloudMeasures,
    parseDictoglossResponse,
    dictoglossText,
    imageLabelChoices,
    imageLabelZoneCorrect,
    parseImageLabelResponse,
    stripImageLabelKey,
    readAloudPoints,
    readAloudWords,
    readingLevel,
    stripMatrixKey,
    matrixCellCorrectness,
    matrixRowCorrectness,
    isAutoScorable,
    markingPointMarks,
    markingPointSpans,
    markingPointsMarks,
    parseClozeGaps,
    answerSentenceCount,
    numberLineBands,
    rateSampleMarks,
    stripRateSampleKey,
    numberLineMarks,
    gapAnswerCounts,
    gapAnswerOverLimit,
    clozeGapsOverLimit,
    activeGapWordLimit,
    parseNumberLineResponse,
    stripNumberLineKey,
    type MarkingPoint,
    type ScorableQuestion,
} from '../../supabase/functions/_shared/testScoring.ts';

// Golden scores for every auto-scored question type. The same function scores the client view,
// submit-test's placement replay and next-placement-question's live run, so a change here changes
// all three at once — update a fixture only when the scoring rule itself is meant to change.

interface Fixture {
    name: string;
    question: ScorableQuestion;
    response: string;
    expected: number;
}

const mc: ScorableQuestion = {
    type: 'multiple-choice',
    points: 2,
    prompt: 'Capital of France?',
    options: [
        { id: 'a', isCorrect: true },
        { id: 'b', isCorrect: false },
    ],
};

const mr: ScorableQuestion = {
    type: 'multiple-response',
    points: 4,
    prompt: 'Pick the verbs',
    options: [
        { id: 'a', isCorrect: true },
        { id: 'b', isCorrect: true },
        { id: 'c', isCorrect: false },
        { id: 'd', isCorrect: false },
    ],
};

const cloze: ScorableQuestion = {
    type: 'cloze',
    points: 2,
    prompt: "She {{has|'s}} lived here {{since}} 2010.",
};

const clozeDropdown: ScorableQuestion = {
    type: 'cloze-dropdown',
    points: 2,
    prompt: 'I {{went|go|gone}} home and {{ate|eat}} dinner.',
};

// go | went | gone, be | was/were | been, with the infinitive given.
const paradigm: ScorableQuestion = {
    type: 'paradigm-table',
    points: 4,
    prompt: 'Irregular verbs',
    paradigmColumns: [{ id: 'inf' }, { id: 'past' }, { id: 'pp' }],
    paradigmRows: [
        { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] }, pp: { accept: ['gone'] } } },
        { id: 'be', cells: { inf: { given: 'be' }, past: { accept: ['was', 'were'] }, pp: { accept: ['been'] } } },
    ],
};

const bring: ScorableQuestion = {
    ...paradigm,
    paradigmColumns: [{ id: 'inf' }, { id: 'past' }],
    paradigmRows: [{ id: 'r', cells: { inf: { given: 'bring' }, past: { accept: ['brought'] } } }],
};

const matching: ScorableQuestion = {
    type: 'matching',
    points: 3,
    prompt: 'Match',
    matchingPairs: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }],
};

const ordering: ScorableQuestion = {
    type: 'ordering',
    points: 4,
    prompt: 'Order',
    orderItems: [{ id: 'i1' }, { id: 'i2' }, { id: 'i3' }, { id: 'i4' }],
};

const categorize: ScorableQuestion = {
    type: 'categorize',
    points: 2,
    prompt: 'Sort',
    categorizeItems: [
        { id: 'x', categoryId: 'noun' },
        { id: 'y', categoryId: 'verb' },
    ],
};

const hotText: ScorableQuestion = {
    type: 'hot-text',
    points: 4,
    prompt: 'Select the errors',
    hotTextPassage: 'He [[go]] to school [[every]] day and [[play]] [[football]].',
    hotTextCorrectIndices: [0, 2],
};

function tolerantFixtures(): Fixture[] {
    const sa = (answerTolerance: ScorableQuestion['answerTolerance'], ans = "I don't know"): ScorableQuestion => ({
        type: 'short-answer',
        points: 2,
        prompt: '',
        expectedAnswers: [ans],
        answerTolerance,
    });
    return [
        {
            name: 'punctuation: apostrophe inside a word is dropped',
            question: sa({ punctuation: true }),
            response: 'I dont know',
            expected: 2,
        },
        {
            name: 'punctuation: hyphen inside a word is dropped',
            question: sa({ punctuation: true }, 'co-operate'),
            response: 'cooperate',
            expected: 2,
        },
        {
            name: 'slips: the typed side may be under five letters',
            question: sa({ slips: true }, 'since'),
            response: 'sinc',
            expected: 2,
        },
        {
            name: 'tolerance off: curly quote misses',
            question: sa(undefined),
            response: 'I don\u2019t know',
            expected: 0,
        },
        {
            name: 'punctuation: curly quote, trailing dot, spaces',
            question: sa({ punctuation: true }),
            response: ' I  don\u2019t know. ',
            expected: 2,
        },
        {
            name: 'contractions: expanded form',
            question: sa({ contractions: true }),
            response: 'I do not know',
            expected: 2,
        },
        {
            name: 'contractions: only listed forms expand',
            question: sa({ contractions: true }, 'she is happy'),
            response: "she's happy",
            expected: 0,
        },
        {
            name: 'contractions: cannot',
            question: sa({ contractions: true }, "can't"),
            response: 'cannot',
            expected: 2,
        },
        {
            name: 'spelling: British vs American',
            question: sa({ spelling: true }, 'favourite colour'),
            response: 'favorite color',
            expected: 2,
        },
        {
            name: 'spelling off: no equivalence',
            question: sa({ punctuation: true }, 'colour'),
            response: 'color',
            expected: 0,
        },
        {
            name: 'slips: one typo in a 5+ letter word',
            question: sa({ slips: true }, 'because'),
            response: 'becuse',
            expected: 2,
        },
        {
            name: 'slips: transposition is two edits',
            question: sa({ slips: true }, 'because'),
            response: 'becuase',
            expected: 0,
        },
        { name: 'slips: short words stay exact', question: sa({ slips: true }, 'went'), response: 'want', expected: 0 },
        {
            name: 'slips: word count must match',
            question: sa({ slips: true }, 'a lot of people'),
            response: 'a lot people',
            expected: 0,
        },
        {
            name: 'cloze open gap honours tolerance',
            question: { ...cloze, answerTolerance: { slips: true } },
            response: '{"0":"has","1":"sinse"}',
            expected: 2,
        },
        {
            name: 'cloze-dropdown ignores tolerance',
            question: { ...clozeDropdown, answerTolerance: { slips: true } },
            response: '{"0":"wnet","1":"ate"}',
            expected: 1,
        },
    ];
}

const matrix: ScorableQuestion = {
    type: 'matrix',
    points: 3,
    prompt: 'True, false or not given?',
    matrixRows: [
        { id: 'r1', correctColumnId: 'true' },
        { id: 'r2', correctColumnId: 'false' },
        { id: 'r3', correctColumnId: 'ng' },
    ],
};

// make/do/take × collocates; "a sneeze" takes none of them.
const collocationGrid: ScorableQuestion = {
    type: 'matrix',
    points: 4,
    prompt: 'Tick every verb that goes with the noun.',
    matrixMultiSelect: true,
    matrixColumns: [{ id: 'make' }, { id: 'do' }, { id: 'take' }],
    matrixRows: [
        { id: 'd', correctColumnId: 'make', correctColumnIds: ['make', 'take'] },
        { id: 'h', correctColumnId: 'do', correctColumnIds: ['do'] },
        { id: 'p', correctColumnId: 'take', correctColumnIds: ['take'] },
        { id: 'n', correctColumnId: 'make', correctColumnIds: [] },
    ],
};

const clozeBank: ScorableQuestion = {
    type: 'cloze-bank',
    points: 2,
    prompt: 'The {{cat}} sat on the {{mat|rug}}.',
};

const dictation: ScorableQuestion = {
    type: 'dictation',
    points: 4,
    prompt: '',
    dictationText: "She doesn't like coffee.",
};

const kwt: ScorableQuestion = {
    type: 'key-word-transformation',
    points: 2,
    prompt: '',
    expectedAnswers: ['have worked // for ten years', 'have been working // for years'],
};

const combine: ScorableQuestion = {
    type: 'key-word-transformation',
    points: 2,
    prompt: '',
    combineSources: ['The hotel was expensive.', 'We stayed there for a week.'],
    keyWord: 'although',
    expectedAnswers: [
        'although the hotel was expensive // we stayed there for a week',
        'we stayed there for a week // although the hotel was expensive',
    ],
};

const combineWhich: ScorableQuestion = {
    type: 'key-word-transformation',
    points: 2,
    prompt: '',
    combineSources: ['I lost my phone.', 'It was new.'],
    keyWord: 'which',
    expectedAnswers: ['I lost my phone // which was new'],
};

const translation: ScorableQuestion = {
    type: 'translation',
    points: 3,
    prompt: '',
    expectedAnswers: ['I // [[read|finished]] the book // yesterday', 'Yesterday // I [[read|finished]] the book'],
};

const photosynthesis: ScorableQuestion = {
    type: 'marking-points',
    points: 2,
    prompt: 'Name two things a plant needs for photosynthesis.',
    contentLanguage: 'en',
    markingMax: 2,
    markingPoints: [
        { id: 'light', accept: ['sunlight', 'light'] },
        { id: 'water', accept: ['water'] },
        { id: 'co2', accept: ['carbon dioxide', 'CO2'] },
    ],
};

const errors: ScorableQuestion = {
    type: 'error-correction',
    points: 4,
    prompt: '',
    errorPassage: 'He [[go|goes]] to school [[every]] day and [[play|plays|is playing]] [[football]].',
};

const proof: ScorableQuestion = {
    type: 'proofread',
    points: 4,
    prompt: '',
    proofPassage: 'I saw [[their|there]]{sp} cat. It was [[the the|the]]{del} biggest cat.',
};

const proofHalf: ScorableQuestion = {
    type: 'proofread',
    points: 2,
    prompt: '',
    proofPassage: 'x [[abcd|ab]]{del} y',
};

const proofEither: ScorableQuestion = {
    type: 'proofread',
    points: 2,
    prompt: '',
    proofPassage: 'Add [[comma|comma,]]{comma,ins} here',
};

const builder: ScorableQuestion = {
    type: 'sentence-builder',
    points: 4,
    prompt: '',
    sentenceTargets: ['Yesterday I went to school.', 'I went to school yesterday.'],
};

const letters: ScorableQuestion = {
    type: 'sentence-builder',
    points: 4,
    prompt: '',
    builderUnit: 'letter',
    sentenceTargets: ['letter'],
};

const syllables: ScorableQuestion = {
    type: 'sentence-builder',
    points: 4,
    prompt: '',
    builderUnit: 'syllable',
    sentenceTargets: ['pho-to-graph'],
};

const twoPartReason = (scoring?: 'dependent' | 'independent' | 'all-or-nothing'): ScorableQuestion => ({
    type: 'two-part',
    points: 4,
    prompt: '',
    twoPart: {
        a: {
            prompt: 'Which falls faster in a vacuum?',
            options: [
                { id: 'same', isCorrect: true },
                { id: 'heavy', isCorrect: false },
            ],
        },
        b: {
            prompt: 'Why?',
            mode: 'reason',
            options: [
                { id: 'gravity', isCorrect: true },
                { id: 'mass', isCorrect: false },
            ],
        },
        ...(scoring ? { scoring } : {}),
    },
});

const twoPartEvidence = (scoring?: 'dependent' | 'independent' | 'all-or-nothing'): ScorableQuestion => ({
    type: 'two-part',
    points: 2,
    prompt: '',
    twoPart: {
        a: {
            prompt: 'How does Tom feel?',
            options: [
                { id: 'sad', isCorrect: true },
                { id: 'glad', isCorrect: false },
            ],
        },
        b: {
            prompt: 'Which sentences show it?',
            mode: 'evidence',
            hotTextPassage: '[[Tom sat alone.]] [[He smiled at the dog.]] [[Tears ran down his face.]]',
            hotTextCorrectIndices: [0, 2],
        },
        partAWeight: 0.25,
        ...(scoring ? { scoring } : {}),
    },
});

const fixtures: Fixture[] = [
    { name: 'multiple-choice correct', question: mc, response: 'a', expected: 2 },
    { name: 'multiple-choice wrong', question: mc, response: 'b', expected: 0 },
    { name: 'multiple-choice blank', question: mc, response: '', expected: 0 },

    { name: 'multiple-response exact', question: mr, response: '["a","b"]', expected: 4 },
    { name: 'multiple-response partial', question: mr, response: '["a","c"]', expected: 2 },
    { name: 'multiple-response malformed JSON scores nothing', question: mr, response: '{nope', expected: 0 },
    {
        name: 'multiple-response partial, all-or-nothing',
        question: { ...mr, partialCredit: false },
        response: '["a"]',
        expected: 0,
    },

    {
        name: 'true-false correct',
        question: { type: 'true-false', points: 1, prompt: '', correctBoolean: false },
        response: 'false',
        expected: 1,
    },
    {
        name: 'true-false defaults to true',
        question: { type: 'true-false', points: 1, prompt: '' },
        response: 'true',
        expected: 1,
    },

    {
        name: 'rate-sample: exact match on both criteria',
        question: {
            type: 'rate-sample',
            points: 4,
            prompt: '',
            rateSample: {
                criteria: [
                    {
                        id: 'g',
                        title: 'Grammar',
                        levels: [
                            { id: 'g1', label: '1' },
                            { id: 'g2', label: '2' },
                            { id: 'g3', label: '3' },
                            { id: 'g4', label: '4' },
                        ],
                    },
                    {
                        id: 'r',
                        title: 'Range',
                        levels: [
                            { id: 'r1', label: 'Low' },
                            { id: 'r2', label: 'High' },
                        ],
                    },
                ],
                reference: [
                    { criterionId: 'g', levelId: 'g3' },
                    { criterionId: 'r', levelId: 'r2' },
                ],
            },
        },
        response: '{"ratings":{"g":"g3","r":"r2"}}',
        expected: 4,
    },
    {
        name: 'rate-sample: tolerance 0, one off earns half',
        question: {
            type: 'rate-sample',
            points: 4,
            prompt: '',
            rateSample: {
                criteria: [
                    {
                        id: 'g',
                        title: 'Grammar',
                        levels: [
                            { id: 'g1', label: '1' },
                            { id: 'g2', label: '2' },
                            { id: 'g3', label: '3' },
                            { id: 'g4', label: '4' },
                        ],
                    },
                    {
                        id: 'r',
                        title: 'Range',
                        levels: [
                            { id: 'r1', label: 'Low' },
                            { id: 'r2', label: 'High' },
                        ],
                    },
                ],
                reference: [
                    { criterionId: 'g', levelId: 'g3' },
                    { criterionId: 'r', levelId: 'r2' },
                ],
            },
        },
        response: '{"ratings":{"g":"g4","r":"r2"}}',
        expected: 3,
    },
    {
        name: 'rate-sample: tolerance 0, two off earns nothing',
        question: {
            type: 'rate-sample',
            points: 4,
            prompt: '',
            rateSample: {
                criteria: [
                    {
                        id: 'g',
                        title: 'Grammar',
                        levels: [
                            { id: 'g1', label: '1' },
                            { id: 'g2', label: '2' },
                            { id: 'g3', label: '3' },
                            { id: 'g4', label: '4' },
                        ],
                    },
                    {
                        id: 'r',
                        title: 'Range',
                        levels: [
                            { id: 'r1', label: 'Low' },
                            { id: 'r2', label: 'High' },
                        ],
                    },
                ],
                reference: [
                    { criterionId: 'g', levelId: 'g3' },
                    { criterionId: 'r', levelId: 'r2' },
                ],
            },
        },
        response: '{"ratings":{"g":"g1","r":"r2"}}',
        expected: 2,
    },
    {
        name: 'rate-sample: tolerance 1, adjacent earns full credit',
        question: {
            type: 'rate-sample',
            points: 4,
            prompt: '',
            rateSample: {
                criteria: [
                    {
                        id: 'g',
                        title: 'Grammar',
                        levels: [
                            { id: 'g1', label: '1' },
                            { id: 'g2', label: '2' },
                            { id: 'g3', label: '3' },
                            { id: 'g4', label: '4' },
                        ],
                    },
                    {
                        id: 'r',
                        title: 'Range',
                        levels: [
                            { id: 'r1', label: 'Low' },
                            { id: 'r2', label: 'High' },
                        ],
                    },
                ],
                reference: [
                    { criterionId: 'g', levelId: 'g3' },
                    { criterionId: 'r', levelId: 'r2' },
                ],
                tolerance: 1,
            },
        },
        response: '{"ratings":{"g":"g4","r":"r1"}}',
        expected: 4,
    },
    {
        name: 'rate-sample: tolerance 1, two off earns half',
        question: {
            type: 'rate-sample',
            points: 4,
            prompt: '',
            rateSample: {
                criteria: [
                    {
                        id: 'g',
                        title: 'Grammar',
                        levels: [
                            { id: 'g1', label: '1' },
                            { id: 'g2', label: '2' },
                            { id: 'g3', label: '3' },
                            { id: 'g4', label: '4' },
                        ],
                    },
                    {
                        id: 'r',
                        title: 'Range',
                        levels: [
                            { id: 'r1', label: 'Low' },
                            { id: 'r2', label: 'High' },
                        ],
                    },
                ],
                reference: [
                    { criterionId: 'g', levelId: 'g3' },
                    { criterionId: 'r', levelId: 'r2' },
                ],
                tolerance: 1,
            },
        },
        response: '{"ratings":{"g":"g1","r":"r2"}}',
        expected: 3,
    },
    {
        name: 'rate-sample: an unrated criterion earns nothing',
        question: {
            type: 'rate-sample',
            points: 4,
            prompt: '',
            rateSample: {
                criteria: [
                    {
                        id: 'g',
                        title: 'Grammar',
                        levels: [
                            { id: 'g1', label: '1' },
                            { id: 'g2', label: '2' },
                            { id: 'g3', label: '3' },
                            { id: 'g4', label: '4' },
                        ],
                    },
                    {
                        id: 'r',
                        title: 'Range',
                        levels: [
                            { id: 'r1', label: 'Low' },
                            { id: 'r2', label: 'High' },
                        ],
                    },
                ],
                reference: [
                    { criterionId: 'g', levelId: 'g3' },
                    { criterionId: 'r', levelId: 'r2' },
                ],
            },
        },
        response: '{"ratings":{"g":"g3"}}',
        expected: 2,
    },
    {
        name: 'rate-sample: all-or-nothing needs every criterion in tolerance',
        question: {
            type: 'rate-sample',
            points: 4,
            prompt: '',
            partialCredit: false,
            rateSample: {
                criteria: [
                    {
                        id: 'g',
                        title: 'Grammar',
                        levels: [
                            { id: 'g1', label: '1' },
                            { id: 'g2', label: '2' },
                            { id: 'g3', label: '3' },
                            { id: 'g4', label: '4' },
                        ],
                    },
                    {
                        id: 'r',
                        title: 'Range',
                        levels: [
                            { id: 'r1', label: 'Low' },
                            { id: 'r2', label: 'High' },
                        ],
                    },
                ],
                reference: [
                    { criterionId: 'g', levelId: 'g3' },
                    { criterionId: 'r', levelId: 'r2' },
                ],
            },
        },
        response: '{"ratings":{"g":"g4","r":"r2"}}',
        expected: 0,
    },
    {
        name: 'short-answer case/whitespace-insensitive alternative',
        question: { type: 'short-answer', points: 3, prompt: '', expectedAnswers: ['colour', 'color'] },
        response: '  Color ',
        expected: 3,
    },
    {
        name: 'grammaticality-judgement: both judged right',
        question: {
            type: 'grammaticality-judgement',
            points: 4,
            prompt: '',
            gjtItems: [
                { id: 'a', sentence: 'She runs.', grammatical: true },
                { id: 'b', sentence: 'She run.', grammatical: false, corrections: ['She runs.'] },
            ],
        },
        response: '{"judgements":{"a":true,"b":false}}',
        expected: 4,
    },
    {
        name: 'grammaticality-judgement: a timeout is wrong',
        question: {
            type: 'grammaticality-judgement',
            points: 4,
            prompt: '',
            gjtItems: [
                { id: 'a', sentence: 'She runs.', grammatical: true },
                { id: 'b', sentence: 'She run.', grammatical: false, corrections: ['She runs.'] },
            ],
        },
        response: '{"judgements":{"a":true,"b":null}}',
        expected: 2,
    },
    {
        name: 'grammaticality-judgement: right rewrite earns its share',
        question: {
            type: 'grammaticality-judgement',
            points: 3,
            prompt: '',
            gjtCorrect: true,
            gjtItems: [
                { id: 'a', sentence: 'She runs.', grammatical: true },
                { id: 'b', sentence: 'She run.', grammatical: false, corrections: ['She runs.'] },
            ],
        },
        response: '{"judgements":{"a":true,"b":false},"corrections":{"b":"She runs."}}',
        expected: 3,
    },
    {
        name: 'grammaticality-judgement: rewrite of a sentence judged correct earns nothing',
        question: {
            type: 'grammaticality-judgement',
            points: 3,
            prompt: '',
            gjtCorrect: true,
            gjtItems: [
                { id: 'a', sentence: 'She runs.', grammatical: true },
                { id: 'b', sentence: 'She run.', grammatical: false, corrections: ['She runs.'] },
            ],
        },
        response: '{"judgements":{"a":true,"b":true},"corrections":{"b":"She runs."}}',
        expected: 1,
    },
    {
        name: 'ipa: a combining tilde matches the precomposed letter',
        question: { type: 'short-answer', points: 1, prompt: '', ipaInput: true, expectedAnswers: ['sã'] },
        response: 'sa\u0303',
        expected: 1,
    },
    {
        name: 'ipa: an ASCII apostrophe matches the stress mark',
        question: { type: 'short-answer', points: 1, prompt: '', ipaInput: true, expectedAnswers: ['ˈkæt'] },
        response: "'kæt",
        expected: 1,
    },
    {
        name: 'ipa: prose punctuation tolerance does not drop a nasalization mark',
        question: {
            type: 'short-answer',
            points: 1,
            prompt: '',
            ipaInput: true,
            answerTolerance: { punctuation: true },
            expectedAnswers: ['bɔ̃n'],
        },
        response: 'bɔn',
        expected: 0,
    },
    {
        name: 'ipa: slashes around the answer are ignored',
        question: { type: 'short-answer', points: 1, prompt: '', ipaInput: true, expectedAnswers: ['/əˈbʌndən/'] },
        response: 'əˈbʌndən',
        expected: 1,
    },
    {
        name: 'ipa: brackets in the key and ASCII g match ɡ',
        question: { type: 'short-answer', points: 1, prompt: '', ipaInput: true, expectedAnswers: ['[ɡʊd]'] },
        response: '/gʊd/',
        expected: 1,
    },
    {
        name: 'ipa: stress counts unless ignored',
        question: { type: 'short-answer', points: 1, prompt: '', ipaInput: true, expectedAnswers: ['ˈtiːtʃə'] },
        response: 'tiːtʃə',
        expected: 0,
    },
    {
        name: 'ipa: ignoreStress',
        question: {
            type: 'short-answer',
            points: 1,
            prompt: '',
            ipaInput: true,
            ipaTolerance: { ignoreStress: true },
            expectedAnswers: ['ˈtiːtʃə'],
        },
        response: 'tiːtʃə',
        expected: 1,
    },
    {
        name: 'ipa: length counts unless ignored',
        question: { type: 'short-answer', points: 1, prompt: '', ipaInput: true, expectedAnswers: ['biːt'] },
        response: 'bit',
        expected: 0,
    },
    {
        name: 'ipa: ignoreLength',
        question: {
            type: 'short-answer',
            points: 1,
            prompt: '',
            ipaInput: true,
            ipaTolerance: { ignoreLength: true },
            expectedAnswers: ['biːt'],
        },
        response: 'bit',
        expected: 1,
    },
    {
        name: 'ipa: ɹ differs from r unless rhoticEquivalent',
        question: { type: 'short-answer', points: 1, prompt: '', ipaInput: true, expectedAnswers: ['ɹed'] },
        response: 'red',
        expected: 0,
    },
    {
        name: 'ipa: rhoticEquivalent',
        question: {
            type: 'short-answer',
            points: 1,
            prompt: '',
            ipaInput: true,
            ipaTolerance: { rhoticEquivalent: true },
            expectedAnswers: ['ɹed'],
        },
        response: 'red',
        expected: 1,
    },
    {
        name: 'ipa off: slashes are not stripped',
        question: { type: 'short-answer', points: 1, prompt: '', expectedAnswers: ['gʊd'] },
        response: '/gʊd/',
        expected: 0,
    },
    {
        name: 'short-answer legacy expectedAnswer',
        question: { type: 'short-answer', points: 1, prompt: '', expectedAnswer: 'went' },
        response: 'goed',
        expected: 0,
    },
    {
        name: 'short-answer with no key',
        question: { type: 'short-answer', points: 1, prompt: '' },
        response: 'anything',
        expected: 0,
    },

    {
        name: 'numeric within tolerance',
        question: { type: 'numeric', points: 2, prompt: '', expectedNumericValue: 3.14, numericTolerance: 0.01 },
        response: '3.13',
        expected: 2,
    },
    {
        name: 'numeric blank never matches 0',
        question: { type: 'numeric', points: 2, prompt: '', expectedNumericValue: 0 },
        response: ' ',
        expected: 0,
    },

    { name: 'cloze all gaps, alternative accepted', question: cloze, response: '{"0":"\'S","1":"since"}', expected: 2 },
    { name: 'cloze one gap', question: cloze, response: '{"0":"has","1":"for"}', expected: 1 },
    {
        name: 'cloze one gap, all-or-nothing',
        question: { ...cloze, partialCredit: false },
        response: '{"0":"has"}',
        expected: 0,
    },
    {
        name: 'cloze-dropdown requires first option',
        question: clozeDropdown,
        response: '{"0":"went","1":"eat"}',
        expected: 1,
    },
    {
        name: 'cloze with no gaps',
        question: { type: 'cloze', points: 1, prompt: 'No gaps here' },
        response: '{}',
        expected: 0,
    },

    { name: 'matching two of three', question: matching, response: '{"p1":"p1","p2":"p3","p3":"p3"}', expected: 2 },
    { name: 'ordering half right', question: ordering, response: '["i1","i2","i4","i3"]', expected: 2 },
    { name: 'categorize one of two', question: categorize, response: '{"x":"noun","y":"noun"}', expected: 1 },

    { name: 'hot-text exact selection', question: hotText, response: '[0,2]', expected: 4 },
    { name: 'hot-text one wrong selection', question: hotText, response: '[0,2,3]', expected: 3 },
    {
        name: 'hot-text wrong selection, all-or-nothing',
        question: { ...hotText, partialCredit: false },
        response: '[0]',
        expected: 0,
    },

    // Tolerant matching (A5) — opt-in per question
    ...tolerantFixtures(),

    { name: 'matrix all rows', question: matrix, response: '{"r1":"true","r2":"false","r3":"ng"}', expected: 3 },
    { name: 'matrix partial credit', question: matrix, response: '{"r1":"true","r2":"true"}', expected: 1 },
    {
        name: 'matrix all-or-nothing',
        question: { ...matrix, partialCredit: false },
        response: '{"r1":"true","r2":"false"}',
        expected: 0,
    },
    { name: 'matrix wrong-shape JSON', question: matrix, response: '["true"]', expected: 0 },
    { name: 'matrix with no rows', question: { type: 'matrix', points: 1, prompt: '' }, response: '{}', expected: 0 },
    {
        name: 'multi-select matrix, every row exact (an empty row is right)',
        question: collocationGrid,
        response: '{"d":["make","take"],"h":["do"],"p":["take"]}',
        expected: 4,
    },
    {
        name: 'multi-select matrix per cell: a missed and an extra tick cost one cell each',
        question: collocationGrid,
        response: '{"d":["make"],"h":["do","make"],"p":["take"]}',
        expected: (4 * 10) / 12,
    },
    {
        name: 'multi-select matrix per row: only exactly right rows count',
        question: { ...collocationGrid, matrixScoring: 'per-row' },
        response: '{"d":["make"],"h":["do","make"],"p":["take"]}',
        expected: 2,
    },
    {
        name: 'multi-select matrix all-or-nothing',
        question: { ...collocationGrid, partialCredit: false },
        response: '{"d":["make"],"h":["do"],"p":["take"]}',
        expected: 0,
    },
    {
        name: 'multi-select matrix with no tick at all earns nothing, the empty row included',
        question: collocationGrid,
        response: '{"d":[],"h":[]}',
        expected: 0,
    },
    {
        name: 'multi-select matrix reads a single-select answer as one tick',
        question: collocationGrid,
        response: '{"h":"do"}',
        expected: (4 * 9) / 12,
    },
    {
        name: 'multi-select matrix falls back to correctColumnId when a row has no list',
        question: {
            ...collocationGrid,
            matrixRows: [
                { id: 'h', correctColumnId: 'do' },
                { id: 'p', correctColumnId: 'take', correctColumnIds: ['take'] },
            ],
        },
        response: '{"h":["do"],"p":["take"]}',
        expected: 4,
    },
    {
        name: 'cloze-bank all gaps, alternative accepted',
        question: clozeBank,
        response: '{"0":"cat","1":"rug"}',
        expected: 2,
    },
    { name: 'cloze-bank one gap wrong tile', question: clozeBank, response: '{"0":"dog","1":"mat"}', expected: 1 },
    { name: 'cloze-bank blank', question: clozeBank, response: '{}', expected: 0 },

    {
        name: 'dictation exact, case and punctuation ignored',
        question: dictation,
        response: "she doesn't like coffee",
        expected: 4,
    },
    { name: 'dictation one wrong word', question: dictation, response: "She doesn't like tea.", expected: 3 },
    { name: 'dictation one missing word', question: dictation, response: 'She like coffee', expected: 3 },
    {
        name: 'dictation extra word costs a word',
        question: dictation,
        response: "She really doesn't like coffee",
        expected: 3,
    },
    { name: 'dictation blank', question: dictation, response: '', expected: 0 },
    { name: 'dictation floors at zero', question: dictation, response: 'a b c d e f g h', expected: 0 },
    {
        name: 'dictation all-or-nothing',
        question: { ...dictation, partialCredit: false },
        response: "She doesn't like tea",
        expected: 0,
    },
    {
        name: 'dictation contractions only when opted in',
        question: dictation,
        response: 'She does not like coffee',
        expected: 2,
    },
    {
        name: 'dictation contractions opted in',
        question: { ...dictation, answerTolerance: { contractions: true } },
        response: 'She does not like coffee',
        expected: 4,
    },
    {
        name: 'dictation minor slip opted in',
        question: { ...dictation, answerTolerance: { slips: true } },
        response: "She doesn't like cofee",
        expected: 4,
    },
    {
        name: 'dictation with no target',
        question: { type: 'dictation', points: 2, prompt: '' },
        response: 'x',
        expected: 0,
    },

    { name: 'kwt both chunks', question: kwt, response: 'have worked for ten years', expected: 2 },
    {
        name: 'kwt punctuation and case ignored',
        question: kwt,
        response: 'Have worked for ten years.',
        expected: 2,
    },
    { name: 'kwt second accepted answer', question: kwt, response: 'have been working for years', expected: 2 },
    { name: 'kwt one chunk', question: kwt, response: 'have worked since 2015', expected: 1 },
    { name: 'kwt chunks must be in order', question: kwt, response: 'for ten years have worked', expected: 1 },
    {
        name: 'kwt over the word limit scores zero',
        question: kwt,
        response: 'they have worked for ten long years',
        expected: 0,
    },
    { name: 'kwt under the word limit scores zero', question: kwt, response: 'worked', expected: 0 },
    {
        name: 'kwt custom word limit',
        question: { ...kwt, answerWordLimit: { min: 2, max: 7 } },
        response: 'they have worked for ten years',
        expected: 2,
    },
    {
        name: 'kwt all-or-nothing',
        question: { ...kwt, partialCredit: false },
        response: 'have worked since 2015',
        expected: 0,
    },
    {
        name: 'kwt single-chunk answer',
        question: { ...kwt, expectedAnswers: ['in spite of'] },
        response: 'in spite of',
        expected: 2,
    },
    {
        name: 'kwt slips opt-in',
        question: { ...kwt, answerTolerance: { slips: true } },
        response: 'have wurked for ten years',
        expected: 2,
    },
    { name: 'kwt blank', question: kwt, response: '', expected: 0 },
    {
        name: 'kwt requires the key word when one is set',
        question: { ...kwt, keyWord: 'since' },
        response: 'have worked for ten years',
        expected: 0,
    },
    {
        name: 'kwt key word present',
        question: { ...kwt, keyWord: 'for' },
        response: 'have worked for ten years',
        expected: 2,
    },
    {
        name: 'kwt stray punctuation does not count as a word',
        question: kwt,
        response: 'have worked - for ten years .',
        expected: 2,
    },
    {
        name: 'combining: linker first, capitalised, with a comma and no word limit',
        question: combine,
        response: 'Although the hotel was expensive, we stayed there for a week.',
        expected: 2,
    },
    {
        name: 'combining: linker in the middle matches the second accepted order',
        question: combine,
        response: 'We stayed there for a week although the hotel was expensive.',
        expected: 2,
    },
    {
        name: 'combining: chunks must come in the order of one accepted answer',
        question: { ...combine, expectedAnswers: [combine.expectedAnswers![0]] },
        response: 'We stayed there for a week although the hotel was expensive.',
        expected: 1,
    },
    {
        name: 'combining: a sentence without the linker scores zero',
        question: combine,
        response: 'The hotel was expensive but we stayed there for a week.',
        expected: 0,
    },
    {
        name: 'combining: a word limit applies only when the teacher sets one',
        question: { ...combine, answerWordLimit: { min: 5, max: 8 } },
        response: 'Although the hotel was expensive, we stayed there for a week.',
        expected: 0,
    },
    {
        name: 'combining: a comma before which is optional',
        question: combineWhich,
        response: 'I lost my phone, which was new.',
        expected: 2,
    },
    {
        name: 'combining: which without the comma',
        question: combineWhich,
        response: 'I lost my phone which was new',
        expected: 2,
    },
    {
        name: 'kwt with no key',
        question: { type: 'key-word-transformation', points: 2, prompt: '' },
        response: 'a b',
        expected: 0,
    },

    { name: 'translation all chunks', question: translation, response: 'I read the book yesterday.', expected: 3 },
    {
        name: 'translation chunk alternative',
        question: translation,
        response: 'I finished the book yesterday',
        expected: 3,
    },
    {
        name: 'translation second accepted answer',
        question: translation,
        response: 'Yesterday I read the book.',
        expected: 3,
    },
    { name: 'translation one chunk missing', question: translation, response: 'I read a book yesterday', expected: 2 },
    {
        name: 'translation chunks out of order',
        question: translation,
        response: 'Yesterday the book I read',
        expected: 1.5,
    },
    {
        name: 'translation unordered chunks',
        question: { ...translation, chunksOrdered: false, expectedAnswers: ['I // read the book // yesterday'] },
        response: 'yesterday I read the book',
        expected: 3,
    },
    {
        name: 'translation slip only with tolerance',
        question: { ...translation, expectedAnswers: ['I // understood the question'] },
        response: 'I understod the question',
        expected: 1.5,
    },
    {
        name: 'translation slip accepted with tolerance',
        question: {
            ...translation,
            expectedAnswers: ['I // understood the question'],
            answerTolerance: { slips: true },
        },
        response: 'I understod the question',
        expected: 3,
    },
    {
        name: 'translation all-or-nothing',
        question: { ...translation, partialCredit: false },
        response: 'I read a book yesterday',
        expected: 0,
    },
    {
        name: 'translation with no key',
        question: { type: 'translation', points: 2, prompt: '' },
        response: 'anything',
        expected: 0,
    },
    {
        name: 'two-part reason, dependent: both right',
        question: twoPartReason(),
        response: '{"a":"same","b":"gravity"}',
        expected: 4,
    },
    {
        name: 'two-part reason, dependent: A right, B wrong',
        question: twoPartReason(),
        response: '{"a":"same","b":"mass"}',
        expected: 2,
    },
    {
        name: 'two-part reason, dependent: A wrong, B right earns nothing',
        question: twoPartReason(),
        response: '{"a":"heavy","b":"gravity"}',
        expected: 0,
    },
    {
        name: 'two-part reason, independent: A wrong, B right',
        question: twoPartReason('independent'),
        response: '{"a":"heavy","b":"gravity"}',
        expected: 2,
    },
    {
        name: 'two-part reason, all-or-nothing: A right, B wrong',
        question: twoPartReason('all-or-nothing'),
        response: '{"a":"same","b":"mass"}',
        expected: 0,
    },
    {
        name: 'two-part reason, all-or-nothing: both right',
        question: twoPartReason('all-or-nothing'),
        response: '{"a":["same"],"b":["gravity"]}',
        expected: 4,
    },
    { name: 'two-part reason, B missing', question: twoPartReason(), response: '{"a":"same"}', expected: 2 },
    { name: 'two-part reason, bad JSON', question: twoPartReason(), response: '{"a":', expected: 0 },
    {
        name: 'two-part evidence, dependent with A weighted 1/4: both right',
        question: twoPartEvidence(),
        response: '{"a":"sad","b":[2,0]}',
        expected: 2,
    },
    {
        name: 'two-part evidence, dependent: only one of two sentences',
        question: twoPartEvidence(),
        response: '{"a":"sad","b":[0]}',
        expected: 0.5,
    },
    {
        name: 'two-part evidence, dependent: an extra sentence is wrong',
        question: twoPartEvidence(),
        response: '{"a":"sad","b":[0,1,2]}',
        expected: 0.5,
    },
    {
        name: 'two-part evidence, independent: A wrong, evidence right',
        question: twoPartEvidence('independent'),
        response: '{"a":"glad","b":[0,2]}',
        expected: 1.5,
    },
    {
        name: 'two-part evidence, all-or-nothing: A wrong',
        question: twoPartEvidence('all-or-nothing'),
        response: '{"a":"glad","b":[0,2]}',
        expected: 0,
    },
    {
        name: 'two-part evidence, indices given as strings do not count',
        question: twoPartEvidence(),
        response: '{"a":"sad","b":["0","2"]}',
        expected: 0.5,
    },
    {
        name: 'can-do-rating is never scored',
        question: { type: 'can-do-rating', points: 3, prompt: '' },
        response: '{"d1":4}',
        expected: 0,
    },
    {
        name: 'marking-points any two of three',
        question: photosynthesis,
        response: 'It needs water. It also needs carbon dioxide.',
        expected: 2,
    },
    {
        name: 'marking-points capped at the max',
        question: photosynthesis,
        response: 'Sunlight. Water. Carbon dioxide.',
        expected: 2,
    },
    { name: 'marking-points one found', question: photosynthesis, response: 'Plants need light.', expected: 1 },
    { name: 'marking-points blank', question: photosynthesis, response: '  ', expected: 0 },
    {
        name: 'marking-points all-or-nothing',
        question: { ...photosynthesis, partialCredit: false },
        response: 'Plants need light.',
        expected: 0,
    },
    {
        name: 'marking-points max defaults to every point',
        question: { ...photosynthesis, points: 3, markingMax: undefined },
        response: 'Light, then water; and CO2 too.',
        expected: 3,
    },
    {
        name: 'marking-points a word counts once',
        question: {
            ...photosynthesis,
            markingPoints: [
                { id: 'a', accept: ['light'] },
                { id: 'b', accept: ['sunlight', 'light'] },
            ],
        },
        response: 'Light.',
        expected: 1,
    },
    {
        name: 'marking-points recorded answer',
        question: { ...photosynthesis, partialAnswers: [{ answer: 'chlorophyll', points: 1 }] },
        response: 'chlorophyll',
        expected: 1,
    },
    {
        name: 'marking-points with no usable point',
        question: { ...photosynthesis, markingPoints: [{ id: 'x', accept: [' '] }] },
        response: 'water',
        expected: 0,
    },

    {
        name: 'proofread every error found with its symbol and correction',
        question: proof,
        response: '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"there"},{"from":24,"to":31,"symbolId":"del"}]}',
        expected: 4,
    },
    {
        name: 'proofread correction ignores case and a closing full stop',
        question: proof,
        response: '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"There."},{"from":24,"to":31,"symbolId":"del"}]}',
        expected: 4,
    },
    {
        name: 'proofread right place, wrong symbol keeps the place credit',
        question: proof,
        response: '{"marks":[{"from":6,"to":11,"symbolId":"caps"},{"from":24,"to":31,"symbolId":"del"}]}',
        expected: 3,
    },
    {
        name: 'proofread a replace symbol without its correction is only located',
        question: proof,
        response: '{"marks":[{"from":6,"to":11,"symbolId":"sp"},{"from":24,"to":31,"symbolId":"del"}]}',
        expected: 3,
    },
    {
        name: 'proofread a wrong correction is only located',
        question: proof,
        response: '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"thair"},{"from":24,"to":31,"symbolId":"del"}]}',
        expected: 3,
    },
    { name: 'proofread nothing marked', question: proof, response: '', expected: 0 },
    { name: 'proofread garbage response', question: proof, response: '{"marks":"no"}', expected: 0 },
    {
        name: 'proofread a mark over half the error counts',
        question: proofHalf,
        response: '{"marks":[{"from":2,"to":4,"symbolId":"del"}]}',
        expected: 2,
    },
    {
        name: 'proofread a mark over less than half the error does not',
        question: proofHalf,
        response: '{"marks":[{"from":2,"to":3,"symbolId":"del"}]}',
        expected: 0,
    },
    {
        name: 'proofread a wider mark still finds the error',
        question: proofHalf,
        response: '{"marks":[{"from":0,"to":8,"symbolId":"del"}]}',
        expected: 2,
    },
    {
        name: 'proofread either listed symbol is accepted',
        question: proofEither,
        response: '{"marks":[{"from":4,"to":9,"symbolId":"ins","text":"comma,"}]}',
        expected: 2,
    },
    {
        name: 'proofread the first listed symbol is accepted without a correction',
        question: proofEither,
        response: '{"marks":[{"from":4,"to":9,"symbolId":"comma"}]}',
        expected: 2,
    },
    {
        name: 'proofread a symbol that is not listed keeps only the place credit',
        question: proofEither,
        response: '{"marks":[{"from":4,"to":9,"symbolId":"del"}]}',
        expected: 1,
    },
    {
        name: 'proofread marks on correct text are free by default',
        question: proof,
        response:
            '{"marks":[{"from":0,"to":1,"symbolId":"del"},{"from":6,"to":11,"symbolId":"sp","text":"there"},{"from":24,"to":31,"symbolId":"del"}]}',
        expected: 4,
    },
    {
        name: 'proofread each mark on correct text costs a point when penalised',
        question: { ...proof, penaliseFalsePicks: true },
        response:
            '{"marks":[{"from":0,"to":1,"symbolId":"del"},{"from":6,"to":11,"symbolId":"sp","text":"there"},{"from":24,"to":31,"symbolId":"del"}]}',
        expected: 3,
    },
    {
        name: 'error-correction all found and fixed',
        question: errors,
        response: '{"0":"goes","2":"plays"}',
        expected: 4,
    },
    {
        name: 'error-correction alternative correction',
        question: errors,
        response: '{"0":"goes","2":"Is playing."}',
        expected: 4,
    },
    { name: 'error-correction found but not fixed', question: errors, response: '{"0":"","2":""}', expected: 2 },
    { name: 'error-correction one fixed', question: errors, response: '{"0":"goes"}', expected: 2 },
    { name: 'error-correction wrong fix', question: errors, response: '{"0":"went","2":"plays"}', expected: 3 },
    {
        name: 'error-correction false picks free by default',
        question: errors,
        response: '{"0":"goes","1":"","2":"plays","3":""}',
        expected: 4,
    },
    {
        name: 'error-correction false picks penalised',
        question: { ...errors, penaliseFalsePicks: true },
        response: '{"0":"goes","1":"","2":"plays","3":""}',
        expected: 2,
    },
    {
        name: 'error-correction penalty floors at zero',
        question: { ...errors, penaliseFalsePicks: true },
        response: '{"1":"","3":""}',
        expected: 0,
    },
    {
        name: 'error-correction all-or-nothing',
        question: { ...errors, partialCredit: false },
        response: '{"0":"goes"}',
        expected: 0,
    },
    { name: 'error-correction blank', question: errors, response: '', expected: 0 },
    {
        name: 'error-correction with no errors',
        question: { type: 'error-correction', points: 2, prompt: '', errorPassage: 'A [[fine]] text.' },
        response: '{"0":""}',
        expected: 0,
    },

    {
        name: 'sentence-builder exact',
        question: builder,
        response: '["Yesterday","I","went","to","school."]',
        expected: 4,
    },
    {
        name: 'sentence-builder second accepted order',
        question: builder,
        response: '["I","went","to","school","yesterday"]',
        expected: 4,
    },
    {
        name: 'sentence-builder longest run',
        question: builder,
        response: '["I","went","school","to","Yesterday"]',
        expected: 1.6,
    },
    { name: 'sentence-builder partial placement', question: builder, response: '["went","to"]', expected: 1.6 },
    {
        name: 'sentence-builder all-or-nothing',
        question: { ...builder, builderScoring: 'all-or-nothing' },
        response: '["I","went","school","to","Yesterday"]',
        expected: 0,
    },
    {
        name: 'sentence-builder all-or-nothing exact',
        question: { ...builder, builderScoring: 'all-or-nothing' },
        response: '["I","went","to","school","yesterday"]',
        expected: 4,
    },
    { name: 'sentence-builder blank and wrong shape', question: builder, response: '{"0":"I"}', expected: 0 },

    // Letter and syllable tiles (#1422): scored letter by letter, tiles compared by text.
    {
        name: 'letter tiles exact, repeated letters',
        question: letters,
        response: '["l","e","t","t","e","r"]',
        expected: 4,
    },
    { name: 'letter tiles longest run', question: letters, response: '["l","e","t","e","t","r"]', expected: 2 },
    { name: 'letter tiles written on paper', question: letters, response: 'Letter', expected: 4 },
    {
        name: 'letter tiles: a combining accent matches the precomposed letter',
        question: { ...letters, sentenceTargets: ['caf\u00e9'] },
        response: '["c","a","f","e\u0301"]',
        expected: 4,
    },
    {
        name: 'letter tiles accept a variant spelling',
        question: { ...letters, sentenceTargets: ['colour', 'color'] },
        response: '["c","o","l","o","r"]',
        expected: 4,
    },
    { name: 'syllable tiles exact', question: syllables, response: '["pho","to","graph"]', expected: 4 },
    {
        name: 'syllable tiles longest run, by letters',
        question: syllables,
        response: '["graph","pho","to"]',
        expected: 2,
    },

    {
        name: 'paradigm table every cell right',
        question: paradigm,
        response: '{"go:past":"went","go:pp":"gone","be:past":"was","be:pp":"been"}',
        expected: 4,
    },
    {
        name: 'paradigm table per cell, alternatives accepted',
        question: paradigm,
        response: '{"go:past":"went","go:pp":"went","be:past":" Were ","be:pp":"been"}',
        expected: 3,
    },
    {
        name: 'paradigm table per row: a row counts only when every gap is right',
        question: { ...paradigm, paradigmScoring: 'per-row' },
        response: '{"go:past":"went","go:pp":"went","be:past":"were","be:pp":"been"}',
        expected: 2,
    },
    {
        name: 'paradigm table answers in given cells are ignored',
        question: paradigm,
        response: '{"go:inf":"go","be:inf":"be","go:past":"went"}',
        expected: 1,
    },
    {
        name: 'paradigm table typo only with the slips tolerance',
        question: bring,
        response: '{"r:past":"brougt"}',
        expected: 0,
    },
    {
        name: 'paradigm table typo accepted with the slips tolerance',
        question: { ...bring, answerTolerance: { slips: true } },
        response: '{"r:past":"brougt"}',
        expected: 4,
    },
    {
        name: 'paradigm table all-or-nothing',
        question: { ...paradigm, partialCredit: false },
        response: '{"go:past":"went","go:pp":"gone","be:past":"was"}',
        expected: 0,
    },
    { name: 'paradigm table array response', question: paradigm, response: '["went"]', expected: 0 },
    {
        name: 'paradigm table cell missing from a row is an unanswerable gap',
        question: { ...bring, paradigmColumns: [{ id: 'inf' }, { id: 'past' }, { id: 'pp' }] },
        response: '{"r:past":"brought","r:pp":"brought"}',
        expected: 2,
    },

    // Valid JSON of the wrong shape scores as unanswered instead of throwing.
    { name: 'multiple-response non-array JSON scores nothing', question: mr, response: '5', expected: 0 },
    { name: 'hot-text object instead of array scores nothing', question: hotText, response: '{}', expected: 0 },
    { name: 'cloze null response', question: cloze, response: 'null', expected: 0 },
    { name: 'cloze non-string gap value', question: cloze, response: '{"0":5,"1":"since"}', expected: 1 },
    { name: 'matching null response', question: matching, response: 'null', expected: 0 },
    { name: 'categorize array instead of object', question: categorize, response: '["noun"]', expected: 0 },
    { name: 'ordering object instead of array', question: ordering, response: '{"0":"i1"}', expected: 0 },

    {
        name: 'open is never auto-scored',
        question: { type: 'open', points: 5, prompt: '' },
        response: 'essay',
        expected: 0,
    },
    {
        name: 'audio-response is never auto-scored',
        question: { type: 'audio-response', points: 5, prompt: '' },
        response: 'rec',
        expected: 0,
    },
    {
        name: 'unknown type scores 0',
        question: { type: 'future-type', points: 5, prompt: '' },
        response: 'x',
        expected: 0,
    },
];

describe('autoScoreResponse golden fixtures', () => {
    it.each(fixtures)('$name', ({ question, response, expected }) => {
        expect(autoScoreResponse(question, response)).toBeCloseTo(expected, 10);
    });
});

describe('markingPointMarks', () => {
    const p = (id: string, ...accept: string[]): MarkingPoint => ({ id, accept });
    const found = (r: ReturnType<typeof markingPointMarks>) => r.matches.filter((m) => m.found).map((m) => m.pointId);

    it('in order finds each point after the previous one; unordered finds them anywhere', () => {
        const points = [p('climate', 'climate change'), p('fuels', 'fossil fuels')];
        const response = 'Fossil fuels cause climate change.';
        expect(markingPointMarks(points, response, { ordered: true })).toMatchObject({ earned: 1, total: 2 });
        expect(markingPointMarks(points, response, { ordered: false })).toMatchObject({ earned: 2, total: 2 });
    });

    it('lets a word count for one point only, claiming the longest phrase first', () => {
        const r = markingPointMarks([p('short', 'cat'), p('long', 'the cat')], 'the cat sat', { ordered: false });
        expect(found(r)).toEqual(['long']);
        expect(
            found(markingPointMarks([p('short', 'cat'), p('long', 'the cat')], 'the cat saw a cat', { ordered: false }))
        ).toEqual(['short', 'long']);
    });

    it('accepts any phrasing of a point', () => {
        const r = markingPointMarks([p('cost', 'too expensive', 'costs too much')], 'it costs too much', {
            ordered: false,
        });
        expect(r.earned).toBe(1);
        expect(r.matches[0].at).toBe(1);
    });

    it('caps the marks at max ("any 2 of 4")', () => {
        const points = [p('a', 'red'), p('b', 'green'), p('c', 'blue'), p('d', 'yellow')];
        expect(markingPointMarks(points, 'red, green and blue', { ordered: false, max: 2 })).toMatchObject({
            earned: 2,
            total: 2,
        });
    });

    it.each([
        ['en', 'The author does not agree with it', 'agree'],
        ['en', "The author doesn't agree with it", 'agree'],
        ['nl', 'Hij is het er niet mee eens', 'eens'],
        ['fr', "Il n'aime pas le sport", 'aime'],
        ['de', 'Er trinkt keinen Kaffee', 'kaffee'],
        ['es', 'No le gusta el café', 'gusta'],
    ])('flags a %s match preceded by a negator: %s', (language, response, accept) => {
        const r = markingPointMarks([p('x', accept)], response, { ordered: false, negationGuard: true, language });
        expect(r.matches[0]).toMatchObject({ found: true, negated: true });
    });

    it('does not flag a negator further than three words back, or without the guard', () => {
        const far = markingPointMarks([p('x', 'agree')], 'not that the author would ever agree', {
            ordered: false,
            negationGuard: true,
        });
        expect(far.matches[0].negated).toBe(false);
        const off = markingPointMarks([p('x', 'agree')], 'does not agree', { ordered: false });
        expect(off.matches[0].negated).toBe(false);
    });

    it('marks a match that needed the slips or spelling tolerance', () => {
        const slips = markingPointMarks([p('x', 'environment')], 'the enviroment', {
            ordered: false,
            tolerance: { slips: true },
        });
        expect(slips.matches[0]).toMatchObject({ found: true, viaTolerance: true });
        const spelling = markingPointMarks([p('x', 'colour')], 'the color', {
            ordered: false,
            tolerance: { spelling: true },
        });
        expect(spelling.matches[0]).toMatchObject({ found: true, viaTolerance: true });
        const exact = markingPointMarks([p('x', 'environment')], 'the environment', {
            ordered: false,
            tolerance: { slips: true },
        });
        expect(exact.matches[0]).toMatchObject({ found: true, viaTolerance: false });
    });

    it('earns nothing for empty input, outside the word limit or without the key word', () => {
        const points = [p('a', 'have worked')];
        for (const response of ['', '   ']) {
            const r = markingPointMarks(points, response, { ordered: true });
            expect(r).toMatchObject({ earned: 0, total: 1 });
            expect(r.matches[0].found).toBe(false);
        }
        expect(markingPointMarks(points, 'have worked', { ordered: true, wordLimit: { min: 3, max: 5 } }).earned).toBe(
            0
        );
        expect(markingPointMarks(points, 'have worked', { ordered: true, keyWord: 'since' }).earned).toBe(0);
        expect(markingPointMarks(points, 'have worked since', { ordered: true, keyWord: 'since' }).earned).toBe(1);
    });
});

describe('ipa short answer verdicts', () => {
    const ipa: ScorableQuestion = {
        type: 'short-answer',
        points: 1,
        prompt: '',
        ipaInput: true,
        expectedAnswers: ['kæt'],
    };

    it('queues a one-symbol slip in a short transcription and keeps unrelated ones confident', () => {
        expect(autoGradeVerdict(ipa, 'kɛt')).toMatchObject({ score: 0, confident: false, reason: 'near-miss' });
        expect(autoGradeVerdict(ipa, 'dɔɡ')).toEqual({ score: 0, confident: true });
        expect(autoGradeVerdict(ipa, '/kæt/')).toEqual({ score: 1, confident: true });
    });

    it('also queues single-symbol answers and keys, but never a blank response', () => {
        const short: ScorableQuestion = { ...ipa, expectedAnswers: ['at'] };
        expect(autoGradeVerdict(short, 'a')).toMatchObject({ confident: false, reason: 'near-miss' });
        expect(autoGradeVerdict({ ...ipa, expectedAnswers: ['ə'] }, 'a')).toMatchObject({ reason: 'near-miss' });
        expect(autoGradeVerdict(short, '  ')).toMatchObject({ score: 0 });
        expect(autoGradeVerdict(short, '  ')).not.toMatchObject({ reason: 'near-miss' });
    });
});

describe('sentence combining', () => {
    it('is confident at full marks and when the linker is missing, and queues a partial match', () => {
        expect(autoGradeVerdict(combine, 'Although the hotel was expensive, we stayed there for a week.')).toEqual({
            score: 2,
            confident: true,
        });
        expect(autoGradeVerdict(combine, 'The hotel was expensive, but we stayed there for a week.')).toEqual({
            score: 0,
            confident: true,
        });
        expect(autoGradeVerdict(combine, 'Although the hotel was expensive, we stayed for a week.')).toMatchObject({
            score: 1,
            confident: false,
            reason: 'near-miss',
        });
    });

    it('only switches the mode on for key word transformation, and drops the default word limit', () => {
        expect(isSentenceCombining(combine)).toBe(true);
        expect(isSentenceCombining({ ...combine, combineSources: undefined })).toBe(false);
        expect(isSentenceCombining({ ...combine, type: 'short-answer' })).toBe(false);
        expect(keyWordLimit(combine)).toBeUndefined();
        expect(keyWordLimit({ ...combine, combineSources: undefined })).toEqual({ min: 2, max: 5 });
        expect(keyWordLimit({ ...combine, answerWordLimit: { min: 5, max: 9 } })).toEqual({ min: 5, max: 9 });
    });

    it('finds a multi-word linker with the question tolerance', () => {
        const soThat = { ...combine, keyWord: 'so that' };
        expect(keyWordPresent(soThat, 'She left early, so that she could catch the bus.')).toBe(true);
        expect(keyWordPresent(soThat, 'She left early so she could catch the bus.')).toBe(false);
        expect(keyWordPresent({ ...combine, keyWord: '' }, 'anything')).toBe(true);
    });
});

describe('translation', () => {
    it('expands chunk alternatives and keeps plain chunks whole', () => {
        expect(chunkWordings('I [[read|finished]] the [[book|novel]]')).toEqual([
            'I read the book',
            'I read the novel',
            'I finished the book',
            'I finished the novel',
        ]);
        expect(chunkWordings('the book')).toEqual(['the book']);
    });

    it('is confident at full marks and at zero, and queues a partial match or a near miss', () => {
        expect(autoGradeVerdict(translation, 'I read the book yesterday')).toMatchObject({
            score: 3,
            confident: true,
        });
        expect(autoGradeVerdict(translation, 'something else entirely')).toMatchObject({
            score: 0,
            confident: true,
        });
        expect(autoGradeVerdict(translation, 'I read a book yesterday')).toMatchObject({
            score: 2,
            confident: false,
            reason: 'near-miss',
        });
    });
});

describe('marking points', () => {
    it('counts sentences between end marks and line breaks', () => {
        expect(answerSentenceCount('One. Two! Three?\nFour; five')).toBe(5);
        expect(answerSentenceCount('...')).toBe(0);
    });

    it('is confident at full marks with clean matches and on a blank answer', () => {
        expect(autoGradeVerdict(photosynthesis, 'It needs water. And light.')).toEqual({ score: 2, confident: true });
        expect(autoGradeVerdict(photosynthesis, '')).toEqual({ score: 0, confident: true });
    });

    it('is confident at zero when nothing comes close, and queues a misspelt point', () => {
        expect(autoGradeVerdict(photosynthesis, 'Soil and wind.')).toEqual({ score: 0, confident: true });
        expect(autoGradeVerdict(photosynthesis, 'It needs watr.')).toMatchObject({
            score: 0,
            confident: false,
            reason: 'near-miss',
        });
    });

    it('queues a point found only through the slips leniency', () => {
        const lenient = { ...photosynthesis, answerTolerance: { slips: true } };
        expect(autoGradeVerdict(lenient, 'It needs watr. And light.')).toMatchObject({
            score: 2,
            confident: false,
            reason: 'near-miss',
        });
    });

    it('queues a partial answer and a keyword list', () => {
        expect(autoGradeVerdict(photosynthesis, 'Plants need light.')).toMatchObject({
            score: 1,
            confident: false,
            reason: 'near-miss',
        });
        expect(autoGradeVerdict(photosynthesis, 'light water co2')).toMatchObject({
            score: 2,
            confident: false,
            reason: 'unreliable',
        });
    });

    it.each([
        ['en', 'It does not need water. It needs light.'],
        ['en', "It doesn't need water. It needs light."],
        ['nl', 'Hij heeft geen water nodig. Wel licht.'],
        ['fr', "Elle n'utilise pas le sucre. Il faut de la lumière."],
        ['de', 'Sie braucht kein Wasser. Sie braucht Licht.'],
        ['es', 'No necesita agua. Necesita luz.'],
    ])('queues a negated point (%s)', (language, response) => {
        const words: Record<string, [string, string]> = {
            en: ['water', 'light'],
            nl: ['water', 'licht'],
            fr: ['sucre', 'lumière'],
            de: ['Wasser', 'Licht'],
            es: ['agua', 'luz'],
        };
        const [water, light] = words[language];
        const question: ScorableQuestion = {
            ...photosynthesis,
            contentLanguage: language,
            markingPoints: [
                { id: 'water', accept: [water] },
                { id: 'light', accept: [light] },
            ],
        };
        expect(autoGradeVerdict(question, response)).toMatchObject({ confident: false, reason: 'negation' });
        expect(markingPointsMarks(question, response).matches.find((m) => m.pointId === 'water')?.negated).toBe(true);
    });

    it('guards every listed language when the content language is not set', () => {
        const unknown = { ...photosynthesis, contentLanguage: undefined };
        expect(autoGradeVerdict(unknown, 'Sie braucht kein water. Und light.')).toMatchObject({ reason: 'negation' });
    });

    it('locates each found point in the student text, also across a split negator', () => {
        const response = "It doesn't need soil. It needs  carbon dioxide, and light!";
        const spans = markingPointSpans(photosynthesis, response);
        expect(spans.map((span) => response.slice(span.start, span.end))).toEqual(['carbon dioxide', 'light']);
        expect(spans.map((span) => span.pointId)).toEqual(['co2', 'light']);
    });

    it('has no answer model without a usable point', () => {
        expect(autoGradeVerdict({ ...photosynthesis, markingPoints: [] }, 'water')).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
    });
});

describe('rich cloze gaps', () => {
    it('drop markup inside a gap, also when tags are nested to survive one pass', () => {
        expect(parseClozeGaps('<p>I {{<em>went</em>|go}} home.</p>')[0].alternatives).toEqual(['went', 'go']);
        expect(parseClozeGaps('<p>I {{<scr<b>ipt>went|go}} home.</p>')[0].alternatives[0]).not.toContain('<');
        expect(parseClozeGaps('<p>{{a &lt;b&gt; c}}</p>')[0].alternatives).toEqual(['a <b> c']);
    });
});

describe('isAutoScorable', () => {
    it('excludes only open questions (routing, staircase and generator rely on this)', () => {
        expect(isAutoScorable({ type: 'open' })).toBe(false);
        expect(isAutoScorable({ type: 'cloze' })).toBe(true);
        expect(isAutoScorable({ type: 'audio-response' })).toBe(true);
    });
});

describe('certainty-based marking', () => {
    // Gardner-Medwin: correct 1 / 2 / 3, wrong 0 / -2 / -6, on a scale where a sure correct answer is 3.
    const cases: [string, number, number, number | undefined, number][] = [
        ['correct, unsure', 3, 3, 1, 1],
        ['correct, fairly sure', 3, 3, 2, 2],
        ['correct, sure', 3, 3, 3, 3],
        ['wrong, unsure', 3, 0, 1, 0],
        ['wrong, fairly sure', 3, 0, 2, -2],
        ['wrong, sure', 3, 0, 3, -6],
        ['half credit, sure: halfway between -6 and 3', 3, 1.5, 3, -1.5],
        ['two-thirds credit, fairly sure', 3, 2, 2, 2 / 3],
        ['no rating counts as unsure', 6, 6, undefined, 2],
        ['an out-of-range rating counts as unsure', 6, 0, 7, 0],
    ];
    it.each(cases)('%s', (_name, points, score, confidence, expected) => {
        expect(cbmScore(points, score, 'x', confidence)).toBeCloseTo(expected, 10);
    });

    it('leaves a blank answer at 0 whatever the rating', () => {
        expect(cbmScore(3, 0, '  ', 3)).toBe(0);
    });

    it('is offered on closed types only, never on unscored or open ones', () => {
        expect(supportsConfidence({ type: 'multiple-choice', points: 1 })).toBe(true);
        expect(supportsConfidence({ type: 'numeric', points: 1 })).toBe(true);
        expect(supportsConfidence({ type: 'short-answer', points: 1 })).toBe(true);
        expect(supportsConfidence({ type: 'open', points: 1 })).toBe(false);
        expect(supportsConfidence({ type: 'translation', points: 1 })).toBe(false);
        expect(supportsConfidence({ type: 'can-do-rating', points: 0 })).toBe(false);
    });
});

describe('two-part parts', () => {
    it('marks each part right only on the exact keyed picks', () => {
        expect(compositePartCorrectness(twoPartReason(), '{"a":"same","b":"mass"}')).toEqual({ a: 1, b: 0 });
        expect(compositePartCorrectness(twoPartEvidence(), '{"a":"glad","b":[0,2]}')).toEqual({ a: 0, b: 1 });
        expect(compositePartCorrectness(twoPartEvidence(), '{}')).toEqual({ a: 0, b: 0 });
    });

    it('is always confident and has no answer model without a key in both parts', () => {
        expect(autoGradeVerdict(twoPartReason(), '{"a":"same","b":"mass"}')).toEqual({ score: 2, confident: true });
        const unkeyed = twoPartReason();
        unkeyed.twoPart!.b.options = [{ id: 'gravity', isCorrect: false }];
        expect(autoGradeVerdict(unkeyed, '{"a":"same"}')).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
    });
});

describe('multi-select matrix parts', () => {
    it('reports each cell and each row, nothing before the first tick', () => {
        const response = '{"d":["make"],"h":["do","make"],"p":["take"]}';
        expect(matrixCellCorrectness(collocationGrid, response)).toEqual([
            [true, true, false],
            [false, true, true],
            [true, true, true],
            [true, true, true],
        ]);
        expect(matrixRowCorrectness(collocationGrid, response)).toEqual([false, false, true, true]);
        expect(matrixRowCorrectness(collocationGrid, '{}')).toEqual([false, false, false, false]);
    });

    it('stays confident and keyed with an empty row', () => {
        expect(autoGradeVerdict(collocationGrid, '{"h":["do"]}')).toEqual({ score: 3, confident: true });
    });
});

describe('stripMatrixKey', () => {
    it('sends only the id and text of each row', () => {
        expect(
            stripMatrixKey([
                { id: 'r', text: 'a decision', correctColumnId: 'make', correctColumnIds: ['make', 'take'] },
                { text: 'no id' },
                null,
            ])
        ).toEqual([{ id: 'r', text: 'a decision' }]);
        expect(stripMatrixKey('nope')).toEqual([]);
    });
});

describe('stripTwoPartKey', () => {
    it('sends no correct flag, evidence key or (outside practice) feedback to the student', () => {
        const spec = {
            ...twoPartEvidence().twoPart!,
            a: { prompt: 'A?', options: [{ id: 'x', isCorrect: true, feedback: 'Yes!' }] },
        };
        const safe = stripTwoPartKey(spec) as typeof spec;
        expect(JSON.stringify(safe)).not.toMatch(/isCorrect|hotTextCorrectIndices|feedback/);
        expect(safe.b.hotTextPassage).toBe(spec.b.hotTextPassage);
        expect((stripTwoPartKey(spec, true) as typeof spec).a.options[0]).toEqual({ id: 'x', feedback: 'Yes!' });
        expect(stripTwoPartKey('nope')).toBeUndefined();
    });
});

describe('vocab-checklist (Yes/No test)', () => {
    const vocab: ScorableQuestion = {
        type: 'vocab-checklist',
        points: 4,
        prompt: 'Do you know these words?',
        vocabChecklistItems: [
            { id: 'k1', word: 'kitchen', band: 'A1' },
            { id: 'k2', word: 'apple', band: 'A1' },
            { id: 'm1', word: 'journey', band: 'A2' },
            { id: 'm2', word: 'borrow', band: 'A2' },
            { id: 'p1', word: 'blorth', pseudo: true },
            { id: 'p2', word: 'trindle', pseudo: true },
            { id: 'p3', word: 'plasket', pseudo: true },
            { id: 'p4', word: 'fendle', pseudo: true },
        ],
    };
    const answer = (picks: Record<string, boolean>) => JSON.stringify(picks);

    it('scores the mean over bands of max(0, H − F)', () => {
        const response = answer({ k1: true, k2: true, m1: true, m2: false, p1: true, p2: false, p3: false, p4: false });
        const result = vocabChecklistResult(vocab, response);
        expect(result.falseAlarmRate).toBe(0.25);
        expect(result.bands).toEqual([
            { band: 'A1', realWords: 2, hits: 2, hitRate: 1, score: 0.75 },
            { band: 'A2', realWords: 2, hits: 1, hitRate: 0.5, score: 0.25 },
        ]);
        expect(autoScoreResponse(vocab, response)).toBe(2);
        expect(autoGradeVerdict(vocab, response)).toEqual({ score: 2, confident: true });
    });

    it('floors a band at zero when false alarms outrun hits, and counts unanswered words as "no"', () => {
        const response = answer({ k1: true, p1: true, p2: true });
        const result = vocabChecklistResult(vocab, response);
        expect(result.bands.map((b) => b.score)).toEqual([0, 0]);
        expect(result.answered).toBe(3);
        expect(autoScoreResponse(vocab, response)).toBe(0);
    });

    it('queues the answer as unreliable when false alarms pass the limit', () => {
        const response = answer({ k1: true, k2: true, m1: true, p1: true, p2: true, p3: false, p4: false, m2: false });
        expect(vocabChecklistResult(vocab, response).doubt).toBe('false-alarms');
        expect(autoGradeVerdict(vocab, response)).toMatchObject({ confident: false, reason: 'unreliable' });
        expect(vocabChecklistResult({ ...vocab, vocabFalseAlarmLimit: 0.5 }, response).doubt).toBeUndefined();
    });

    it('queues every-yes and every-no answers', () => {
        const noPseudo = { ...vocab, vocabChecklistItems: vocab.vocabChecklistItems!.filter((i) => !i.pseudo) };
        const allYes = answer({ k1: true, k2: true, m1: true, m2: true });
        expect(vocabChecklistResult(noPseudo, allYes).doubt).toBe('all-yes');
        expect(autoGradeVerdict(noPseudo, allYes)).toMatchObject({ score: 4, confident: false, reason: 'unreliable' });
        const allNo = answer(Object.fromEntries(vocab.vocabChecklistItems!.map((i) => [i.id, false])));
        expect(vocabChecklistResult(vocab, allNo).doubt).toBe('all-no');
        expect(autoGradeVerdict(vocab, allNo)).toMatchObject({ score: 0, reason: 'unreliable' });
    });

    it('reads "yes"/"no" strings from a scanned sheet, puts unbanded words last, and leaves a blank answer at 0', () => {
        const mixed: ScorableQuestion = {
            ...vocab,
            vocabChecklistItems: [{ id: 'x', word: 'ladder' }, ...vocab.vocabChecklistItems!],
        };
        const result = vocabChecklistResult(mixed, '{"x":"yes","k1":"no","p1":"no"}');
        expect(result.bands.map((b) => b.band)).toEqual(['A1', 'A2', '']);
        expect(result.bands[2].hits).toBe(1);
        expect(autoGradeVerdict(vocab, '')).toEqual({ score: 0, confident: true });
    });

    it('needs at least one real word to score against', () => {
        const onlyPseudo = { ...vocab, vocabChecklistItems: [{ id: 'p', word: 'blorth', pseudo: true }] };
        expect(autoGradeVerdict(onlyPseudo, '{"p":false}')).toMatchObject({ reason: 'no-answer-model' });
    });

    it('sends the student only the words: never which are pseudowords, nor their bands', () => {
        const safe = stripVocabChecklistKey(vocab.vocabChecklistItems);
        expect(safe).toHaveLength(8);
        expect(JSON.stringify(safe)).not.toMatch(/pseudo|band|A1|A2/);
        expect(safe[0]).toEqual({ id: 'k1', word: 'kitchen' });
        expect(stripVocabChecklistKey('nope')).toEqual([]);
    });
});

describe('read-aloud (CBM oral reading fluency)', () => {
    // 20 words, indices 0–19.
    const passage =
        'The old man walked slowly to the market every morning,\nbuying fresh bread and warm milk for his small family.';

    it('splits the passage on any white space', () => {
        expect(readAloudWords(passage)).toHaveLength(20);
        expect(readAloudWords('  one\ttwo  ')).toEqual(['one', 'two']);
    });

    it('reads a clean whole passage as independent at full points', () => {
        const m = readAloudMeasures(passage, [], { durationSec: 60, timeLimitSec: 60 });
        expect(m).toEqual({
            attempted: 20,
            errors: 0,
            selfCorrections: 0,
            correct: 20,
            accuracy: 1,
            wcpm: 20,
            seconds: 60,
            level: 'independent',
        });
        expect(readAloudPoints(4, m)).toBe(4);
    });

    it('counts substitutions, omissions and insertions as errors but not self-corrections', () => {
        const m = readAloudMeasures(
            passage,
            [
                { wordIndex: 2, code: 'sub' },
                { wordIndex: 5, code: 'omit' },
                { wordIndex: 7, code: 'self-correct' },
                { wordIndex: 9, code: 'insert' },
            ],
            { durationSec: 30, timeLimitSec: 60 }
        );
        expect(m).toMatchObject({ attempted: 20, errors: 3, selfCorrections: 1, correct: 17, seconds: 30 });
        expect(m.accuracy).toBeCloseTo(0.85);
        expect(m.wcpm).toBe(34);
        expect(m.level).toBe('frustration');
        expect(readAloudPoints(4, m)).toBe(0);
    });

    it('stops at the last word read, caps the time at the limit and keeps an insertion before the first word', () => {
        const m = readAloudMeasures(
            passage,
            [
                { wordIndex: -1, code: 'insert' },
                { wordIndex: 9, code: 'insert' },
                { wordIndex: 12, code: 'sub' },
            ],
            { lastWordIndex: 9, durationSec: 90, timeLimitSec: 60 }
        );
        expect(m).toMatchObject({ attempted: 10, errors: 1, correct: 9, accuracy: 0.9, seconds: 60, wcpm: 9 });
        expect(m.level).toBe('instructional');
        expect(readAloudPoints(4, m)).toBe(2);
    });

    it('counts one error per word even with two codes on it, and an unknown duration has no rate', () => {
        const m = readAloudMeasures(passage, [
            { wordIndex: 3, code: 'sub' },
            { wordIndex: 3, code: 'omit' },
        ]);
        expect(m.errors).toBe(1);
        expect(m.wcpm).toBeNull();
        expect(m.seconds).toBe(0);
    });

    it('gives nothing for an empty passage', () => {
        const m = readAloudMeasures('', [{ wordIndex: 0, code: 'sub' }], { durationSec: 10 });
        expect(m).toMatchObject({ attempted: 0, errors: 0, accuracy: 0 });
        expect(readAloudPoints(3, m)).toBe(0);
    });

    it('bands accuracy as running records do', () => {
        expect(readingLevel(0.95)).toBe('independent');
        expect(readingLevel(0.949)).toBe('instructional');
        expect(readingLevel(0.9)).toBe('instructional');
        expect(readingLevel(0.899)).toBe('frustration');
    });

    it('always leaves the score to the teacher', () => {
        const question: ScorableQuestion = { type: 'read-aloud', points: 2, prompt: 'Read' };
        expect(autoGradeVerdict(question, '{"dataUri":"data:audio/webm;base64,AA","durationSec":30}')).toMatchObject({
            confident: false,
            reason: 'manual-type',
        });
    });
});

describe('dictogloss', () => {
    const dg: ScorableQuestion = {
        type: 'dictogloss',
        points: 4,
        prompt: 'Listen, take notes, then write the text.',
        markingPoints: [
            { id: 'rain', accept: ['rained', 'rain'] },
            { id: 'weekend', accept: ['weekend'] },
            { id: 'moved', accept: ['moved', 'postponed'] },
            { id: 'monday', accept: ['Monday'] },
        ],
    };
    const answer = (text: string, notes = 'rain weekend moved Monday') =>
        JSON.stringify({ notes, text, writing: true });

    it('reads the stored answer, and plain text as the reconstruction', () => {
        expect(parseDictoglossResponse(answer('It rained.', 'rain'))).toEqual({
            notes: 'rain',
            text: 'It rained.',
            writing: true,
        });
        expect(parseDictoglossResponse('{"notes":"x","text":"","writing":false}').writing).toBe(false);
        expect(parseDictoglossResponse('It rained all weekend.')).toEqual({
            notes: '',
            text: 'It rained all weekend.',
            writing: true,
        });
        expect(parseDictoglossResponse('[1]')).toEqual({ notes: '', text: '[1]', writing: true });
        expect(dictoglossText('')).toBe('');
    });

    it('scores only the written text, never the notes', () => {
        expect(autoScoreResponse(dg, answer(''))).toBe(0);
        expect(autoScoreResponse(dg, answer('It rained all weekend. The match was moved to Monday.'))).toBe(4);
        expect(autoScoreResponse(dg, answer('It rained all weekend.'))).toBe(2);
    });

    it('settles a complete text and queues a partial one, like marking points', () => {
        expect(autoGradeVerdict(dg, answer('It rained all weekend. The match was moved to Monday.'))).toEqual({
            score: 4,
            confident: true,
        });
        expect(autoGradeVerdict(dg, answer('It rained all weekend.'))).toMatchObject({
            score: 2,
            confident: false,
            reason: 'near-miss',
        });
        expect(autoGradeVerdict(dg, answer('Nothing happened.'))).toMatchObject({ score: 0, confident: true });
        // The notes copied out as a list of keywords are not a retold text.
        expect(autoGradeVerdict(dg, answer('rain weekend moved Monday'))).toMatchObject({
            score: 4,
            confident: false,
            reason: 'unreliable',
        });
        expect(autoGradeVerdict({ ...dg, markingPoints: [] }, answer('It rained.'))).toMatchObject({
            reason: 'no-answer-model',
        });
    });

    it('marks a long text with many ideas, capped at "any N"', () => {
        const ideas = ['harbour', 'fishermen', 'storm', 'boats', 'lighthouse', 'keeper', 'rescue', 'medal'];
        const long: ScorableQuestion = {
            ...dg,
            points: 6,
            markingMax: 6,
            markingPoints: ideas.map((word) => ({ id: word, accept: [word] })),
        };
        const text =
            'In the harbour the fishermen waited. A storm hit the boats at night. ' +
            'The lighthouse keeper saw them. He led the rescue and later got a medal.';
        expect(autoScoreResponse(long, answer(text))).toBe(6);
        expect(autoScoreResponse(long, answer('The fishermen saw a storm. The keeper helped.'))).toBe(3);
    });
});

describe('image-label', () => {
    const zones = [
        { id: 'roof', rect: { x: 10, y: 5, w: 80, h: 30 }, correctLabel: 'roof', altText: 'the top' },
        { id: 'door', rect: { x: 40, y: 60, w: 20, h: 35 }, correctLabel: 'Door', altText: 'the middle' },
        { id: 'win', rect: { x: 70, y: 45, w: 20, h: 20 }, correctLabel: 'window', altText: 'the right' },
        { id: 'win2', rect: { x: 12, y: 45, w: 20, h: 20 }, correctLabel: 'window ', altText: 'the left' },
    ];
    const labels: ScorableQuestion = {
        type: 'image-label',
        points: 4,
        prompt: 'Label the house.',
        imageLabelZones: zones,
        imageLabelDistractors: ['garden', ' roof'],
    };
    const hotspot: ScorableQuestion = {
        type: 'image-label',
        points: 4,
        prompt: 'Click the windows.',
        imageLabelMode: 'hotspot',
        imageLabelZones: zones.map(({ correctLabel: _l, ...zone }) => ({
            ...zone,
            isTarget: zone.id.startsWith('win'),
        })),
    };

    it('lists every label once, alphabetically, so the list says nothing about the zones', () => {
        expect(imageLabelChoices(labels)).toEqual(['Door', 'garden', 'roof', 'window']);
        expect(imageLabelChoices({ ...labels, imageLabelZones: [], imageLabelDistractors: [] })).toEqual([]);
        // The student copy has no zone labels and reads the list it was sent.
        expect(
            imageLabelChoices({
                ...labels,
                imageLabelZones: [],
                imageLabelLabels: ['b', 'a'],
                imageLabelDistractors: [],
            })
        ).toEqual(['a', 'b']);
    });

    it('scores labels per zone, matching case and spacing loosely, with partial credit', () => {
        const all = JSON.stringify({ roof: 'roof', door: 'door', win: 'window', win2: 'window' });
        expect(autoScoreResponse(labels, all)).toBe(4);
        expect(autoScoreResponse(labels, JSON.stringify({ roof: 'roof', door: 'window' }))).toBe(1);
        expect(autoScoreResponse(labels, JSON.stringify({ roof: 'garden', door: '' }))).toBe(0);
        expect(autoScoreResponse(labels, '')).toBe(0);
        expect(autoScoreResponse(labels, '["roof"]')).toBe(0);
        expect(autoScoreResponse({ ...labels, partialCredit: false }, JSON.stringify({ roof: 'roof' }))).toBe(0);
        expect(autoScoreResponse({ ...labels, partialCredit: false }, all)).toBe(4);
    });

    it('scores hotspots per zone like hot-text, and an empty pick earns nothing', () => {
        expect(autoScoreResponse(hotspot, '["win","win2"]')).toBe(4);
        expect(autoScoreResponse(hotspot, '["win"]')).toBe(3);
        expect(autoScoreResponse(hotspot, '["win","win2","roof"]')).toBe(3);
        expect(autoScoreResponse(hotspot, '[]')).toBe(0);
        expect(autoScoreResponse(hotspot, '{"win":"x"}')).toBe(0);
        expect(autoScoreResponse({ ...hotspot, partialCredit: false }, '["win"]')).toBe(0);
    });

    it('is always settled by the scorer, unless the key is missing', () => {
        expect(autoGradeVerdict(labels, JSON.stringify({ roof: 'roof' }))).toEqual({ score: 1, confident: true });
        expect(autoGradeVerdict(hotspot, '["win"]')).toEqual({ score: 3, confident: true });
        expect(autoGradeVerdict({ ...labels, imageLabelZones: [] }, '{}')).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
        expect(
            autoGradeVerdict({ ...hotspot, imageLabelZones: zones.map((z) => ({ ...z, isTarget: false })) }, '[]')
        ).toMatchObject({ confident: false, reason: 'no-answer-model' });
        expect(
            autoGradeVerdict({ ...labels, imageLabelZones: [{ ...zones[0], correctLabel: ' ' }] }, '{}')
        ).toMatchObject({ confident: false, reason: 'no-answer-model' });
        expect(isAutoScorable(labels)).toBe(true);
    });

    it('reads both response shapes and judges single zones', () => {
        expect(parseImageLabelResponse('{"roof":"roof","door":3}')).toEqual({ labels: { roof: 'roof' }, picks: [] });
        expect(parseImageLabelResponse('["a",2]')).toEqual({ labels: {}, picks: ['a'] });
        expect(parseImageLabelResponse('nonsense')).toEqual({ labels: {}, picks: [] });
        expect(imageLabelZoneCorrect(labels, zones[3], '{"win2":"WINDOW"}')).toBe(true);
        expect(imageLabelZoneCorrect(hotspot, hotspot.imageLabelZones![0], '["win"]')).toBe(true);
        expect(imageLabelZoneCorrect(hotspot, hotspot.imageLabelZones![2], '[]')).toBe(false);
    });

    it('sends the student the zones without their key, and the label list', () => {
        const stripped = stripImageLabelKey(
            [
                ...hotspot.imageLabelZones!.map((z, i) => ({ ...z, correctLabel: zones[i].correctLabel })),
                'junk',
                { id: 'x' },
            ],
            ['garden', 3]
        );
        expect(stripped.imageLabelZones).toEqual(zones.map(({ id, rect, altText }) => ({ id, rect, altText })));
        expect(JSON.stringify(stripped)).not.toMatch(/isTarget|correctLabel/);
        expect(stripped.imageLabelLabels).toEqual(['Door', 'garden', 'roof', 'window']);
        expect(stripImageLabelKey(undefined, undefined)).toEqual({ imageLabelZones: [], imageLabelLabels: [] });
    });
});

describe('number-line', () => {
    const line: ScorableQuestion = {
        type: 'number-line',
        points: 4,
        prompt: 'Place the points.',
        numberLine: { min: 0, max: 200 },
        numberLineTargets: [
            { id: 'a', value: 50 },
            { id: 'b', value: 150 },
        ],
        numberLineBands: [
            { withinPct: 10, credit: 0.5 },
            { withinPct: 5, credit: 1 },
        ],
    };

    it('gives each point the credit of the tightest band its percent absolute error falls in', () => {
        // a: 5 off on a line of 200 = 2.5% (full); b: 15 off = 7.5% (half).
        expect(numberLineMarks(line, '{"a":55,"b":165}')).toEqual([
            { targetId: 'a', placed: 55, errorPct: 2.5, credit: 1, nearMiss: false },
            { targetId: 'b', placed: 165, errorPct: 7.5, credit: 0.5, nearMiss: false },
        ]);
        expect(autoScoreResponse(line, '{"a":55,"b":165}')).toBe(3);
        expect(autoScoreResponse(line, '{"a":50,"b":150}')).toBe(4);
        expect(autoScoreResponse(line, '{"a":10}')).toBe(0);
        expect(autoScoreResponse(line, '')).toBe(0);
    });

    it('counts a point on a band’s edge as inside it, whatever the floating point says', () => {
        const unit: ScorableQuestion = {
            type: 'number-line',
            points: 1,
            prompt: 'p',
            numberLine: { min: 0, max: 1 },
            numberLineTargets: [{ id: 'x', value: 0.6 }],
        };
        // 0.65 - 0.6 is 0.05000000000000004 in floating point: still the 5% edge.
        expect(autoScoreResponse(unit, '{"x":0.65}')).toBe(1);
        expect(autoScoreResponse(unit, '{"x":0.66}')).toBe(0);
    });

    it('uses full credit within 5% when no bands are set, and all-or-nothing without partial credit', () => {
        const plain = { ...line, numberLineBands: undefined };
        expect(autoScoreResponse(plain, '{"a":60,"b":165}')).toBe(2);
        expect(autoScoreResponse({ ...line, partialCredit: false }, '{"a":55,"b":165}')).toBe(0);
        expect(autoScoreResponse({ ...line, partialCredit: false }, '{"a":55,"b":158}')).toBe(4);
    });

    it('sends a point just outside a band to the queue, and settles the rest', () => {
        // b: 22 off = 11%, within one point of the 10% band.
        expect(numberLineMarks(line, '{"a":50,"b":172}')[1]).toMatchObject({ credit: 0, nearMiss: true });
        expect(autoGradeVerdict(line, '{"a":50,"b":172}')).toEqual({ score: 2, confident: false, reason: 'near-miss' });
        expect(autoGradeVerdict(line, '{"a":50,"b":180}')).toEqual({ score: 2, confident: true });
        expect(autoGradeVerdict({ ...line, numberLine: { min: 5, max: 5 } }, '{}')).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
        expect(autoGradeVerdict({ ...line, numberLineTargets: [{ id: 'a' }] }, '{}')).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
        expect(isAutoScorable(line)).toBe(true);
    });

    it('orders the bands, caps credit at full and ignores bands that give nothing', () => {
        expect(
            numberLineBands({
                ...line,
                numberLineBands: [
                    { withinPct: 20, credit: 0 },
                    { withinPct: 8, credit: 3 },
                    { withinPct: 2, credit: 1 },
                ],
            })
        ).toEqual([
            { withinPct: 2, credit: 1 },
            { withinPct: 8, credit: 1 },
        ]);
        expect(numberLineBands({ ...line, numberLineBands: [] })).toEqual([{ withinPct: 5, credit: 1 }]);
    });

    it('reads only numbers from a response, and sends the student the points without their places', () => {
        expect(parseNumberLineResponse('{"a":3,"b":"4","c":null}')).toEqual({ a: 3 });
        expect(parseNumberLineResponse('[1]')).toEqual({});
        const stripped = stripNumberLineKey([
            { id: 'a', label: 'Moon', value: 1969 },
            { id: 'b', value: 3 },
            'junk',
            {},
        ]);
        expect(stripped).toEqual([{ id: 'a', label: 'Moon' }, { id: 'b' }]);
        expect(stripNumberLineKey(undefined)).toEqual([]);
    });
});

describe('cloze gap word limit', () => {
    const notes: ScorableQuestion = {
        type: 'cloze',
        points: 3,
        prompt: 'Museum opens at {{10:30|half past ten}}. Bring {{a packed lunch|packed lunch}}. Ticket: {{£12}}.',
        gapWordLimit: { maxWords: 2, allowNumber: true },
    };

    it('counts words the way the word counter does, with digits-only tokens as numbers', () => {
        expect(gapAnswerCounts('well-known')).toEqual({ words: 1, numbers: 0 });
        expect(gapAnswerCounts("doesn't  ,")).toEqual({ words: 1, numbers: 0 });
        expect(gapAnswerCounts('10:30')).toEqual({ words: 0, numbers: 1 });
        expect(gapAnswerCounts('£12.50')).toEqual({ words: 0, numbers: 1 });
        expect(gapAnswerCounts('the 20th century')).toEqual({ words: 3, numbers: 0 });
        expect(gapAnswerCounts('')).toEqual({ words: 0, numbers: 0 });
    });

    it('allows the words plus one number, or the words alone without the number rule', () => {
        const andNumber = { maxWords: 2, allowNumber: true };
        expect(gapAnswerOverLimit(andNumber, 'two tickets 15')).toBe(false);
        expect(gapAnswerOverLimit(andNumber, 'three red tickets')).toBe(true);
        expect(gapAnswerOverLimit(andNumber, '3 to 5')).toBe(false);
        expect(gapAnswerOverLimit(andNumber, '3 to 5 pm')).toBe(true);
        expect(gapAnswerOverLimit({ maxWords: 2 }, 'two tickets 15')).toBe(true);
        expect(gapAnswerOverLimit({ maxWords: 1 }, 'self-portrait')).toBe(false);
    });

    it('scores an answer over the limit 0 for its gap, even when it contains the right words', () => {
        const right = JSON.stringify({ 0: '10:30', 1: 'packed lunch', 2: '£12' });
        expect(autoScoreResponse(notes, right)).toBe(3);
        const wordy = JSON.stringify({ 0: '10:30', 1: 'a packed lunch box', 2: '£12' });
        expect(clozeGapsOverLimit(notes, wordy)).toEqual([false, true, false]);
        expect(autoScoreResponse(notes, wordy)).toBe(2);
        // The accepted alternative "a packed lunch" is three words: over the limit, so 0 by the rule.
        expect(autoScoreResponse(notes, JSON.stringify({ 1: 'a packed lunch' }))).toBe(0);
    });

    it('is settled for an answer over the limit, and queued for a near miss within it', () => {
        expect(autoGradeVerdict(notes, JSON.stringify({ 0: '10:30', 1: 'packed lunches today', 2: '£12' }))).toEqual({
            score: 2,
            confident: true,
        });
        expect(autoGradeVerdict(notes, JSON.stringify({ 0: '10:30', 1: 'paked lunch', 2: '£12' }))).toMatchObject({
            score: 2,
            confident: false,
            reason: 'near-miss',
        });
    });

    it('applies to open cloze only, and only with a usable limit', () => {
        expect(activeGapWordLimit(notes)).toEqual({ maxWords: 2, allowNumber: true });
        expect(activeGapWordLimit({ ...notes, type: 'cloze-dropdown' })).toBeNull();
        expect(activeGapWordLimit({ ...notes, gapWordLimit: { maxWords: 0 } })).toBeNull();
        expect(activeGapWordLimit({ ...notes, gapWordLimit: { maxWords: 1.5 } })).toBeNull();
        const loose = { ...notes, gapWordLimit: undefined };
        expect(autoScoreResponse(loose, JSON.stringify({ 1: 'a packed lunch' }))).toBe(1);
    });
});

describe('rate-sample verdict and key', () => {
    const question = {
        type: 'rate-sample',
        points: 2,
        prompt: '',
        rateSample: {
            criteria: [
                {
                    id: 'g',
                    title: 'Grammar',
                    levels: [
                        { id: 'g1', label: 'Weak' },
                        { id: 'g2', label: 'Strong' },
                    ],
                },
            ],
            reference: [{ criterionId: 'g', levelId: 'g2' }],
        },
    };

    it('is confident when no explanation is asked for', () => {
        expect(autoGradeVerdict(question, '{"ratings":{"g":"g2"}}')).toEqual({ score: 2, confident: true });
    });

    it('queues a written explanation but keeps the distance score', () => {
        const asked = { ...question, rateSample: { ...question.rateSample, explainCriterionId: 'g' } };
        expect(autoGradeVerdict(asked, '{"ratings":{"g":"g2"},"explanation":"Few errors."}')).toEqual({
            score: 2,
            confident: false,
            reason: 'manual-type',
        });
        expect(autoGradeVerdict(asked, '{"ratings":{"g":"g2"},"explanation":""}').confident).toBe(true);
    });

    it('has no answer model without reference scores', () => {
        const bare = { ...question, rateSample: { ...question.rateSample, reference: [] } };
        expect(autoGradeVerdict(bare, '{"ratings":{"g":"g2"}}')).toMatchObject({
            confident: false,
            reason: 'no-answer-model',
        });
    });

    it('reports which way a miss went', () => {
        expect(rateSampleMarks(question, '{"ratings":{"g":"g1"}}')[0]).toEqual({
            criterionId: 'g',
            credit: 0.5,
            offset: -1,
        });
    });

    it('drops the reference scores from the student copy', () => {
        expect(stripRateSampleKey(question.rateSample)).toEqual({ criteria: question.rateSample.criteria });
        expect(stripRateSampleKey(undefined)).toBeUndefined();
    });
});
