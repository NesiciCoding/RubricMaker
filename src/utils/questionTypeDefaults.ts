import { nanoid } from './nanoid';
import { defaultRatingScale } from './ratingScale';
import { READ_ALOUD_DEFAULT_SECONDS } from '../../supabase/functions/_shared/testScoring';
import type {
    CategorizeItem,
    MarkingPointSpec,
    MatchingPair,
    MatrixColumn,
    MatrixRow,
    OrderItem,
    ParadigmColumn,
    ParadigmRow,
    TestCategory,
    TestOption,
    TwoPartQuestion,
    TestQuestion,
    TestQuestionType,
} from '../types';

/** Recording cap a speaking question starts with; the question editor can lower it per item. */
export const DEFAULT_MAX_RECORDING_SECONDS = 60;

export const defaultOptions = (): TestOption[] => [
    { id: nanoid(), text: '', isCorrect: true },
    { id: nanoid(), text: '', isCorrect: false },
];

export const defaultMatchingPairs = (): MatchingPair[] => [
    { id: nanoid(), left: '', right: '' },
    { id: nanoid(), left: '', right: '' },
];

/** A reason-mode two-part item with two options per part, the first marked right. */
export const defaultTwoPart = (): TwoPartQuestion => ({
    a: { prompt: '', options: defaultOptions().slice(0, 2) },
    b: { prompt: '', mode: 'reason', options: defaultOptions().slice(0, 2) },
});

export const defaultMarkingPoints = (): MarkingPointSpec[] => [
    { id: nanoid(), accept: [] },
    { id: nanoid(), accept: [] },
];

export const defaultOrderItems = (): OrderItem[] => [
    { id: nanoid(), text: '' },
    { id: nanoid(), text: '' },
];

export const defaultCategories = (): TestCategory[] => [
    { id: nanoid(), label: '' },
    { id: nanoid(), label: '' },
];

export const defaultCategorizeItems = (categories: TestCategory[]): CategorizeItem[] => [
    /* v8 ignore next -- defaultCategories always yields at least one category */
    { id: nanoid(), text: '', categoryId: categories[0]?.id ?? '' },
    /* v8 ignore next -- defaultCategories always yields at least one category */
    { id: nanoid(), text: '', categoryId: categories[0]?.id ?? '' },
];

export const defaultMatrixColumns = (): MatrixColumn[] => [
    { id: nanoid(), text: '' },
    { id: nanoid(), text: '' },
];

export const defaultMatrixRows = (columns: MatrixColumn[]): MatrixRow[] => [
    { id: nanoid(), text: '', correctColumnId: columns[0].id },
    { id: nanoid(), text: '', correctColumnId: columns[0].id },
];

export const defaultParadigmColumns = (): ParadigmColumn[] => [
    { id: nanoid(), label: '' },
    { id: nanoid(), label: '' },
    { id: nanoid(), label: '' },
];

/** A new row gives its first form (the base word) and leaves the other columns as gaps. */
export const defaultParadigmRow = (columns: ParadigmColumn[]): ParadigmRow => ({
    id: nanoid(),
    cells: Object.fromEntries(columns.map((column, i) => [column.id, i === 0 ? { given: '' } : {}])),
});

/** A 0–100 line with one marker, so a new number-line question opens ready to edit. */
export function defaultNumberLine(): Pick<TestQuestion, 'numberLine' | 'numberLineTargets'> {
    return { numberLine: { min: 0, max: 100 }, numberLineTargets: [{ id: nanoid(), value: 50 }] };
}

/**
 * The answer shape a question of `type` needs before the teacher types anything. The type-specific
 * editors read their lists straight off the question, so a question created from the type picker
 * must arrive with the same first row/option it would get when an existing question switches type —
 * otherwise the new question opens on an empty editor and the picker's choice looks half-applied.
 */
export function questionDefaultsFor(type: TestQuestionType): Partial<TestQuestion> {
    switch (type) {
        case 'multiple-choice':
        case 'multiple-response':
            return { options: defaultOptions() };
        case 'true-false':
            return { correctBoolean: true };
        case 'matrix': {
            const matrixColumns = defaultMatrixColumns();
            return { matrixColumns, matrixRows: defaultMatrixRows(matrixColumns) };
        }
        case 'paradigm-table': {
            const paradigmColumns = defaultParadigmColumns();
            return {
                paradigmColumns,
                paradigmRows: [defaultParadigmRow(paradigmColumns), defaultParadigmRow(paradigmColumns)],
            };
        }
        case 'matching':
            return { matchingPairs: defaultMatchingPairs() };
        case 'ordering':
            return { orderItems: defaultOrderItems() };
        case 'categorize': {
            const categories = defaultCategories();
            return { categories, categorizeItems: defaultCategorizeItems(categories) };
        }
        case 'hot-text':
            return { hotTextPassage: '', hotTextCorrectIndices: [] };
        case 'marking-points':
        case 'dictogloss':
            return { markingPoints: defaultMarkingPoints() };
        case 'can-do-rating':
            return { canDoDescriptors: [], points: 0 };
        case 'rating-scale':
            return { ratingScale: defaultRatingScale(), points: 0 };
        case 'two-part':
            return { twoPart: defaultTwoPart() };
        case 'vocab-checklist':
            return { vocabChecklistItems: [] };
        case 'read-aloud':
            return { readAloudPassage: '', readAloudTimeLimit: READ_ALOUD_DEFAULT_SECONDS };
        case 'image-label':
            return { imageLabelZones: [], imageLabelMode: 'labels' };
        case 'number-line':
            return defaultNumberLine();
        case 'elicited-imitation':
            return { eiSentences: [{ id: nanoid(), text: '' }] };
        case 'rate-sample':
            return { rateSample: { criteria: [], reference: [] } };
        case 'grammaticality-judgement':
            return { gjtItems: [{ id: nanoid(), sentence: '' }] };
        case 'audio-response':
            return { maxRecordingSeconds: DEFAULT_MAX_RECORDING_SECONDS };
        default:
            return {};
    }
}
