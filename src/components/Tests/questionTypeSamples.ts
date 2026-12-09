import type { TestQuestion, TestQuestionType } from '../../types';

export interface QuestionTypeSample {
    question: TestQuestion;
    /** A plausible in-progress answer, so a preview shows the control in use rather than empty. */
    value: string;
}

const base = (type: TestQuestionType, prompt: string): TestQuestion => ({
    id: `preview-${type}`,
    type,
    prompt,
    points: 1,
});

/** A drawn house for the image-labelling sample; inline so the picker preview needs no network. */
const SAMPLE_HOUSE_SVG =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 160'%3E%3Crect width='200' height='160' fill='%23e0f2fe'/%3E%3Cpolygon points='20,60 100,8 180,60' fill='%23b91c1c'/%3E%3Crect x='30' y='60' width='140' height='96' fill='%23fde68a'/%3E%3Crect x='86' y='96' width='34' height='60' fill='%2378350f'/%3E%3Crect x='138' y='80' width='36' height='30' fill='%2393c5fd' stroke='%231e3a8a'/%3E%3C/svg%3E";

/**
 * One tiny, realistic item per type, rendered behind each card in the type picker. These are
 * teaching samples (like the CEFR descriptors in src/data), so they stay in English rather
 * than going through i18n — the answer controls around them are translated.
 */
export const QUESTION_TYPE_SAMPLES: Record<TestQuestionType, QuestionTypeSample> = {
    'multiple-choice': {
        question: {
            ...base('multiple-choice', 'The weather was ___ yesterday.'),
            options: [
                { id: 'a', text: 'lovely', isCorrect: true },
                { id: 'b', text: 'loveliness', isCorrect: false },
                { id: 'c', text: 'lovelying', isCorrect: false },
            ],
        },
        value: 'a',
    },
    'multiple-response': {
        question: {
            ...base('multiple-response', 'Choose two things the writer recommends.'),
            options: [
                { id: 'a', text: 'hiring a local guide', isCorrect: true },
                { id: 'b', text: 'booking late in the season', isCorrect: false },
                { id: 'c', text: 'packing light', isCorrect: true },
            ],
        },
        value: '["a","c"]',
    },
    'true-false': {
        question: { ...base('true-false', 'The tour starts at eight o’clock.'), correctBoolean: false },
        value: 'false',
    },
    matching: {
        question: {
            ...base('matching', 'Match each word with its meaning.'),
            matchingPairs: [
                { id: 'm1', left: 'commute', right: 'travel to work' },
                { id: 'm2', left: 'shift', right: 'a work period' },
                { id: 'm3', left: 'overtime', right: 'hours worked extra' },
            ],
        },
        value: '{"m1":"m1","m2":"m2"}',
    },
    ordering: {
        question: {
            ...base('ordering', 'Put the steps in the correct order.'),
            orderItems: [
                { id: 'o1', text: 'First, heat the oil.' },
                { id: 'o2', text: 'Add the onions.' },
                { id: 'o3', text: 'Stir for five minutes.' },
            ],
        },
        value: '["o1","o2","o3"]',
    },
    categorize: {
        question: {
            ...base('categorize', 'Categorise each expression.'),
            categories: [
                { id: 'c1', label: 'Formal' },
                { id: 'c2', label: 'Informal' },
            ],
            categorizeItems: [
                { id: 'i1', text: 'commence', categoryId: 'c1' },
                { id: 'i2', text: 'kick off', categoryId: 'c2' },
                { id: 'i3', text: 'purchase', categoryId: 'c1' },
            ],
        },
        value: '{"i1":"c1","i2":"c2"}',
    },
    'hot-text': {
        question: {
            ...base('hot-text', 'Click the two phrases that describe the station’s age.'),
            hotTextPassage:
                'The station [[was built]] in 1892 and [[still serves]] the coast line, which [[opened]] later.',
            hotTextCorrectIndices: [0, 1],
        },
        value: '[0,1]',
    },
    matrix: {
        question: {
            ...base('matrix', 'Tick True, False or Not given for each statement.'),
            matrixColumns: [
                { id: 'col1', text: 'True' },
                { id: 'col2', text: 'False' },
                { id: 'col3', text: 'Not given' },
            ],
            matrixRows: [
                { id: 'r1', text: 'The station was built in 1892.', correctColumnId: 'col1' },
                { id: 'r2', text: 'It cost four million pounds.', correctColumnId: 'col3' },
            ],
        },
        value: '{"r1":"col1"}',
    },
    'paradigm-table': {
        question: {
            ...base('paradigm-table', 'Fill in the missing forms of the irregular verbs.'),
            paradigmColumns: [
                { id: 'inf', label: 'Infinitive' },
                { id: 'past', label: 'Past simple' },
                { id: 'pp', label: 'Past participle' },
            ],
            paradigmRows: [
                { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] }, pp: { accept: ['gone'] } } },
                { id: 'see', cells: { inf: { given: 'see' }, past: { given: 'saw' }, pp: { accept: ['seen'] } } },
            ],
        },
        value: '{"go:past":"went"}',
    },
    'short-answer': {
        question: { ...base('short-answer', 'How long does the journey take?'), expectedAnswer: 'two hours' },
        value: 'two hours',
    },
    numeric: {
        question: {
            ...base('numeric', 'Round the mean to one decimal place.'),
            expectedNumericValue: 3.8,
            numericTolerance: 0.1,
        },
        value: '3.8',
    },
    open: {
        question: base('open', 'Write an email to a friend about your new job (120–150 words).'),
        value: 'Hi Sam,\n\nI started the new job on Monday and…',
    },
    dictation: {
        question: {
            ...base('dictation', 'Listen and type the sentence you hear.'),
            dictationText: 'She arrived late because the bus was cancelled.',
        },
        value: 'She arrived late because the bus was cancelled.',
    },
    cloze: {
        question: base('cloze', 'She has been living here {{since}} 2019 and {{does|did}} not regret it.'),
        value: '{"0":"since"}',
    },
    'cloze-dropdown': {
        question: base(
            'cloze-dropdown',
            'The museum is {{open|opened|opening}} every day {{except|besides|apart}} Mondays.'
        ),
        value: '{"0":"open"}',
    },
    'cloze-bank': {
        question: {
            ...base('cloze-bank', 'He {{passed}} the ball to his sister, who {{kicked}} it into the net.'),
            bankDistractors: ['threw', 'caught'],
        },
        value: '{"0":"passed"}',
    },
    'key-word-transformation': {
        question: {
            ...base('key-word-transformation', 'The film was so boring that we left early.'),
            keyWord: 'SUCH',
            gappedSentence: 'It was ___ film that we left early.',
            answerWordLimit: { min: 2, max: 5 },
        },
        value: 'such a boring',
    },
    'two-part': {
        question: {
            ...base('two-part', 'A heavy ball and a light ball are dropped in a vacuum.'),
            twoPart: {
                a: {
                    prompt: 'Which lands first?',
                    options: [
                        { id: 'same', text: 'They land together', isCorrect: true },
                        { id: 'heavy', text: 'The heavy ball', isCorrect: false },
                    ],
                },
                b: {
                    prompt: 'Why?',
                    mode: 'reason',
                    options: [
                        { id: 'g', text: 'Gravity speeds every mass up equally', isCorrect: true },
                        { id: 'm', text: 'More mass means more pull, so it falls faster', isCorrect: false },
                    ],
                },
            },
        },
        value: '{"a":"same"}',
    },
    'vocab-checklist': {
        question: {
            ...base('vocab-checklist', 'Do you know these words?'),
            vocabChecklistItems: [
                { id: 'w1', word: 'kitchen', band: 'A1' },
                { id: 'w2', word: 'blorth', pseudo: true },
                { id: 'w3', word: 'reluctant', band: 'B2' },
                { id: 'w4', word: 'journey', band: 'A2' },
            ],
        },
        value: '{"w1":true,"w2":false}',
    },
    'can-do-rating': {
        question: {
            ...base('can-do-rating', 'How sure are you now?'),
            points: 0,
            canDoDescriptors: [
                {
                    descriptorId: 'preview-read',
                    level: 'B1',
                    skill: 'reading',
                    descriptionEn: 'I can find the main point of a short article.',
                    descriptionNl: 'Ik kan de hoofdgedachte van een kort artikel vinden.',
                },
                {
                    descriptorId: 'preview-write',
                    level: 'B1',
                    skill: 'writing',
                    descriptionEn: 'I can write a short email about my plans.',
                    descriptionNl: 'Ik kan een korte e-mail over mijn plannen schrijven.',
                },
            ],
        },
        value: '{"preview-read":3}',
    },
    'rating-scale': {
        question: {
            ...base('rating-scale', 'How do you feel about speaking English in class?'),
            points: 0,
            ratingScale: {
                points: 5,
                anchors: { low: 'Strongly disagree', high: 'Strongly agree', mid: 'Not sure' },
                statements: [
                    { id: 'preview-enjoy', text: 'I enjoy speaking English in class.' },
                    { id: 'preview-nervous', text: 'I get nervous when I have to speak.', reverse: true },
                ],
            },
        },
        value: '{"ratings":{"preview-enjoy":4}}',
    },
    'marking-points': {
        question: {
            ...base('marking-points', 'Give two reasons why the Romans built roads.'),
            markingMax: 2,
            markingPoints: [
                { id: 'army', accept: ['move the army', 'soldiers'] },
                { id: 'trade', accept: ['trade', 'goods'] },
                { id: 'control', accept: ['control', 'govern'] },
            ],
        },
        value: 'So soldiers could march quickly. They also helped trade.',
    },
    translation: {
        question: {
            ...base('translation', 'Translate into English.'),
            translationSource: 'Ik heb gisteren het boek gelezen.',
            translationSourceLanguage: 'nl',
            expectedAnswers: ['I // [[read|finished]] the book // yesterday'],
        },
        value: 'I read the book yesterday',
    },
    'error-correction': {
        question: {
            ...base('error-correction', 'Find the mistakes and type the correction.'),
            errorPassage: 'I [[have seen|saw]] him yesterday at the station.',
        },
        value: '{"0":"saw"}',
    },
    proofread: {
        question: {
            ...base('proofread', 'Mark the errors with proofreading symbols.'),
            proofPassage: 'I saw [[their|there]]{sp} cat. It was [[the the|the]]{del} biggest cat I have seen.',
        },
        value: '{"marks":[{"from":6,"to":11,"symbolId":"sp","text":"there"}]}',
    },
    'sentence-builder': {
        question: {
            ...base('sentence-builder', 'Put the words in the correct order.'),
            sentenceTargets: ['I have never been so tired'],
        },
        value: '["I","have","never"]',
    },
    'audio-response': {
        question: {
            ...base('audio-response', 'Look at the photo and answer the questions below.'),
            cueBullets: ['Describe what you can see in the photo.', 'Say what the people are likely to do next.'],
            maxRecordingSeconds: 60,
        },
        value: '',
    },
    'number-line': {
        question: {
            ...base('number-line', 'Where does 3/4 go?'),
            numberLine: { min: 0, max: 1, step: 0.01, labels: [{ at: 0.5, text: '1/2' }] },
            numberLineTargets: [{ id: 'q', label: '3/4', value: 0.75 }],
        },
        value: '{"q":0.7}',
    },
    'elicited-imitation': {
        question: {
            ...base('elicited-imitation', 'Listen to each sentence once, then repeat it.'),
            eiSentences: [
                { id: 'a', text: 'I like tea.', syllables: 4 },
                { id: 'b', text: 'She has lived in Utrecht since last summer.', syllables: 12 },
            ],
        },
        value: '',
    },
    'rate-sample': {
        question: {
            ...base('rate-sample', 'Score this answer with the rubric.'),
            rateSample: {
                sampleHtml: '<p>My holiday was good. We went to the beach and I swim every day.</p>',
                criteria: [
                    {
                        id: 'c1',
                        title: 'Grammar',
                        levels: [
                            { id: 'l1', label: 'Weak' },
                            { id: 'l2', label: 'Good' },
                            { id: 'l3', label: 'Strong' },
                        ],
                    },
                ],
                reference: [{ criterionId: 'c1', levelId: 'l2' }],
            },
        },
        value: '{"ratings":{"c1":"l2"},"explanation":""}',
    },
    'grammaticality-judgement': {
        question: {
            ...base('grammaticality-judgement', 'Is the sentence correct?'),
            gjtItems: [
                { id: 'a', sentence: 'She has lived here since 2019.', grammatical: true },
                { id: 'b', sentence: 'He go to school every day.', grammatical: false },
            ],
        },
        value: '',
    },
    'image-label': {
        question: {
            ...base('image-label', 'Label the parts of the house.'),
            imageUrl: SAMPLE_HOUSE_SVG,
            imageLabelMode: 'labels',
            imageLabelZones: [
                { id: 'roof', rect: { x: 10, y: 4, w: 80, h: 32 }, correctLabel: 'roof', altText: 'the top' },
                { id: 'door', rect: { x: 42, y: 58, w: 18, h: 38 }, correctLabel: 'door', altText: 'the middle' },
                { id: 'window', rect: { x: 68, y: 48, w: 20, h: 22 }, correctLabel: 'window', altText: 'the right' },
            ],
            imageLabelDistractors: ['garden'],
        },
        value: '{"roof":"roof"}',
    },
    dictogloss: {
        question: {
            ...base('dictogloss', 'Listen, take notes, then write the text from memory.'),
            spokenText: 'It rained all weekend, so the match was moved to Monday.',
            markingPoints: [
                { id: 'rain', accept: ['rained', 'rain'] },
                { id: 'moved', accept: ['moved', 'postponed'] },
            ],
        },
        value: '{"notes":"rain weekend\nmatch → Monday","text":"","writing":false}',
    },
    'read-aloud': {
        question: {
            ...base('read-aloud', 'Read the text aloud.'),
            readAloudPassage: 'Every morning Sam walks his dog to the park before school.',
            readAloudTimeLimit: 60,
        },
        value: '',
    },
};
