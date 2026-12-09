import type { LinkedFrameworkDescriptor, TestQuestion, TestQuestionType } from '../types';
import { grammarItemToFrameworkDescriptor } from '../data/grammarStandards';
import { getQuestionGrammarIds, withGrammarIds } from './grammarLinks';
import { READ_ALOUD_DEFAULT_SECONDS } from '../../supabase/functions/_shared/testScoring';
import { defaultRatingScale } from './ratingScale';
import {
    DEFAULT_MAX_RECORDING_SECONDS,
    defaultCategorizeItems,
    defaultCategories,
    defaultMarkingPoints,
    defaultNumberLine,
    defaultMatchingPairs,
    defaultMatrixColumns,
    defaultMatrixRows,
    defaultOptions,
    defaultTwoPart,
    defaultOrderItems,
    defaultParadigmColumns,
    defaultParadigmRow,
    questionDefaultsFor,
} from './questionTypeDefaults';

type OptionalKeys<T> = { [K in keyof T]-?: undefined extends T[K] ? K : never }[keyof T];

/** Every field a question can carry as answer content (everything optional on `TestQuestion`). */
export type QuestionPayloadField = OptionalKeys<TestQuestion>;

/**
 * Answer content grouped by the type that owns it. A field listed by two types (e.g. `options` for
 * multiple-choice and multiple-response) survives a change between them; everything else the
 * previous type owned is removed. Links, media, points and prompt text are deliberately absent:
 * they belong to the question, not to its answer format, so they always survive.
 */
const PAYLOAD = {
    options: ['options', 'shuffleOptions', 'pinLastOption'],
    boolean: ['correctBoolean', 'trueLabel', 'falseLabel'],
    typedAnswer: ['expectedAnswer', 'expectedAnswers', 'answerTolerance'],
    ipa: ['ipaInput', 'ipaTolerance'],
    numeric: ['expectedNumericValue', 'numericTolerance', 'numericTolerancePercent', 'numericUnit'],
    matrix: ['matrixColumns', 'matrixRows', 'matrixMultiSelect', 'matrixScoring'],
    paradigm: ['paradigmColumns', 'paradigmRows', 'paradigmScoring', 'answerTolerance'],
    cloze: ['clozeIntro', 'gapWeights', 'wordFormation'],
    clozeOpen: ['gapWordLimit', 'clozeLayout'],
    clozeBank: ['bankDistractors', 'bankUniqueUse'],
    matching: ['matchingPairs', 'matchingDistractors'],
    ordering: ['orderItems'],
    categorize: ['categories', 'categorizeItems'],
    hotText: ['hotTextPassage', 'hotTextCorrectIndices'],
    errorCorrection: ['errorPassage', 'penaliseFalsePicks'],
    proofread: ['proofPassage', 'penaliseFalsePicks', 'answerTolerance'],
    sentenceBuilder: ['sentenceTargets', 'sentenceTiles', 'builderScoring', 'builderUnit'],
    keyWord: ['keyWord', 'gappedSentence', 'answerWordLimit', 'combineSources'],
    translation: ['translationSource', 'translationSourceLanguage', 'chunksOrdered', 'translationChunkGrammarIds'],
    markingPoints: ['markingPoints', 'markingMax', 'answerTolerance'],
    canDo: ['canDoDescriptors'],
    ratingScale: ['ratingScale'],
    twoPart: ['twoPart'],
    vocabChecklist: ['vocabChecklistItems', 'vocabFalseAlarmLimit'],
    readAloud: ['readAloudPassage', 'readAloudTimeLimit', 'prepSeconds'],
    dictogloss: [
        'markingPoints',
        'markingMax',
        'answerTolerance',
        'dictoglossNotesSeconds',
        'dictoglossSource',
        'mediationTask',
    ],
    imageLabel: ['imageLabelZones', 'imageLabelDistractors', 'imageLabelMode', 'imageLabelLabels'],
    numberLine: ['numberLine', 'numberLineTargets', 'numberLineBands'],
    elicitedImitation: ['eiSentences'],
    rateSample: ['rateSample'],
    gjt: ['gjtItems', 'gjtSecondsPerItem', 'gjtCorrect', 'answerTolerance'],
    dictation: ['dictationText'],
    dialogue: ['dialogue'],
    audioResponse: ['maxRecordingSeconds', 'prepSeconds', 'cueBullets'],
} satisfies Record<string, QuestionPayloadField[]>;

const OWNED: Record<TestQuestionType, QuestionPayloadField[]> = {
    'multiple-choice': [...PAYLOAD.options, ...PAYLOAD.dialogue],
    'multiple-response': PAYLOAD.options,
    'true-false': PAYLOAD.boolean,
    'short-answer': [...PAYLOAD.typedAnswer, ...PAYLOAD.ipa],
    open: PAYLOAD.dialogue,
    cloze: [...PAYLOAD.typedAnswer, ...PAYLOAD.cloze, ...PAYLOAD.clozeOpen],
    'cloze-dropdown': [...PAYLOAD.typedAnswer, ...PAYLOAD.cloze],
    'cloze-bank': [...PAYLOAD.typedAnswer, ...PAYLOAD.cloze, ...PAYLOAD.clozeBank],
    matrix: PAYLOAD.matrix,
    'paradigm-table': PAYLOAD.paradigm,
    dictation: [...PAYLOAD.typedAnswer, ...PAYLOAD.dictation],
    'key-word-transformation': [...PAYLOAD.typedAnswer, ...PAYLOAD.keyWord],
    translation: [...PAYLOAD.typedAnswer, ...PAYLOAD.translation],
    'marking-points': PAYLOAD.markingPoints,
    'can-do-rating': PAYLOAD.canDo,
    'rating-scale': PAYLOAD.ratingScale,
    'two-part': PAYLOAD.twoPart,
    'vocab-checklist': PAYLOAD.vocabChecklist,
    'read-aloud': PAYLOAD.readAloud,
    dictogloss: PAYLOAD.dictogloss,
    'image-label': PAYLOAD.imageLabel,
    'number-line': PAYLOAD.numberLine,
    'elicited-imitation': PAYLOAD.elicitedImitation,
    'rate-sample': PAYLOAD.rateSample,
    'grammaticality-judgement': PAYLOAD.gjt,
    'error-correction': PAYLOAD.errorCorrection,
    proofread: PAYLOAD.proofread,
    'sentence-builder': PAYLOAD.sentenceBuilder,
    matching: PAYLOAD.matching,
    ordering: PAYLOAD.ordering,
    categorize: PAYLOAD.categorize,
    'hot-text': PAYLOAD.hotText,
    numeric: PAYLOAD.numeric,
    'audio-response': PAYLOAD.audioResponse,
};

/**
 * Types whose grammar chips are meaningful. Elsewhere they would be matched by the recommendation
 * engine against a question that cannot drill them, so the chips and their derived ids are cleared.
 */
const GRAMMAR_LINK_TYPES: TestQuestionType[] = [
    'cloze',
    'cloze-dropdown',
    'cloze-bank',
    'matrix',
    'paradigm-table',
    'translation',
    'key-word-transformation',
    'hot-text',
    'matching',
];

export interface QuestionTypeConversion {
    question: TestQuestion;
    /**
     * Fields that held authored content and the new type cannot use. Empty when nothing is lost;
     * a caller that changes a question in place can offer a confirmation when it is not.
     */
    dropped: QuestionPayloadField[];
}

/**
 * Converts one question to another type: the target type gets the first option/row/pair it needs to
 * render, and payloads that belong to the type being left are removed so they cannot leak into
 * exports, imports or a later conversion. Grammar chips follow the same rule.
 */
export function convertQuestionType(question: TestQuestion, type: TestQuestionType): QuestionTypeConversion {
    if (type === question.type) return { question, dropped: [] };

    const keep = new Set(OWNED[type]);
    const leaving = OWNED[question.type].filter((field) => !keep.has(field));
    const dropped = leaving.filter((field) => hasAuthoredContent(question[field]));

    const next: TestQuestion = { ...hydrate(question, type), type };
    for (const field of leaving) delete next[field];

    // Chips found only through the legacy id fields have to become descriptors first: `withGrammarIds`
    // derives the output ids from whatever it is handed, so an unmigrated legacy tag would be dropped
    // even when the new type supports grammar links.
    const descriptors = withLegacyGrammarDescriptors(question);
    const keptDescriptors = GRAMMAR_LINK_TYPES.includes(type)
        ? descriptors
        : descriptors.filter((descriptor) => descriptor.framework !== 'grammar');

    return { question: descriptors.length > 0 ? withGrammarIds(next, keptDescriptors) : next, dropped };
}

/** The question's framework chips, with any grammar id that only exists on the legacy fields added back. */
function withLegacyGrammarDescriptors(question: TestQuestion): LinkedFrameworkDescriptor[] {
    const descriptors = question.frameworkDescriptors ?? [];
    const known = new Set(
        descriptors.filter((descriptor) => descriptor.framework === 'grammar').map((d) => d.descriptorId)
    );
    const missing = getQuestionGrammarIds(question).filter((id) => !known.has(id));
    const restored = missing.flatMap((id) => {
        const descriptor = grammarItemToFrameworkDescriptor(id);
        return descriptor ? [descriptor] : [];
    });
    return restored.length > 0 ? [...descriptors, ...restored] : descriptors;
}

/** Adds the answer shape a type needs to open on, without touching content the question already has. */
function hydrate(question: TestQuestion, type: TestQuestionType): TestQuestion {
    switch (type) {
        case 'multiple-choice': {
            const options = question.options?.length ? question.options : defaultOptions();
            const firstCorrect = options.findIndex((option) => option.isCorrect);
            return {
                ...question,
                options: options.map((option, index) => ({ ...option, isCorrect: index === firstCorrect })),
            };
        }
        case 'multiple-response':
            return { ...question, options: question.options?.length ? question.options : defaultOptions() };
        case 'true-false':
            return { ...question, correctBoolean: question.correctBoolean ?? true };
        case 'matrix': {
            const matrixColumns = question.matrixColumns?.length ? question.matrixColumns : defaultMatrixColumns();
            return {
                ...question,
                matrixColumns,
                matrixRows: question.matrixRows?.length ? question.matrixRows : defaultMatrixRows(matrixColumns),
            };
        }
        case 'paradigm-table': {
            const paradigmColumns = question.paradigmColumns?.length
                ? question.paradigmColumns
                : defaultParadigmColumns();
            return {
                ...question,
                paradigmColumns,
                paradigmRows: question.paradigmRows?.length
                    ? question.paradigmRows
                    : [defaultParadigmRow(paradigmColumns), defaultParadigmRow(paradigmColumns)],
            };
        }
        case 'matching':
            return {
                ...question,
                matchingPairs: question.matchingPairs?.length ? question.matchingPairs : defaultMatchingPairs(),
            };
        case 'ordering':
            return { ...question, orderItems: question.orderItems?.length ? question.orderItems : defaultOrderItems() };
        case 'categorize': {
            const categories = question.categories?.length ? question.categories : defaultCategories();
            return {
                ...question,
                categories,
                categorizeItems: question.categorizeItems?.length
                    ? question.categorizeItems
                    : defaultCategorizeItems(categories),
            };
        }
        case 'hot-text':
            return {
                ...question,
                hotTextPassage: question.hotTextPassage ?? '',
                hotTextCorrectIndices: question.hotTextCorrectIndices ?? [],
            };
        case 'can-do-rating':
            // A self-rating never carries points.
            return { ...question, points: 0, canDoDescriptors: question.canDoDescriptors ?? [] };
        case 'rating-scale':
            return { ...question, points: 0, ratingScale: question.ratingScale ?? defaultRatingScale() };
        case 'two-part':
            return { ...question, twoPart: question.twoPart ?? defaultTwoPart() };
        case 'vocab-checklist':
            return { ...question, vocabChecklistItems: question.vocabChecklistItems ?? [] };
        case 'read-aloud':
            return {
                ...question,
                readAloudPassage: question.readAloudPassage ?? '',
                readAloudTimeLimit: question.readAloudTimeLimit ?? READ_ALOUD_DEFAULT_SECONDS,
            };
        case 'marking-points':
        case 'dictogloss':
            return {
                ...question,
                markingPoints: question.markingPoints?.length ? question.markingPoints : defaultMarkingPoints(),
            };
        case 'grammaticality-judgement':
            return {
                ...question,
                gjtItems: question.gjtItems?.length ? question.gjtItems : questionDefaultsFor(type).gjtItems,
            };
        case 'number-line':
            return question.numberLine && question.numberLineTargets?.length
                ? question
                : { ...question, ...defaultNumberLine() };
        case 'image-label':
            return {
                ...question,
                imageLabelZones: question.imageLabelZones ?? [],
                imageLabelMode: question.imageLabelMode ?? 'labels',
            };
        case 'elicited-imitation':
            return {
                ...question,
                eiSentences: question.eiSentences?.length
                    ? question.eiSentences
                    : questionDefaultsFor(type).eiSentences,
            };
        case 'rate-sample':
            return { ...question, rateSample: question.rateSample ?? { criteria: [], reference: [] } };
        case 'audio-response':
            return { ...question, maxRecordingSeconds: question.maxRecordingSeconds ?? DEFAULT_MAX_RECORDING_SECONDS };
        default:
            return question;
    }
}

function hasAuthoredContent(value: unknown): boolean {
    if (value === undefined || value === null) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length > 0;
    return true;
}
