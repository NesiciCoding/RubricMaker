/**
 * questionBankImport.ts
 * Bulk-imports Question Bank items from a JSON file. JSON only — question types are too
 * structurally varied (options, matching pairs, categories, cloze gaps, ...) to round-trip
 * through a flat CSV the way flashcards/rubrics do.
 */

import { CEFR_LEVELS, CEFR_SKILLS, QUESTION_BANK_SKILLS } from '../data/cefrDescriptors';
import { importGrammarTagList, parseGrammarIdList } from './grammarLinks';
import type {
    CefrLevel,
    CefrSkill,
    LinkedCefrDescriptor,
    LinkedStandard,
    QuestionBankItem,
    QuestionBankSkill,
    TestQuestion,
    TestQuestionType,
} from '../types';
import { nanoid } from './nanoid';
import { importParadigmTable } from './paradigmTable';
import { importMarkingMax, importMarkingPoints } from './markingPointsImport';
import { importRatingScale } from './ratingScale';
import { importCanDoDescriptors } from './canDoRating';
import { importTwoPart } from './twoPart';
import { importVocabChecklistItems, importVocabFalseAlarmLimit } from './vocabChecklist';
import { importImageLabelMode, importImageLabelZones } from './imageLabelZones';
import { importNumberLine, importNumberLineBands, importNumberLineTargets } from './numberLineImport';
import { importEiSentences } from './eiImport';
import { importDialogue } from './dialogue';
import { importRateSample } from './rateSample';
import { importGjtItems, importGjtSeconds } from './gjtImport';
import { importGapWordLimit } from './gapWordLimit';

export type ParsedQuestionBankItem = Omit<QuestionBankItem, 'id' | 'createdAt' | 'updatedAt'>;

/** A translatable warning: `key` is a questionBank.import_warn_* locale key, `params` are its i18next interpolation values. */
export interface ImportWarning {
    key: string;
    params?: Record<string, string | number>;
}

export interface QuestionBankImportResult {
    items: ParsedQuestionBankItem[];
    warnings: ImportWarning[];
}

/** Files larger than this are rejected outright — a bulk import isn't meant to carry megabytes of prompt/passage HTML. */
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
/** Caps the number of top-level bank items processed in one import, so a huge file can't freeze the tab while parsing/normalizing. */
const MAX_ITEMS = 500;

/** Shape of one question inside a question-bank JSON export — loosely typed since it's untrusted file input. */
interface RawQuestion {
    contentLanguage?: unknown;
    prompt?: string;
    type?: string;
    points?: number;
    options?: Array<{ text?: string; isCorrect?: boolean; imageUrl?: string; audioUrl?: string; spokenText?: string }>;
    maxPlays?: number;
    spokenText?: string;
    transcript?: string;
    dictationText?: string;
    keyWord?: string;
    gappedSentence?: string;
    answerWordLimit?: { min?: number; max?: number };
    combineSources?: unknown;
    translationSource?: string;
    translationSourceLanguage?: string;
    translationChunkGrammarIds?: unknown;
    chunksOrdered?: boolean;
    markingPoints?: unknown;
    markingMax?: unknown;
    canDoDescriptors?: unknown;
    ratingScale?: unknown;
    twoPart?: unknown;
    vocabChecklistItems?: unknown;
    readAloudPassage?: unknown;
    readAloudTimeLimit?: unknown;
    dictoglossNotesSeconds?: unknown;
    dictoglossSource?: unknown;
    mediationTask?: unknown;
    imageLabelZones?: unknown;
    imageLabelDistractors?: unknown;
    imageLabelMode?: unknown;
    numberLine?: unknown;
    numberLineTargets?: unknown;
    numberLineBands?: unknown;
    eiSentences?: unknown;
    dialogue?: unknown;
    rateSample?: unknown;
    gjtItems?: unknown;
    gjtSecondsPerItem?: unknown;
    gjtCorrect?: unknown;
    gapWordLimit?: unknown;
    clozeLayout?: unknown;
    vocabFalseAlarmLimit?: unknown;
    wordFormation?: boolean;
    errorPassage?: string;
    proofPassage?: string;
    penaliseFalsePicks?: boolean;
    sentenceTargets?: string[];
    builderScoring?: string;
    builderUnit?: string;
    /** Paradigm tables: columns `{ id?, label }`, rows `{ cells: { [column id or index]: { given? , accept? } } }` */
    paradigmColumns?: unknown[];
    paradigmRows?: unknown[];
    paradigmScoring?: string;
    prepSeconds?: number;
    cueBullets?: string[];
    expectedAnswer?: string;
    expectedAnswers?: string[];
    expectedNumericValue?: number;
    numericTolerance?: number;
    numericTolerancePercent?: number;
    correctBoolean?: boolean;
    matrixColumns?: Array<{ text?: string }>;
    /** `correctColumn` references a column by its 0-based index (as a string) or by text. */
    matrixRows?: Array<{ text?: string; correctColumn?: string; correctColumns?: string[] }>;
    matrixMultiSelect?: boolean;
    matrixScoring?: string;
    bankDistractors?: string[];
    bankUniqueUse?: boolean;
    matchingPairs?: Array<{ left?: string; right?: string }>;
    orderItems?: Array<{ text?: string }>;
    categories?: Array<{ label?: string }>;
    /** References a category by its 0-based index in `categories` (as a string) or by label. */
    categorizeItems?: Array<{ text?: string; categoryId?: string }>;
    hotTextPassage?: string;
    hotTextCorrectIndices?: number[];
    partialCredit?: boolean;
    ipaInput?: boolean;
    ipaTolerance?: unknown;
    linkedStandards?: Partial<LinkedStandard>[];
    linkedCefrDescriptors?: Partial<LinkedCefrDescriptor>[];
    imageUrl?: string;
    audioUrl?: string;
    hint?: string;
    linkedGrammarItemId?: string;
    linkedGrammarItemIds?: unknown;
    explanation?: string;
    maxRecordingSeconds?: number;
    /** Elo-style item rating for staircase placement tests (roadmap Phase 25.4/25.5) — see LEVEL_TO_ELO in placementStaircase.ts for the per-CEFR-level anchor this is meant to sit near. */
    eloRating?: number;
}

/** Shape of a question bank JSON export — loosely typed since it's untrusted file input. */
interface RawQuestionBankJson {
    items?: Array<{
        tags?: string[];
        kind?: string;
        cefrLevel?: string;
        cefrSkill?: string;
        /** Present when kind is absent/'question'. */
        question?: RawQuestion;
        /** Present when kind === 'section'. */
        section?: {
            title?: string;
            content?: string;
            audioUrl?: string;
            maxPlays?: number;
            spokenText?: string;
            transcript?: string;
            questions?: RawQuestion[];
        };
    }>;
}

const VALID_TYPES: TestQuestionType[] = [
    'multiple-choice',
    'multiple-response',
    'true-false',
    'short-answer',
    'open',
    'cloze',
    'cloze-dropdown',
    'cloze-bank',
    'matrix',
    'paradigm-table',
    'dictation',
    'key-word-transformation',
    'translation',
    'marking-points',
    'error-correction',
    'proofread',
    'sentence-builder',
    'matching',
    'ordering',
    'categorize',
    'hot-text',
    'numeric',
    'audio-response',
    'can-do-rating',
    'rating-scale',
    'two-part',
    'vocab-checklist',
    'read-aloud',
    'dictogloss',
    'image-label',
    'number-line',
    'elicited-imitation',
    'rate-sample',
    'grammaticality-judgement',
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function listeningFields(raw: { maxPlays?: unknown; spokenText?: unknown; transcript?: unknown }) {
    return {
        ...(typeof raw.maxPlays === 'number' && raw.maxPlays >= 1 ? { maxPlays: Math.floor(raw.maxPlays) } : {}),
        ...(typeof raw.spokenText === 'string' && raw.spokenText ? { spokenText: raw.spokenText } : {}),
        ...(typeof raw.transcript === 'string' && raw.transcript ? { transcript: raw.transcript } : {}),
    };
}

/** Parses one raw question into a full TestQuestion, or returns null (with a warning) if it's unusable. */
function parseQuestion(q: unknown, label: string, warnings: ImportWarning[]): TestQuestion | null {
    if (!isPlainObject(q) || typeof q.prompt !== 'string' || !q.prompt.trim()) {
        warnings.push({ key: 'questionBank.import_warn_missing_prompt', params: { item: label } });
        return null;
    }
    const raw = q as RawQuestion;

    const type: TestQuestionType = VALID_TYPES.includes(raw.type as TestQuestionType)
        ? (raw.type as TestQuestionType)
        : 'multiple-choice';
    if (raw.type && type !== raw.type) {
        warnings.push({ key: 'questionBank.import_warn_unknown_type', params: { item: label, type: raw.type } });
    }

    const question: TestQuestion = {
        id: nanoid(),
        prompt: raw.prompt as string,
        type,
        points: typeof raw.points === 'number' && raw.points > 0 ? raw.points : 1,
    };

    if (Array.isArray(raw.options) && raw.options.length) {
        question.options = raw.options.map((o) => ({
            id: nanoid(),
            text: o.text ?? '',
            isCorrect: !!o.isCorrect,
            ...(o.imageUrl ? { imageUrl: o.imageUrl } : {}),
            ...(o.audioUrl ? { audioUrl: o.audioUrl } : {}),
            ...(o.spokenText ? { spokenText: o.spokenText } : {}),
        }));
        if (
            (type === 'multiple-choice' || type === 'multiple-response') &&
            !question.options.some((o) => o.isCorrect)
        ) {
            warnings.push({ key: 'questionBank.import_warn_no_correct_option', params: { item: label } });
        }
    }

    if (raw.expectedAnswers?.length) question.expectedAnswers = raw.expectedAnswers;
    else if (raw.expectedAnswer) question.expectedAnswer = raw.expectedAnswer;

    if (typeof raw.expectedNumericValue === 'number') question.expectedNumericValue = raw.expectedNumericValue;
    if (typeof raw.numericTolerance === 'number') question.numericTolerance = raw.numericTolerance;
    if (typeof raw.numericTolerancePercent === 'number' && raw.numericTolerancePercent >= 0)
        question.numericTolerancePercent = raw.numericTolerancePercent;

    if (typeof raw.correctBoolean === 'boolean') question.correctBoolean = raw.correctBoolean;
    else if (type === 'true-false')
        warnings.push({ key: 'questionBank.import_warn_missing_correct_boolean', params: { item: label } });

    if (Array.isArray(raw.matchingPairs) && raw.matchingPairs.length) {
        question.matchingPairs = raw.matchingPairs.map((p) => ({
            id: nanoid(),
            left: p.left ?? '',
            right: p.right ?? '',
        }));
    }
    if (Array.isArray(raw.matrixColumns) && raw.matrixColumns.length) {
        const columnIds = raw.matrixColumns.map(() => nanoid());
        question.matrixColumns = raw.matrixColumns.map((c, ci) => ({ id: columnIds[ci], text: c.text ?? '' }));
        const byRef = new Map<string, string>();
        raw.matrixColumns.forEach((c, ci) => {
            byRef.set(String(ci), columnIds[ci]);
            if (c.text) byRef.set(c.text, columnIds[ci]);
        });
        const multi = raw.matrixMultiSelect === true;
        question.matrixRows = (raw.matrixRows ?? []).map((r) => {
            const correctColumnId = (r.correctColumn && byRef.get(r.correctColumn)) ?? '';
            if (!multi) return { id: nanoid(), text: r.text ?? '', correctColumnId };
            const refs = Array.isArray(r.correctColumns) ? r.correctColumns : r.correctColumn ? [r.correctColumn] : [];
            const ids = refs.map((ref) => byRef.get(String(ref))).filter((id): id is string => !!id);
            return {
                id: nanoid(),
                text: r.text ?? '',
                correctColumnId: correctColumnId || ids[0] || columnIds[0],
                correctColumnIds: ids,
            };
        });
        if (multi) {
            question.matrixMultiSelect = true;
            if (raw.matrixScoring === 'per-row') question.matrixScoring = 'per-row';
        }
        if (question.matrixRows.some((r) => !r.correctColumnId)) {
            warnings.push({ key: 'questionBank.import_warn_unknown_column', params: { item: label } });
        }
    }
    if (Array.isArray(raw.bankDistractors) && raw.bankDistractors.length) {
        question.bankDistractors = raw.bankDistractors.filter((d): d is string => typeof d === 'string');
    }
    if (typeof raw.bankUniqueUse === 'boolean') question.bankUniqueUse = raw.bankUniqueUse;
    if (Array.isArray(raw.orderItems) && raw.orderItems.length) {
        question.orderItems = raw.orderItems.map((o) => ({ id: nanoid(), text: o.text ?? '' }));
    }

    if (Array.isArray(raw.categories) && raw.categories.length) {
        const categoryIds = raw.categories.map(() => nanoid());
        question.categories = raw.categories.map((c, ci) => ({ id: categoryIds[ci], label: c.label ?? '' }));
        const byRef = new Map<string, string>();
        raw.categories.forEach((c, ci) => {
            byRef.set(String(ci), categoryIds[ci]);
            if (c.label) byRef.set(c.label, categoryIds[ci]);
        });
        question.categorizeItems = (raw.categorizeItems ?? []).map((ci) => ({
            id: nanoid(),
            text: ci.text ?? '',
            categoryId: (ci.categoryId && byRef.get(ci.categoryId)) ?? '',
        }));
        if (question.categorizeItems.some((ci) => !ci.categoryId)) {
            warnings.push({ key: 'questionBank.import_warn_unknown_category', params: { item: label } });
        }
    }

    if (raw.hotTextPassage) question.hotTextPassage = raw.hotTextPassage;
    if (raw.hotTextCorrectIndices?.length) question.hotTextCorrectIndices = raw.hotTextCorrectIndices;
    if (typeof raw.partialCredit === 'boolean') question.partialCredit = raw.partialCredit;
    if (type === 'short-answer' && raw.ipaInput === true) {
        question.ipaInput = true;
        const tol = raw.ipaTolerance;
        if (tol && typeof tol === 'object') {
            const t = tol as Record<string, unknown>;
            const kept: NonNullable<typeof question.ipaTolerance> = {};
            if (t.ignoreStress === true) kept.ignoreStress = true;
            if (t.ignoreLength === true) kept.ignoreLength = true;
            if (t.rhoticEquivalent === true) kept.rhoticEquivalent = true;
            if (Object.keys(kept).length) question.ipaTolerance = kept;
        }
    }

    if (Array.isArray(raw.linkedStandards) && raw.linkedStandards.length) {
        question.linkedStandards = raw.linkedStandards.map((s) => ({
            guid: s.guid ?? '',
            description: s.description ?? '',
            standardSetTitle: s.standardSetTitle ?? '',
            jurisdictionTitle: s.jurisdictionTitle ?? '',
            statementNotation: s.statementNotation,
            ancestorIds: s.ancestorIds,
            depth: s.depth,
        }));
    }
    if (Array.isArray(raw.linkedCefrDescriptors) && raw.linkedCefrDescriptors.length) {
        const descriptors: LinkedCefrDescriptor[] = [];
        raw.linkedCefrDescriptors.forEach((d) => {
            const level = d.level as CefrLevel | undefined;
            const skill = d.skill as CefrSkill | undefined;
            if ((level && !CEFR_LEVELS.includes(level)) || (skill && !CEFR_SKILLS.includes(skill))) {
                warnings.push({ key: 'questionBank.import_warn_invalid_descriptor', params: { item: label } });
                return;
            }
            descriptors.push({
                descriptorId: d.descriptorId ?? '',
                level: level ?? 'A1',
                skill: skill ?? 'reading',
                descriptionEn: d.descriptionEn ?? '',
                descriptionNl: d.descriptionNl ?? '',
            });
        });
        if (descriptors.length) question.linkedCefrDescriptors = descriptors;
    }

    if (raw.imageUrl) question.imageUrl = raw.imageUrl;
    if (raw.audioUrl) question.audioUrl = raw.audioUrl;
    if (raw.hint) question.hint = raw.hint;
    {
        const multi = parseGrammarIdList(raw.linkedGrammarItemIds ?? raw.linkedGrammarItemId);
        if (multi.length > 0) {
            question.linkedGrammarItemIds = multi;
            question.linkedGrammarItemId = multi[0];
        }
    }
    if (raw.explanation) question.explanation = raw.explanation;
    if (typeof raw.maxRecordingSeconds === 'number') question.maxRecordingSeconds = raw.maxRecordingSeconds;
    Object.assign(question, listeningFields(raw));
    if (typeof raw.dictationText === 'string') question.dictationText = raw.dictationText;
    if (typeof raw.keyWord === 'string' && raw.keyWord) question.keyWord = raw.keyWord;
    if (typeof raw.gappedSentence === 'string' && raw.gappedSentence) question.gappedSentence = raw.gappedSentence;
    if (raw.type === 'key-word-transformation' && Array.isArray(raw.combineSources))
        question.combineSources = raw.combineSources.filter((source): source is string => typeof source === 'string');
    if (typeof raw.translationSource === 'string' && raw.translationSource)
        question.translationSource = raw.translationSource;
    if (typeof raw.translationSourceLanguage === 'string' && raw.translationSourceLanguage)
        question.translationSourceLanguage = raw.translationSourceLanguage;
    const chunkTags = importGrammarTagList(raw.translationChunkGrammarIds);
    if (chunkTags) question.translationChunkGrammarIds = chunkTags;
    if (raw.chunksOrdered === false) question.chunksOrdered = false;
    const markingPoints = importMarkingPoints(raw.markingPoints);
    if (markingPoints) question.markingPoints = markingPoints;
    const markingMax = importMarkingMax(raw.markingMax);
    if (markingMax !== undefined) question.markingMax = markingMax;
    const canDoDescriptors = importCanDoDescriptors(raw.canDoDescriptors);
    if (canDoDescriptors) question.canDoDescriptors = canDoDescriptors;
    const twoPart = importTwoPart(raw.twoPart);
    if (twoPart) question.twoPart = twoPart;
    const vocabItems = importVocabChecklistItems(raw.vocabChecklistItems);
    if (vocabItems) question.vocabChecklistItems = vocabItems;
    const vocabLimit = importVocabFalseAlarmLimit(raw.vocabFalseAlarmLimit);
    if (vocabLimit !== undefined) question.vocabFalseAlarmLimit = vocabLimit;
    if (typeof raw.contentLanguage === 'string' && raw.contentLanguage) question.contentLanguage = raw.contentLanguage;
    if (typeof raw.readAloudPassage === 'string' && raw.readAloudPassage.trim())
        question.readAloudPassage = raw.readAloudPassage;
    if (typeof raw.readAloudTimeLimit === 'number' && raw.readAloudTimeLimit > 0)
        question.readAloudTimeLimit = raw.readAloudTimeLimit;
    if (typeof raw.dictoglossNotesSeconds === 'number' && raw.dictoglossNotesSeconds > 0)
        question.dictoglossNotesSeconds = Math.round(raw.dictoglossNotesSeconds);
    if (raw.dictoglossSource === 'text') question.dictoglossSource = 'text';
    if (typeof raw.mediationTask === 'string' && raw.mediationTask.trim()) question.mediationTask = raw.mediationTask;
    const imageLabelZones = importImageLabelZones(raw.imageLabelZones);
    if (imageLabelZones) question.imageLabelZones = imageLabelZones;
    if (Array.isArray(raw.imageLabelDistractors)) {
        const distractors = raw.imageLabelDistractors.filter((d): d is string => typeof d === 'string' && !!d.trim());
        if (distractors.length > 0) question.imageLabelDistractors = distractors;
    }
    const imageLabelMode = importImageLabelMode(raw.imageLabelMode);
    if (imageLabelMode) question.imageLabelMode = imageLabelMode;
    const numberLine = importNumberLine(raw.numberLine);
    if (numberLine) question.numberLine = numberLine;
    const numberLineTargets = importNumberLineTargets(raw.numberLineTargets);
    if (numberLineTargets) question.numberLineTargets = numberLineTargets;
    const lineBands = importNumberLineBands(raw.numberLineBands);
    if (lineBands) question.numberLineBands = lineBands;
    const eiSentences = importEiSentences(raw.eiSentences);
    if (eiSentences) question.eiSentences = eiSentences;
    if (question.type === 'multiple-choice' || question.type === 'open') {
        const dialogue = importDialogue(raw.dialogue);
        if (dialogue) question.dialogue = dialogue;
    }
    const rateSample = importRateSample(raw.rateSample);
    if (rateSample) question.rateSample = rateSample;
    const gjtItems = importGjtItems(raw.gjtItems);
    if (gjtItems) question.gjtItems = gjtItems;
    const gjtSeconds = importGjtSeconds(raw.gjtSecondsPerItem);
    if (gjtSeconds !== undefined) question.gjtSecondsPerItem = gjtSeconds;
    if (raw.gjtCorrect === true) question.gjtCorrect = true;
    const gapWordLimit = importGapWordLimit(raw.gapWordLimit);
    if (gapWordLimit) question.gapWordLimit = gapWordLimit;
    if (raw.clozeLayout === 'notes' || raw.clozeLayout === 'table') question.clozeLayout = raw.clozeLayout;
    if (question.type === 'rating-scale') {
        const ratingScale = importRatingScale(raw.ratingScale);
        if (ratingScale) question.ratingScale = ratingScale;
    }
    if (question.type === 'can-do-rating' || question.type === 'rating-scale') question.points = 0;
    if (
        typeof raw.answerWordLimit?.min === 'number' &&
        typeof raw.answerWordLimit.max === 'number' &&
        raw.answerWordLimit.min >= 1 &&
        raw.answerWordLimit.max >= raw.answerWordLimit.min
    ) {
        question.answerWordLimit = { min: raw.answerWordLimit.min, max: raw.answerWordLimit.max };
    }
    if (raw.wordFormation === true) question.wordFormation = true;
    if (typeof raw.errorPassage === 'string' && raw.errorPassage) question.errorPassage = raw.errorPassage;
    if (typeof raw.proofPassage === 'string' && raw.proofPassage) question.proofPassage = raw.proofPassage;
    if (raw.penaliseFalsePicks === true) question.penaliseFalsePicks = true;
    if (Array.isArray(raw.sentenceTargets)) {
        const targets = raw.sentenceTargets.filter((t): t is string => typeof t === 'string' && !!t.trim());
        if (targets.length) question.sentenceTargets = targets;
    }
    if (raw.builderScoring === 'longest-run' || raw.builderScoring === 'all-or-nothing') {
        question.builderScoring = raw.builderScoring;
    }
    if (raw.builderUnit === 'letter' || raw.builderUnit === 'syllable') question.builderUnit = raw.builderUnit;
    const paradigm = importParadigmTable(raw.paradigmColumns, raw.paradigmRows);
    if (paradigm) {
        question.paradigmColumns = paradigm.columns;
        question.paradigmRows = paradigm.rows;
    }
    if (raw.paradigmScoring === 'per-row') question.paradigmScoring = 'per-row';
    if (typeof raw.prepSeconds === 'number' && raw.prepSeconds > 0) question.prepSeconds = raw.prepSeconds;
    if (Array.isArray(raw.cueBullets))
        question.cueBullets = raw.cueBullets.filter((b): b is string => typeof b === 'string');
    if (typeof raw.eloRating === 'number' && Number.isFinite(raw.eloRating)) question.eloRating = raw.eloRating;

    return question;
}

function parseCefrLevel(raw: string | undefined, label: string, warnings: ImportWarning[]): CefrLevel | undefined {
    if (!raw) return undefined;
    if (CEFR_LEVELS.includes(raw as CefrLevel)) return raw as CefrLevel;
    warnings.push({ key: 'questionBank.import_warn_unknown_cefr_level', params: { item: label, level: raw } });
    return undefined;
}

function parseCefrSkill(
    raw: string | undefined,
    label: string,
    warnings: ImportWarning[]
): QuestionBankSkill | undefined {
    if (!raw) return undefined;
    if (QUESTION_BANK_SKILLS.includes(raw as QuestionBankSkill)) return raw as QuestionBankSkill;
    warnings.push({ key: 'questionBank.import_warn_unknown_cefr_skill', params: { item: label, skill: raw } });
    return undefined;
}

export function parseQuestionBankJson(text: string): QuestionBankImportResult {
    const warnings: ImportWarning[] = [];
    let data: RawQuestionBankJson;
    try {
        data = JSON.parse(text);
    } catch (err) {
        return {
            items: [],
            warnings: [
                {
                    key: 'questionBank.import_warn_parse_failed',
                    /* v8 ignore next -- JSON.parse only ever throws Error instances (e.g. SyntaxError) */
                    params: { message: err instanceof Error ? err.message : String(err) },
                },
            ],
        };
    }
    if (!isPlainObject(data) || !Array.isArray(data.items)) {
        return { items: [], warnings: [{ key: 'questionBank.import_warn_invalid_format' }] };
    }

    const rawItems = data.items;
    const truncated = rawItems.length > MAX_ITEMS;
    const itemsToProcess = truncated ? rawItems.slice(0, MAX_ITEMS) : rawItems;
    if (truncated) {
        warnings.push({
            key: 'questionBank.import_warn_too_many_items',
            params: { max: MAX_ITEMS, dropped: rawItems.length - MAX_ITEMS },
        });
    }

    const parsed: ParsedQuestionBankItem[] = [];

    itemsToProcess.forEach((raw, i) => {
        const label = `Item ${i + 1}`;
        if (!isPlainObject(raw)) {
            warnings.push({ key: 'questionBank.import_warn_malformed_item', params: { item: label } });
            return;
        }
        const tags = Array.isArray(raw.tags) ? raw.tags.filter((t): t is string => typeof t === 'string') : [];
        const cefrLevel = parseCefrLevel(raw.cefrLevel as string | undefined, label, warnings);
        const cefrSkill = parseCefrSkill(raw.cefrSkill as string | undefined, label, warnings);

        if (raw.kind === 'section') {
            const section = raw.section;
            if (!isPlainObject(section) || typeof section.title !== 'string' || !section.title.trim()) {
                warnings.push({ key: 'questionBank.import_warn_missing_title', params: { item: label } });
                return;
            }
            const rawQuestions = Array.isArray(section.questions) ? section.questions : [];
            const questions = rawQuestions
                .map((rq, qi) => parseQuestion(rq, `${label} question ${qi + 1}`, warnings))
                .filter((q): q is TestQuestion => q !== null);
            if (questions.length === 0) {
                warnings.push({
                    key: 'questionBank.import_warn_no_valid_questions',
                    params: { item: label, title: section.title },
                });
                return;
            }
            parsed.push({
                kind: 'section',
                cefrLevel,
                cefrSkill,
                section: {
                    title: section.title,
                    content: section.content as string | undefined,
                    audioUrl: section.audioUrl as string | undefined,
                    ...listeningFields(section),
                    questions,
                },
                tags,
            });
            return;
        }

        const question = parseQuestion(raw.question, label, warnings);
        if (!question) return;
        parsed.push({ question, cefrLevel, cefrSkill, tags });
    });

    return { items: parsed, warnings };
}

/** Serializes the bank to the same `{ items: [...] }` shape `parseQuestionBankJson` reads, for a lossless export/import round-trip. */
export function exportQuestionBankJson(items: QuestionBankItem[]): string {
    const exportItems: ParsedQuestionBankItem[] = items.map(
        ({ id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest }) => rest
    );
    return JSON.stringify({ items: exportItems }, null, 2);
}

export async function parseQuestionBankFile(file: File): Promise<QuestionBankImportResult> {
    const ext = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase();
    if (ext !== 'json') {
        return {
            items: [],
            warnings: [{ key: 'questionBank.import_warn_unsupported_file_type', params: { ext } }],
        };
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
        return {
            items: [],
            warnings: [
                {
                    key: 'questionBank.import_warn_file_too_large',
                    params: {
                        sizeMb: Math.round((file.size / (1024 * 1024)) * 10) / 10,
                        maxMb: MAX_FILE_SIZE_BYTES / (1024 * 1024),
                    },
                },
            ],
        };
    }
    return parseQuestionBankJson(await file.text());
}
