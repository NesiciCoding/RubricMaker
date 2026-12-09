/**
 * Format-agnostic content/geometry helpers shared by the HTML/PDF and DOCX exam-document
 * exporters (booklet, attachment, answer sheet, grading sheet). Kept separate from rendering so
 * a future scan-ingestion step can consume `answerSheetGeometry`/`fiducialMarkers` directly
 * instead of reverse-engineering positions from a rendered PDF.
 */
import { sampleHtmlToText } from './rateSample';
import type { NumberLineScale, Test, TestQuestion, TestSection } from '../types';
import {
    imageLabelChoices,
    matrixRowKey,
    paradigmGaps,
    parseErrorPassage,
    parseProofPassage,
    sentenceBuilderTiles,
    activeGapWordLimit,
    KEY_WORD_DEFAULT_LIMIT,
    isSentenceCombining,
    keyWordLimit,
} from '../../supabase/functions/_shared/testScoring';
import { gapCorrectAnswers, renderClozeSegments, parseHotTextFragments } from './clozeParse';
import { stripHtmlKeepLineBreaks, stripHtmlTags } from './exportDataPrep';
import { seededShuffle } from './seededShuffle';
import { ratingAnchor } from './ratingScale';
import { formatCorrectAnswer } from './testAnswerText';
import type { DocxStyleTemplateOverrides } from './docxExport';

export interface NumberedQuestion {
    question: TestQuestion;
    /** 1-based, continuous across the whole test — matches CITO's running question numbering. */
    number: number;
}

export interface ExamSectionGroup {
    /** null = questions with no section (or a stale/removed sectionId), grouped first — same order as the test builder. */
    section: TestSection | null;
    questions: NumberedQuestion[];
}

/** Groups a test's questions by section in section-declaration order, numbering continuously — the CITO "Tekst 1 / Tekst 2" layout. */
export function groupQuestionsBySection(test: Test): ExamSectionGroup[] {
    const sections = test.sections ?? [];
    const groups: ExamSectionGroup[] = [];
    let counter = 0;
    const numbered = (questions: TestQuestion[]): NumberedQuestion[] =>
        questions.map((question) => ({ question, number: ++counter }));

    const sectionIds = new Set(sections.map((s) => s.id));
    const ungrouped = test.questions.filter((q) => !q.sectionId || !sectionIds.has(q.sectionId));
    if (ungrouped.length > 0) groups.push({ section: null, questions: numbered(ungrouped) });
    for (const section of sections) {
        groups.push({ section, questions: numbered(test.questions.filter((q) => q.sectionId === section.id)) });
    }
    return groups;
}

export function optionLetter(index: number): string {
    return String.fromCharCode(65 + index);
}

/** Number of independently-gradable sub-items in a multi-part question, or null when the type has none (single-shot scoring). */
export function subItemCount(question: TestQuestion): number | null {
    switch (question.type) {
        case 'matching':
            return question.matchingPairs?.length || null;
        case 'ordering':
            return question.orderItems?.length || null;
        case 'categorize':
            return question.categorizeItems?.length || null;
        case 'matrix':
            return question.matrixRows?.length || null;
        case 'error-correction':
            return errorBookletParts(question).filter((p) => p.number).length || null;
        case 'cloze':
        case 'cloze-dropdown':
        case 'cloze-bank':
            return renderClozeSegments(question.prompt).filter((s) => s.type === 'gap').length || null;
        case 'hot-text':
            return question.hotTextCorrectIndices?.length || null;
        case 'paradigm-table':
            return paradigmGaps(question).length || null;
        case 'image-label':
            return question.imageLabelZones?.length || null;
        case 'number-line':
            return question.numberLineTargets?.length || null;
        case 'rate-sample':
            return question.rateSample?.criteria.length || null;
        case 'grammaticality-judgement':
            return gjtBookletSentences(question).length || null;
        default:
            return null;
    }
}

export interface PartialCreditRow {
    /** Number of sub-items correct. */
    correct: number;
    points: number;
}

/**
 * Best-effort partial-credit ladder for multi-part questions, derived as `maxPoints - misses`
 * (floored at 0), shown for correct counts from all-correct down to a bare majority — the same
 * shape as CITO's own "indien X goed -> Y punten" tables. This is a heuristic, not a stored
 * answer-key ladder (RubricMaker only models a `partialCredit` boolean, not per-step scores), so
 * it may not match a hand-authored CITO ladder exactly.
 */
export function partialCreditLadder(question: TestQuestion): PartialCreditRow[] | null {
    if (question.partialCredit === false || question.type === 'rate-sample') return null;
    const n = subItemCount(question);
    if (!n || n <= 1 || question.points <= 1) return null;
    if (question.type === 'grammaticality-judgement' && question.gjtCorrect) return null;
    const half = Math.ceil(n / 2);
    const proportional = question.type === 'grammaticality-judgement';
    const ladder: PartialCreditRow[] = [];
    for (let correct = n; correct >= half; correct--) {
        ladder.push({
            correct,
            points: proportional
                ? Math.round(((question.points * correct) / n) * 100) / 100
                : Math.max(0, question.points - (n - correct)),
        });
    }
    return ladder;
}

export interface HotTextMirrorPart {
    text: string;
    /** Present for a selectable fragment; its 1-based display number (matches hotTextCorrectIndices + 1). */
    number?: number;
}

/** Passage broken into text/fragment parts with each fragment's display number — students answer with these numbers on paper. */
export function hotTextMirrorParts(question: TestQuestion): HotTextMirrorPart[] {
    return parseHotTextFragments(stripHtmlTags(question.hotTextPassage ?? '')).map((s) =>
        s.type === 'fragment' ? { text: s.text, number: s.index + 1 } : { text: s.text }
    );
}

export interface ErrorBookletPart {
    text: string;
    /** Present for a selectable fragment; 1-based. The corrections are never printed in the booklet. */
    number?: number;
}

/** Error-correction passage as text/fragment parts with each fragment numbered; the key stays out of the booklet. */
export function errorBookletParts(question: TestQuestion): ErrorBookletPart[] {
    return parseErrorPassage(question.errorPassage ?? '').map((s) =>
        s.type === 'fragment' ? { text: s.text, number: s.index + 1 } : { text: s.text }
    );
}

/** The proofreading passage as printed: plain text, with neither the errors nor the key in it. */
export function proofreadBookletText(question: TestQuestion): string {
    return parseProofPassage(question.proofPassage ?? '').text;
}

/** Sentence-builder word tiles, lettered, for the booklet. */
export function builderBookletTiles(question: TestQuestion): { letter: string; text: string }[] {
    return sentenceBuilderTiles(question).map((text, i) => ({ letter: optionLetter(i), text }));
}

/** Correct fragments by number, each followed by its text: "3 (was built), 7 (still serves)". */
function hotTextKey(question: TestQuestion): string {
    const correct = new Set(question.hotTextCorrectIndices ?? []);
    return hotTextMirrorParts(question)
        .flatMap((p) => (p.number !== undefined && correct.has(p.number - 1) ? [`${p.number} (${p.text})`] : []))
        .join(', ');
}

export interface ImageLabelBookletData {
    /** The zones in numbered order, placed in percent of the image. */
    zones: { number: number; rect: { x: number; y: number; w: number; h: number }; altText?: string }[];
    /** Labels mode: the lettered labels to choose from; empty in hotspot mode. */
    labels: { letter: string; text: string }[];
}

/** An image-labelling item on paper: numbered markers on the image and, for labels, a lettered list to write from. */
export function imageLabelBookletData(question: TestQuestion): ImageLabelBookletData {
    const hotspot = question.imageLabelMode === 'hotspot';
    return {
        zones: (question.imageLabelZones ?? []).map((zone, i) => ({
            number: i + 1,
            rect: zone.rect,
            ...(zone.altText?.trim() ? { altText: zone.altText.trim() } : {}),
        })),
        labels: hotspot ? [] : imageLabelChoices(question).map((text, i) => ({ letter: optionLetter(i), text })),
    };
}

/** The markers to place, numbered as the student writes them on the line. */
export function numberLineBookletMarkers(question: TestQuestion): { number: number; label: string }[] {
    return (question.numberLineTargets ?? []).map((target, index) => ({
        number: index + 1,
        label: target.label?.trim() ?? '',
    }));
}

function imageLabelKey(question: TestQuestion): string {
    const zones = question.imageLabelZones ?? [];
    if (question.imageLabelMode === 'hotspot') {
        return zones.flatMap((zone, i) => (zone.isTarget ? [String(i + 1)] : [])).join(', ');
    }
    const norm = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
    const letterByLabel = new Map(
        imageLabelBookletData(question).labels.map((label) => [norm(label.text), label.letter])
    );
    return partsKey(
        zones.map((zone) => {
            const text = zone.correctLabel?.trim() ?? '';
            const letter = letterByLabel.get(norm(text));
            return letter ? letterWithText(letter, text) : '?';
        })
    );
}

/** A multi-part key the way the answer sheet numbers its parts: "1 → C (since) · 2 → does / did". */
function partsKey(answers: string[]): string {
    return answers.map((answer, i) => `${i + 1} → ${answer}`).join(' · ');
}

/** "C (since)": a letter answer with the word it stands for, so the key reads without the booklet. */
const letterWithText = (letter: string, text: string) => `${letter} (${text})`;

function errorCorrectionKey(question: TestQuestion): string {
    return partsKey(
        parseErrorPassage(question.errorPassage ?? '').flatMap((s) =>
            s.type === 'fragment' ? [s.corrections.join(' / ') || '✓'] : []
        )
    );
}

function clozeKey(question: TestQuestion): string {
    return partsKey(
        renderClozeSegments(stripHtmlKeepLineBreaks(question.prompt)).flatMap((s) =>
            s.type === 'gap' ? [gapCorrectAnswers(s.gap, false).join(' / ')] : []
        )
    );
}

/** One cell of a printed paradigm table: given text, or the numbered blank the student fills in. */
export type ParadigmBookletCell = { text: string } | { number: number };

/** A paradigm table as printed: column headings and, per row, each cell given or numbered in reading order. */
export function paradigmBookletData(question: TestQuestion): { columns: string[]; rows: ParadigmBookletCell[][] } {
    const columns = question.paradigmColumns ?? [];
    let number = 0;
    return {
        columns: columns.map((column) => column.label),
        rows: (question.paradigmRows ?? []).map((row) =>
            columns.map((column) => {
                const given = row.cells?.[column.id]?.given;
                return given !== undefined ? { text: given } : { number: ++number };
            })
        ),
    };
}

function paradigmKey(question: TestQuestion): string {
    return partsKey(paradigmGaps(question).map((gap) => gap.accept.join(' / ') || '?'));
}

export interface ClozeBlankPart {
    text: string;
    /** Present for a gap (never its answer text — the booklet must not leak it); 1-based, matches the gap's index in subItemCount()/the grading ladder. */
    blankNumber?: number;
}

/** Cloze/cloze-dropdown prompt broken into text/blank parts, blanks left empty (never the model answer) for booklet printing. */
export function clozeBookletParts(question: TestQuestion): ClozeBlankPart[] {
    return renderClozeSegments(stripHtmlKeepLineBreaks(question.prompt)).map((s) =>
        s.type === 'gap' ? { text: '', blankNumber: s.gap.index + 1 } : { text: s.text }
    );
}

/**
 * Deterministic shuffle that never returns the input order (for n > 1), so booklet position can
 * never accidentally reveal the answer — seededShuffle alone has a 1/n! chance of landing back on
 * the identity permutation (50% for 2 items), which would leak matching pairs and ordering answers
 * through row position exactly as if they hadn't been shuffled at all.
 */
function nonIdentityShuffle<T>(items: T[], seed: string): T[] {
    const shuffled = seededShuffle(items, seed);
    if (shuffled.length > 1 && shuffled.every((item, i) => item === items[i])) {
        return [...shuffled.slice(1), shuffled[0]];
    }
    return shuffled;
}

export interface MatchingBookletData {
    /** Left-hand terms, in their stored (numbered) order. */
    left: string[];
    /** Picture of each left-hand term (same order); undefined where it has none. */
    leftImages: (string | undefined)[];
    /** Right-hand descriptions as a lettered word bank, shuffled so column position doesn't reveal the pairing. */
    rightOptions: { letter: string; text: string }[];
}

/** Matching question split into a numbered left column and a shuffled, lettered right-hand word bank — printing pairs in stored order would trivially leak the answer via row position. */
export function matchingBookletData(question: TestQuestion): MatchingBookletData {
    const pairs = question.matchingPairs ?? [];
    return {
        left: pairs.map((p) => p.left),
        leftImages: pairs.map((p) => p.leftImageUrl),
        rightOptions: shuffledMatchingRight(question).map((p, i) => ({ letter: optionLetter(i), text: p.right })),
    };
}

/** The booklet's lettered right-hand choices with the id a response stores for each (a pair id, or a distractor's). */
export function matchingRightChoices(question: TestQuestion): { id: string; letter: string; text: string }[] {
    return shuffledMatchingRight(question).map((choice, i) => ({
        id: choice.id,
        letter: optionLetter(i),
        text: choice.right,
    }));
}

/** Every right-hand choice (pairs plus distractors) in the booklet's shuffled order. */
function shuffledMatchingRight(question: TestQuestion): { id: string; right: string }[] {
    const choices = [
        ...(question.matchingPairs ?? []).map((p) => ({ id: p.id, right: p.right })),
        ...(question.matchingDistractors ?? []).filter(Boolean).map((right, i) => ({ id: `distractor-${i}`, right })),
    ];
    return nonIdentityShuffle(choices, `${question.id}:right`);
}

export interface MatrixBookletData {
    /** Statements in stored (numbered) order. */
    rows: string[];
    /** Shared answer columns, lettered — a fixed set, so no shuffling is needed. */
    columns: { letter: string; text: string }[];
}

/** The words as printed, in the list's order; which are pseudowords is not shown. */
/** A questionnaire on paper: each statement, then its scale points with the anchor words under the ends. */
export function ratingScaleBookletData(question: TestQuestion): {
    statements: string[];
    points: { value: number; anchor: string }[];
} {
    const spec = question.ratingScale;
    if (!spec) return { statements: [], points: [] };
    return {
        statements: spec.statements.map((s) => s.text).filter((text) => text.trim()),
        points: Array.from({ length: spec.points }, (_, i) => ({ value: i + 1, anchor: ratingAnchor(spec, i + 1) })),
    };
}

/** A rate-the-sample question as printed: the sample's text and, per criterion, its levels lettered A, B, C...; the reference never prints. */
export function rateSampleBookletData(question: TestQuestion): {
    sample: string;
    criteria: { title: string; levels: { letter: string; text: string; description?: string }[] }[];
} {
    const spec = question.rateSample;
    return {
        sample: sampleHtmlToText(spec?.sampleHtml ?? '').trim(),
        criteria: (spec?.criteria ?? []).map((criterion) => ({
            title: criterion.title,
            levels: criterion.levels.map((level, i) => ({
                letter: optionLetter(i),
                text: level.label,
                ...(level.description ? { description: level.description } : {}),
            })),
        })),
    };
}

/** The criterion line of a printed rubric: its title, then each level's letter, label and descriptor. */
export function rateCriterionLine(criterion: ReturnType<typeof rateSampleBookletData>['criteria'][number]): string {
    return `${criterion.title} (${criterion.levels
        .map((l) => `${l.letter} ${l.text}${l.description ? ` – ${l.description}` : ''}`)
        .join('; ')})`;
}

/** The sentences of a grammaticality judgement as printed, one numbered row each; blank ones are left out. */
export function gjtBookletSentences(question: TestQuestion): string[] {
    return (question.gjtItems ?? []).map((item) => item.sentence.trim()).filter(Boolean);
}

export function vocabBookletWords(question: TestQuestion): string[] {
    return (question.vocabChecklistItems ?? []).map((item) => item.word.trim()).filter(Boolean);
}

export function matrixBookletData(question: TestQuestion): MatrixBookletData {
    return {
        rows: (question.matrixRows ?? []).map((r) => r.text),
        columns: (question.matrixColumns ?? []).map((c, i) => ({ letter: optionLetter(i), text: c.text })),
    };
}

/** Cloze-bank tiles (every accepted alternative of every gap plus the distractors) as a shuffled, lettered word box for the booklet. */
export function bankBookletTiles(question: TestQuestion): { letter: string; text: string }[] {
    const answers = renderClozeSegments(stripHtmlKeepLineBreaks(question.prompt)).flatMap((s) =>
        s.type === 'gap' ? s.gap.alternatives : []
    );
    const tiles = nonIdentityShuffle([...answers, ...(question.bankDistractors ?? [])].filter(Boolean), question.id);
    return tiles.map((text, i) => ({ letter: optionLetter(i), text }));
}

/** One "n → B (name)" entry per grid row, so the key reads the way the answer sheet is filled in. */
function gridLetterKey(columns: { id: string; text: string }[], rowAnswers: string[]): string {
    const byId = new Map(columns.map((c, i) => [c.id, letterWithText(optionLetter(i), c.text)]));
    return partsKey(rowAnswers.map((columnId) => byId.get(columnId) ?? '?'));
}

function matrixCorrectLetterKey(question: TestQuestion): string {
    if (question.matrixMultiSelect) {
        const columns = question.matrixColumns ?? [];
        const byId = new Map(columns.map((c, i) => [c.id, letterWithText(optionLetter(i), c.text)]));
        return partsKey(
            (question.matrixRows ?? []).map((row) => {
                const key = matrixRowKey(row).map((id) => byId.get(id) ?? '?');
                return key.length > 0 ? key.join(', ') : '—';
            })
        );
    }
    return gridLetterKey(
        question.matrixColumns ?? [],
        (question.matrixRows ?? []).map((r) => r.correctColumnId)
    );
}

function categorizeCorrectLetterKey(question: TestQuestion): string {
    return gridLetterKey(
        (question.categories ?? []).map((c) => ({ id: c.id, text: c.label })),
        (question.categorizeItems ?? []).map((item) => item.categoryId)
    );
}

/**
 * A cloze-dropdown question's answer space, printed as lettered options per gap so a paper test
 * carries the same choices the on-screen dropdowns offer. Options keep their authored order (never
 * the scored answer first only), deduplicated exactly like the taking surface does.
 */
export interface ClozeDropdownGapData {
    /** 1-based gap number, matching the printed blank and the answer sheet's sub-item line. */
    number: number;
    options: { letter: string; text: string }[];
    /** Accepted answers for this gap, matched against `options` to build the letter key. */
    correct: string[];
}

function uniqueChoices(options: string[]): string[] {
    const seen = new Set<string>();
    return options.filter((option) => {
        const key = option.trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

export function clozeDropdownBookletData(question: TestQuestion): ClozeDropdownGapData[] {
    return renderClozeSegments(stripHtmlKeepLineBreaks(question.prompt))
        .flatMap((segment) => (segment.type === 'gap' ? [segment.gap] : []))
        .map((gap, index) => ({
            number: index + 1,
            options: uniqueChoices(gap.alternatives).map((text, optionIndex) => ({
                letter: optionLetter(optionIndex),
                text,
            })),
            correct: gapCorrectAnswers(gap, true),
        }));
}

/** The grading key in the letters the booklet prints for each dropdown gap — e.g. "1 → A (since) / B (for) · 2 → C (did)". */
function clozeDropdownCorrectLetterKey(question: TestQuestion): string {
    return partsKey(
        clozeDropdownBookletData(question).map((gap) => {
            const matches = gap.correct.flatMap((answer) => {
                const match = gap.options.find(
                    (option) => option.text.trim().toLowerCase() === answer.trim().toLowerCase()
                );
                return match ? [match] : [];
            });
            const unique = [...new Map(matches.map((m) => [m.letter, m])).values()];
            return unique.map((m) => letterWithText(m.letter, m.text)).join(' / ') || '?';
        })
    );
}

function bankCorrectLetterKey(question: TestQuestion): string {
    const unused = bankBookletTiles(question);
    return partsKey(
        renderClozeSegments(stripHtmlKeepLineBreaks(question.prompt))
            // Only accepted answers belong in the key; a `~` option can still be a word-box tile.
            .flatMap((s) => (s.type === 'gap' ? [gapCorrectAnswers(s.gap, false)] : []))
            .map((alternatives) => {
                const tiles = alternatives.map((answer) => {
                    const at = unused.findIndex((t) => t.text === answer);
                    return at >= 0 ? letterWithText(unused.splice(at, 1)[0].letter, answer) : '?';
                });
                // Any of a gap's alternatives earns the mark, so the key lists every tile that would.
                return [...new Set(tiles)].join(' / ');
            })
    );
}

/** Ordering items shuffled for booklet display — the stored array order IS the correct order, so printing it as-is would leak the answer. */
export function orderingBookletItems(
    question: TestQuestion
): { id: string; letter: string; text: string; imageUrl?: string }[] {
    const items = nonIdentityShuffle(question.orderItems ?? [], question.id);
    return items.map((item, i) => ({ id: item.id, letter: optionLetter(i), text: item.text, imageUrl: item.imageUrl }));
}

/** For each left-hand item (by row), its correct match in the booklet's shuffled, lettered right-hand column — e.g. "1 → C (Woof) · 2 → A (Meow)". */
function matchingCorrectLetterKey(question: TestQuestion): string {
    const pairs = question.matchingPairs ?? [];
    const letterByPairId = new Map(shuffledMatchingRight(question).map((p, i) => [p.id, optionLetter(i)]));
    return partsKey(
        pairs.map((p) => {
            const letter = letterByPairId.get(p.id);
            return letter ? letterWithText(letter, p.right) : '?';
        })
    );
}

/** Per position, the booklet letter of the item that belongs there — e.g. "1 → C (Wake up) · 2 → A (Shower)", as the answer sheet's rows are filled in. */
function orderingCorrectLetterSequence(question: TestQuestion): string {
    const letterById = new Map(orderingBookletItems(question).map((item) => [item.id, item.letter]));
    return partsKey(
        (question.orderItems ?? []).map((item) => {
            const letter = letterById.get(item.id);
            return letter ? letterWithText(letter, item.text) : '?';
        })
    );
}

/**
 * The grading-key answer text for a question, expressed in the same letters/format the booklet
 * and answer sheet actually use — plain option text (as formatCorrectAnswer returns) isn't enough
 * for choice/matching/ordering questions, where a student writes a letter, not the option's text,
 * and matching/ordering are additionally shuffled per question, so the key must reference the same
 * shuffle. Falls back to formatCorrectAnswer() for every other question type.
 */
export function answerKeyText(question: TestQuestion): string {
    switch (question.type) {
        case 'multiple-choice': {
            const index = (question.options ?? []).findIndex((o) => o.isCorrect);
            return index >= 0 ? optionLetter(index) : '';
        }
        case 'multiple-response':
            return (question.options ?? [])
                .map((o, i) => (o.isCorrect ? optionLetter(i) : null))
                .filter((letter): letter is string => letter !== null)
                .join(', ');
        case 'true-false':
            return (question.correctBoolean ?? true) ? 'A' : 'B';
        case 'matrix':
            return matrixCorrectLetterKey(question);
        case 'categorize':
            return categorizeCorrectLetterKey(question);
        case 'error-correction':
            return errorCorrectionKey(question);
        case 'hot-text':
            return hotTextKey(question);
        case 'cloze':
            return clozeKey(question);
        case 'paradigm-table':
            return paradigmKey(question);
        case 'cloze-bank':
            return bankCorrectLetterKey(question);
        case 'cloze-dropdown':
            return clozeDropdownCorrectLetterKey(question);
        case 'matching':
            return matchingCorrectLetterKey(question);
        case 'ordering':
            return orderingCorrectLetterSequence(question);
        case 'image-label':
            return imageLabelKey(question);
        default:
            return formatCorrectAnswer(question);
    }
}

export interface CategorizeBookletData {
    items: string[];
    /** Picture of each item (same order); undefined where it has none. */
    itemImages: (string | undefined)[];
    /** The categories as lettered columns: students answer with the letter. */
    categories: { letter: string; text: string }[];
}

/** Categorize items + the lettered categories to sort them into — item order carries no answer information (each item's correct bucket is independent), so no shuffling is needed. */
export function categorizeBookletData(question: TestQuestion): CategorizeBookletData {
    return {
        items: (question.categorizeItems ?? []).map((i) => i.text),
        itemImages: (question.categorizeItems ?? []).map((i) => i.imageUrl),
        categories: (question.categories ?? []).map((c, i) => ({ letter: optionLetter(i), text: c.label })),
    };
}

/** "A–C": the letter range a grid question is answered with, for its instruction line. */
export function letterRange(letters: { letter: string }[]): string {
    if (letters.length === 0) return '';
    return letters.length === 1 ? letters[0].letter : `${letters[0].letter}–${letters[letters.length - 1].letter}`;
}

/** One line of paper instruction: a key under tests.export.exam and its interpolation values. */
export interface PaperInstruction {
    key: string;
    params?: Record<string, string | number>;
}

/**
 * What a student needs to be told on paper that the screen shows by its controls: what to write
 * (a letter, a word, a sentence), how many, and any limits. Worded to read right both on a booklet
 * with a separate answer sheet and on a sheet that is written on.
 */
export function paperInstructions(question: TestQuestion): PaperInstruction[] {
    switch (question.type) {
        case 'multiple-response':
            return [{ key: 'paper_multi_select' }];
        case 'matching': {
            const data = matchingBookletData(question);
            const extra = data.rightOptions.length - data.left.length;
            return [
                { key: 'paper_matching' },
                ...(extra > 0 ? [{ key: 'paper_extra_options', params: { count: extra } }] : []),
            ];
        }
        case 'cloze': {
            const limit = activeGapWordLimit(question);
            return [
                { key: 'paper_cloze' },
                ...(limit
                    ? [
                          {
                              key: limit.allowNumber ? 'paper_gap_word_limit_number' : 'paper_gap_word_limit',
                              params: { count: limit.maxWords },
                          },
                      ]
                    : []),
            ];
        }
        case 'paradigm-table':
            return [{ key: 'paper_paradigm_table' }];
        case 'cloze-dropdown':
            return [{ key: 'paper_cloze_dropdown' }];
        case 'cloze-bank': {
            const gaps = subItemCount(question) ?? 0;
            const tiles = bankBookletTiles(question).length;
            return [
                { key: 'paper_cloze_bank' },
                ...(question.bankUniqueUse !== false ? [{ key: 'paper_bank_unique' }] : []),
                ...(tiles > gaps ? [{ key: 'paper_bank_extra' }] : []),
            ];
        }
        case 'ordering':
            return [{ key: 'paper_ordering' }];
        case 'key-word-transformation': {
            if (isSentenceCombining(question)) {
                const limit = keyWordLimit(question);
                return [
                    { key: 'paper_combine' },
                    ...(limit ? [{ key: 'paper_combine_limit', params: { min: limit.min, max: limit.max } }] : []),
                ];
            }
            const limit = keyWordLimit(question) ?? KEY_WORD_DEFAULT_LIMIT;
            return [{ key: 'paper_kwt', params: { min: limit.min, max: limit.max } }];
        }
        case 'sentence-builder':
            return [
                {
                    key:
                        question.builderUnit === 'letter'
                            ? 'paper_word_builder_letters'
                            : question.builderUnit === 'syllable'
                              ? 'paper_word_builder_syllables'
                              : 'paper_sentence_builder',
                },
            ];
        case 'numeric':
            return question.numericUnit?.trim()
                ? [{ key: 'paper_numeric_unit', params: { unit: question.numericUnit.trim() } }]
                : [];
        case 'dictogloss':
            return question.dictoglossSource === 'text' && question.mediationTask?.trim()
                ? [{ key: 'paper_mediation', params: { task: question.mediationTask.trim() } }]
                : [];
        case 'short-answer':
            return question.ipaInput ? [{ key: 'paper_ipa' }] : [];
        case 'translation':
            return [{ key: 'paper_translation' }];
        case 'dictation':
            return [{ key: 'paper_dictation' }];
        case 'error-correction':
            return [{ key: 'error_correction_instruction' }];
        case 'proofread':
            return [{ key: 'paper_proofread' }];
        case 'hot-text':
            return [{ key: 'paper_hot_text', params: { count: question.hotTextCorrectIndices?.length ?? 0 } }];
        case 'categorize':
            return [
                {
                    key: 'categorize_paper_instruction',
                    params: { letters: letterRange(categorizeBookletData(question).categories) },
                },
            ];
        case 'vocab-checklist':
            return [{ key: 'paper_vocab_checklist' }];
        case 'rate-sample':
            return [{ key: 'paper_rate_sample' }];
        case 'grammaticality-judgement':
            return [{ key: 'paper_gjt' }];
        case 'number-line':
            return [{ key: 'paper_number_line' }];
        case 'image-label':
            return question.imageLabelMode === 'hotspot'
                ? [{ key: 'paper_image_hotspot' }]
                : [
                      {
                          key: 'paper_image_label',
                          params: { letters: letterRange(imageLabelBookletData(question).labels) },
                      },
                  ];
        case 'matrix':
            return [
                {
                    key: question.matrixMultiSelect ? 'paper_matrix_multi_select' : 'matrix_paper_instruction',
                    params: { letters: letterRange(matrixBookletData(question).columns) },
                },
            ];
        case 'rating-scale':
            return [{ key: 'paper_rating_scale' }];
        default:
            return [];
    }
}

/** Whether a question or section is heard: an uploaded clip, or text the browser reads aloud. */
export function isListening(item: {
    audioUrl?: string;
    spokenText?: string;
    type?: string;
    dictoglossSource?: string;
}): boolean {
    if (item.type === 'dictogloss' && item.dictoglossSource === 'text') return false;
    return !!item.audioUrl || !!item.spokenText?.trim() || item.type === 'dictation';
}

/** The listening note's key and values: how often the recording plays, when that is limited. */
export function listeningNote(maxPlays: number | undefined): PaperInstruction {
    return maxPlays && maxPlays > 0 ? { key: 'audio_note_plays', params: { count: maxPlays } } : { key: 'audio_note' };
}

/** Advice for a teacher about to print, per question: wording that only makes sense on screen, or a giveaway. */
export type PaperWordingHint = 'screen_wording' | 'error_count_visible';

// Words that also have an everyday meaning ("tap water", "sleep", "a clique") only count in an instruction phrase.
const SCREEN_WORDING =
    /\b(click|drag|klik|klikken|cliquez|cliquer|glissez|glisser|klicke|klicken|ziehe|tippe|haz clic|arrastra)\b|\b(type|tap) (in|on|the|your|a|an)\b|\bsleep (de|het|een)\b/i;

export function paperWordingHints(question: TestQuestion): PaperWordingHint[] {
    const hints: PaperWordingHint[] = [];
    if (SCREEN_WORDING.test(stripHtmlTags(question.prompt ?? ''))) hints.push('screen_wording');
    if (question.type === 'error-correction') {
        const fragments = parseErrorPassage(question.errorPassage ?? '').filter((s) => s.type === 'fragment');
        if (fragments.length > 0 && fragments.every((f) => f.type === 'fragment' && f.corrections.length > 0)) {
            hints.push('error_count_visible');
        }
    }
    return hints;
}

/** How a question's answer space should be laid out on the answer sheet. */
export type AnswerSpaceKind =
    'choice' | 'grid' | 'short' | 'lines' | 'long' | 'numeric' | 'subitems' | 'number-line' | 'none';

export interface AnswerSpaceSpec {
    kind: AnswerSpaceKind;
    /** For 'choice': one entry per selectable option (A, B, C, ...). For 'grid': one per column, repeated on every row. */
    optionLetters?: string[];
    /** For 'grid': how many rows of bubbles (one per item or statement). */
    gridRows?: number;
    /** For 'choice' and 'grid': true when more than one option may be ticked (multiple response, a multi-select matrix) — rendered as squares instead of circles. */
    multiSelect?: boolean;
    /** For 'subitems': how many independently-answered sub-lines to draw (matches subItemCount()). */
    subItemCount?: number;
    /** For 'subitems' continued from the previous page: how many of its lines were printed before, so numbering carries on. */
    subItemStart?: number;
    /** For 'grid': the letters of each row, when rows differ (a dropdown gap's own options); otherwise every row uses optionLetters. */
    rowLetters?: string[][];
    /** For 'lines': how many ruled writing lines. */
    lineCount?: number;
    /** For 'numeric': the unit printed after the answer line. */
    unit?: string;
    /** For 'number-line': the printed line, with its ends and labels as ticks; the student marks it by hand. */
    numberLine?: NumberLineScale;
}

/** Most bubble columns a grid row holds within the page width; a wider grid falls back to written lines. */
export const GRID_MAX_COLUMNS = 16;
/** Most bubbles a single choice row holds: the scanner reads one unwrapped row. */
export const CHOICE_MAX_OPTIONS = 12;
/** Writing lines for a dictation: one sentence, written out by hand. */
export const DICTATION_LINES = 3;
/** Writing lines for a translation: one sentence, with room for a longer rendering. */
export const TRANSLATION_LINES = 2;
export const COMBINE_LINES = 2;

/**
 * A row of lettered bubbles per part, when every part is answered with a letter. Students fill a
 * bubble instead of writing a letter, which is unambiguous to read and lets the scanner detect it.
 * Parts with nothing configured, more letters than fit across the page, or more rows than fit down
 * one page (a grid never breaks across pages) keep the numbered lines.
 */
function gridSpace(question: TestQuestion, rows: string[][]): AnswerSpaceSpec {
    const widest = rows.reduce<string[]>((a, b) => (b.length > a.length ? b : a), []);
    if (
        rows.length === 0 ||
        rows.some((r) => r.length === 0) ||
        widest.length > GRID_MAX_COLUMNS ||
        rows.length > gridMaxRows()
    ) {
        return { kind: 'subitems', subItemCount: subItemCount(question) ?? 1 };
    }
    const uniform = rows.every((r) => r.join() === widest.join());
    return {
        kind: 'grid',
        gridRows: rows.length,
        optionLetters: widest,
        ...(uniform ? {} : { rowLetters: rows }),
    };
}

const letters = (count: number) => Array.from({ length: count }, (_, i) => optionLetter(i));

/** A two-part item's bubble rows (part A's letters, part B's), or null when a part takes several picks. */
export function twoPartGridRows(question: TestQuestion): string[][] | null {
    const spec = question.twoPart;
    if (!spec || spec.a.multi || spec.b.multi || spec.b.mode === 'evidence') return null;
    return [letters(spec.a.options.length), letters(spec.b.options?.length ?? 0)];
}

/** The bubble letters of one grid row. */
export function gridRowLetters(space: AnswerSpaceSpec, row: number): string[] {
    return space.rowLetters?.[row] ?? space.optionLetters ?? [];
}

/**
 * Maps a question type to how much/what kind of writing space it needs on the answer sheet:
 * empty bubbles for choice questions, two lines for a short answer, a half-page box for a long
 * open answer, a single short line for a number, and one numbered sub-line per gradable part for
 * multi-part types (cloze, matching, ordering, hot-text), and a row of bubbles per item for the
 * table types (categorize, matrix) — mirroring how CITO
 * sub-numbers answer rows for exactly these question shapes.
 */
export function answerSpaceFor(question: TestQuestion): AnswerSpaceSpec {
    switch (question.type) {
        case 'multiple-choice':
            return { kind: 'choice', optionLetters: (question.options ?? []).map((_, i) => optionLetter(i)) };
        case 'multiple-response':
            return {
                kind: 'choice',
                optionLetters: (question.options ?? []).map((_, i) => optionLetter(i)),
                multiSelect: true,
            };
        case 'true-false':
            return { kind: 'choice', optionLetters: ['A', 'B'] };
        case 'key-word-transformation':
            // A whole combined sentence needs room to write; a gap in a printed frame does not.
            return isSentenceCombining(question) && !question.gappedSentence?.trim()
                ? { kind: 'lines', lineCount: COMBINE_LINES }
                : { kind: 'short' };
        case 'short-answer':
        case 'sentence-builder':
            return { kind: 'short' };
        case 'open':
        case 'marking-points':
        case 'dictogloss':
        case 'proofread':
            return { kind: 'long' };
        case 'dictation':
            return { kind: 'lines', lineCount: DICTATION_LINES };
        case 'translation':
            return { kind: 'lines', lineCount: TRANSLATION_LINES };
        case 'numeric':
            return question.numericUnit?.trim()
                ? { kind: 'numeric', unit: question.numericUnit.trim() }
                : { kind: 'numeric' };
        case 'matrix': {
            const space = gridSpace(
                question,
                (question.matrixRows ?? []).map(() => letters(question.matrixColumns?.length ?? 0))
            );
            // Square boxes, as for multiple response: tick every one that applies.
            return question.matrixMultiSelect && space.kind === 'grid' ? { ...space, multiSelect: true } : space;
        }
        case 'categorize':
            return gridSpace(
                question,
                (question.categorizeItems ?? []).map(() => letters(question.categories?.length ?? 0))
            );
        case 'matching': {
            const right = matchingBookletData(question).rightOptions.length;
            return gridSpace(
                question,
                (question.matchingPairs ?? []).map(() => letters(right))
            );
        }
        case 'cloze-bank': {
            const tiles = bankBookletTiles(question).length;
            return gridSpace(
                question,
                Array.from({ length: subItemCount(question) ?? 0 }, () => letters(tiles))
            );
        }
        case 'cloze-dropdown':
            return gridSpace(
                question,
                clozeDropdownBookletData(question).map((gap) => gap.options.map((o) => o.letter))
            );
        case 'ordering': {
            const items = question.orderItems?.length ?? 0;
            return gridSpace(
                question,
                Array.from({ length: items }, () => letters(items))
            );
        }
        case 'hot-text': {
            // One numbered bubble per fragment; the student fills the correct ones, as in multiple response.
            const numbers = hotTextMirrorParts(question).flatMap((p) =>
                p.number === undefined ? [] : [String(p.number)]
            );
            if (numbers.length === 0 || numbers.length > CHOICE_MAX_OPTIONS) {
                return { kind: 'subitems', subItemCount: subItemCount(question) ?? 1 };
            }
            return { kind: 'choice', optionLetters: numbers, multiSelect: true };
        }
        case 'image-label': {
            const zones = question.imageLabelZones?.length ?? 0;
            if (question.imageLabelMode === 'hotspot') {
                // A bubble per zone number; the student fills those that answer the prompt, as in hot-text.
                if (zones === 0 || zones > CHOICE_MAX_OPTIONS)
                    return { kind: 'subitems', subItemCount: Math.max(1, zones) };
                return {
                    kind: 'choice',
                    optionLetters: Array.from({ length: zones }, (_, i) => String(i + 1)),
                    multiSelect: true,
                };
            }
            const labels = imageLabelBookletData(question).labels.length;
            return gridSpace(
                question,
                Array.from({ length: zones }, () => letters(labels))
            );
        }
        case 'rate-sample': {
            // One row per criterion with its own letters, so rubrics with unequal level counts still grid.
            const rows = rateSampleBookletData(question).criteria.map((criterion) =>
                criterion.levels.map((l) => l.letter)
            );
            const space = gridSpace(question, rows);
            return space.kind === 'grid' ? space : { kind: 'subitems', subItemCount: Math.max(1, rows.length) };
        }
        case 'number-line': {
            const scale = question.numberLine;
            return scale && scale.max > scale.min
                ? { kind: 'number-line', numberLine: scale }
                : { kind: 'subitems', subItemCount: subItemCount(question) ?? 1 };
        }
        case 'cloze':
        case 'error-correction':
        case 'paradigm-table':
            return { kind: 'subitems', subItemCount: subItemCount(question) ?? 1 };
        case 'two-part': {
            // Both parts one letter each: two bubble rows the scanner reads. Otherwise two numbered lines.
            const rows = twoPartGridRows(question);
            return rows ? gridSpace(question, rows) : { kind: 'subitems', subItemCount: 2 };
        }
        case 'vocab-checklist': {
            // A and B per word; a list too long for one grid becomes numbered lines to write A or B on.
            const words = vocabBookletWords(question);
            const space = gridSpace(
                question,
                words.map(() => ['A', 'B'])
            );
            return space.kind === 'grid' ? space : { kind: 'subitems', subItemCount: Math.max(1, words.length) };
        }
        case 'grammaticality-judgement': {
            // A and B per sentence, like the vocabulary checklist; the timed and rewrite parts have no paper form.
            const sentences = gjtBookletSentences(question);
            const space = gridSpace(
                question,
                sentences.map(() => ['A', 'B'])
            );
            return space.kind === 'grid' ? space : { kind: 'subitems', subItemCount: Math.max(1, sentences.length) };
        }
        case 'audio-response':
        case 'read-aloud':
        case 'elicited-imitation':
        case 'can-do-rating':
        case 'rating-scale':
            return { kind: 'none' };
        default:
            // Unknown future type: fail generous, not silent. A half-page box wastes a little paper;
            // two ruled lines silently truncates a handwritten answer. The exhaustiveness test below
            // (Record<TestQuestionType, ...>) forces an explicit mapping when a type is added, so
            // this branch is a backstop, never a policy.
            return { kind: 'long' };
    }
}

/** Options shared by every exam document builder/renderer. */
export interface TestExamExportOptions {
    /** Family members the paper being printed carries; written into the answer-sheet QR. */
    variantIds?: string[];
    /** Base export font — mirrors RubricFormat.fontFamily / rubric export's font pipeline. */
    fontFamily?: string;
    /** Body text size in pt; every export section inherits it instead of picking its own. */
    fontSize?: number;
    /** Line-height multiplier for body text. */
    lineSpacing?: number;
    styleTemplate?: DocxStyleTemplateOverrides;
    /** Whether the attachment (reading passages) is its own document or appended inline in the booklet. */
    attachmentMode: 'inline' | 'separate';
    /** Fiducial markers + a per-page QR header on answer sheets, for a future scan-ingestion pipeline. Off by default. */
    scanMarkers: boolean;
    /** Class name per class id, to print a named student's class on their answer sheet. */
    classNames?: Record<string, string>;
    /** Localized "Version B" label when exporting one parallel version; printed in the document header. */
    versionLabel?: string;
}

export const EXAM_BASE_FONT_PT = 11;
export const EXAM_BASE_LINE_SPACING = 1.15;

export const DEFAULT_EXAM_EXPORT_OPTIONS: TestExamExportOptions = {
    attachmentMode: 'separate',
    scanMarkers: false,
};

// --- Answer-sheet geometry -------------------------------------------------
// Millimetre coordinates on an A4 page, origin at the top-left. Centralized here so a future
// OCR/ingestion step can read the exact same geometry the renderer used, instead of guessing.

export const EXAM_PAGE_MM = { width: 210, height: 297, margin: 10 };

export interface FiducialMarker {
    corner: 'top-left' | 'top-right' | 'bottom-left';
    x: number;
    y: number;
    size: number;
}

/** Three corner registration squares (top-left, top-right, bottom-left) for deskew/perspective correction of a scanned sheet. */
export function fiducialMarkers(): FiducialMarker[] {
    const size = 8;
    const inset = 6;
    const { width, height } = EXAM_PAGE_MM;
    return [
        { corner: 'top-left', x: inset, y: inset, size },
        { corner: 'top-right', x: width - inset - size, y: inset, size },
        { corner: 'bottom-left', x: inset, y: height - inset - size, size },
    ];
}

/** Physical size/inset of the per-page QR scan marker on an answer sheet (see scanMarkerHtml in testExamExportHtml.ts) — named here, rather than left as local literals, so scanMarkerMarginsMm() below can't drift out of sync with what's actually drawn. */
export const SCAN_QR_SIZE_MM = 18;
export const SCAN_QR_INSET_MM = 6;

/** Gap (mm) kept between a scan marker's printed edge and the start of real page content. */
const SCAN_MARKER_SAFETY_PAD_MM = 2;

/**
 * Top/bottom page margin (mm) reserved on every answer sheet, so the fiducials and the per-page QR
 * code (drawn inside the page's repeating header/footer band, see withoutBrowserPrintChrome in
 * pdfExport.ts) fit when markers are printed, and so a markerless sheet has exactly the same layout
 * as one with markers. The default PRINT_MARGIN_MM (10mm) is too small for either marker: the
 * fiducials' own inset+size is 14mm, and the QR's is 24mm.
 */
export function scanMarkerMarginsMm(): { top: number; bottom: number } {
    const markers = fiducialMarkers();
    const topExtent = Math.max(
        ...markers.filter((m) => m.corner === 'top-left' || m.corner === 'top-right').map((m) => m.y + m.size)
    );
    const bottomFiducialExtent = Math.max(
        ...markers.filter((m) => m.corner === 'bottom-left').map((m) => EXAM_PAGE_MM.height - m.y)
    );
    const bottomQrExtent = SCAN_QR_INSET_MM + SCAN_QR_SIZE_MM;
    return {
        top: Math.ceil(topExtent) + SCAN_MARKER_SAFETY_PAD_MM,
        bottom: Math.ceil(Math.max(bottomFiducialExtent, bottomQrExtent)) + SCAN_MARKER_SAFETY_PAD_MM,
    };
}

export interface AnswerBlockGeometry {
    questionId: string;
    number: number;
    space: AnswerSpaceSpec;
    x: number;
    /** Top of the block in mm from the top of its printed page. */
    y: number;
    width: number;
    /**
     * Exact printed block height in mm. Every renderer gives the block a fixed height of exactly
     * this size, so the y positions below are authoritative print coordinates rather than a flow
     * estimate that drifts as content is laid out.
     */
    height: number;
}

/** Content below the first page's title/name header, in mm from the physical page top. */
export const ANSWER_SHEET_FIRST_BLOCK_MM = 56;

/** Height of the name/class/page line at the top of every answer-sheet page after the first, so a loose page can still be matched to its student. */
export const ANSWER_SHEET_CONTINUATION_MM = 8;

/**
 * Space reserved at the bottom of every printed page for the teacher's print footer (rendered on the
 * sheet's last page only). Reserving it on every page keeps block positions independent of where
 * the footer lands, so the scanner's block geometry cannot drift.
 */
export const ANSWER_SHEET_FOOTER_MM = 12;

/**
 * Printable header/footer band reserved around answer-sheet content, in mm. This is deliberately the
 * same whether scan markers are printed or not: the wide band is always reserved, and markers simply
 * draw inside it when enabled. A markerless sheet therefore has identical block geometry to one
 * with markers, so the scanner never has to infer which layout was printed.
 */
export function answerSheetPageMargins(): { top: number; bottom: number } {
    return scanMarkerMarginsMm();
}

/** Padding above/below an answer block's contents, in mm. */
export const ANSWER_BLOCK_PADDING_MM = 2;
/** Fixed height of the printed question-number line at the top of an answer block, in mm. */
export const ANSWER_NUMBER_LINE_MM = 4;
/**
 * Offset from a block's top edge to the start of its answer space, in mm. Both renderers and the
 * scanner's per-cell crops (choiceCellRects) use this, so a bubble row is scanned where it was
 * actually printed rather than a question-number line too high.
 */
export const ANSWER_SPACE_TOP_MM = ANSWER_BLOCK_PADDING_MM + ANSWER_NUMBER_LINE_MM;

/** Height of the ruled writing box for a 'long' (open-answer) question, in mm — shared by both renderers so the HTML box and the DOCX lined table stay the same size. */
export const LONG_ANSWER_HEIGHT_MM = 130;
/** Spacing between ruled lines inside a 'long' answer box and between numbered 'subitems' lines, in mm — shared by both renderers. */
export const ANSWER_LINE_SPACING_MM = 7;
/** Fixed physical width of every MC/choice bubble cell, in mm — constant regardless of how many options a question has, so a scanning pipeline can assume one cell width across the whole answer sheet instead of a table-relative one that shrinks as option count grows. */
export const CHOICE_CELL_WIDTH_MM = 11;
/** Gap between adjacent MC/choice bubble cells, in mm — shared by the HTML/DOCX renderers and the scan-region pixel mapping (examScanRegions.ts) so a scanned sheet's bubble positions match what was actually printed. */
export const CHOICE_CELL_GAP_MM = 4;

/** A printed number line's block: room above the line to write marker numbers, the line, and its tick labels. */
export const NUMBER_LINE_BLOCK_MM = 32;

/** Fixed printed height per answer-space kind, including the block's padding and question number. Kept in sync with answerBlockHtml/answerSpaceHtml in testExamExportHtml.ts. */
const ANSWER_SPACE_HEIGHT_MM: Record<AnswerSpaceKind, number> = {
    choice: 20,
    grid: 10,
    lines: 10,
    short: 20,
    long: LONG_ANSWER_HEIGHT_MM + 10,
    numeric: 14,
    subitems: 10,
    'number-line': NUMBER_LINE_BLOCK_MM,
    none: 12,
};

/** Fixed height of one numbered sub-item line, in mm — room for a handwritten word; shared with the renderer so the block height and the printed lines can't drift. */
export const SUBITEM_LINE_MM = 8;
/** Pitch of the ruled lines in a 'lines' answer space, in mm. */
export const WRITING_LINE_MM = 8;
/** Width of a numeric answer's line, in mm: room for a long number written by hand. */
export const NUMERIC_LINE_MM = 45;

/** Bubble size in a 'grid' answer space: smaller than a choice bubble, so a table of them stays compact. */
export const GRID_CELL_MM = 7;
/** Height of one 'grid' row: a bubble plus the gap below it. */
export const GRID_ROW_MM = 9;
/** Width of a 'grid' row's number label, left of its first bubble. */
export const GRID_ROW_LABEL_MM = 8;

/** The most grid rows whose block still fits between the first page's header and its footer, the tightest page. */
export function gridMaxRows(): number {
    const margins = answerSheetPageMargins();
    const bottomLimit = EXAM_PAGE_MM.height - margins.bottom - ANSWER_SHEET_FOOTER_MM;
    return Math.floor((bottomLimit - ANSWER_SHEET_FIRST_BLOCK_MM - ANSWER_SPACE_HEIGHT_MM.grid) / GRID_ROW_MM);
}

function blockHeightMm(space: AnswerSpaceSpec): number {
    if (space.kind === 'subitems') return ANSWER_SPACE_HEIGHT_MM.subitems + (space.subItemCount ?? 1) * SUBITEM_LINE_MM;
    if (space.kind === 'grid') return ANSWER_SPACE_HEIGHT_MM.grid + (space.gridRows ?? 0) * GRID_ROW_MM;
    if (space.kind === 'lines') return ANSWER_SPACE_HEIGHT_MM.lines + (space.lineCount ?? 1) * WRITING_LINE_MM;
    return ANSWER_SPACE_HEIGHT_MM[space.kind];
}

/**
 * Content-aware, per-question layout of the answer sheet, as one continuous flow. Each question
 * gets an AnswerSpaceSpec (empty bubbles, short lines, a half-page box, ...) and an exact printed
 * height. Use `answerSheetPages()` for the page-break-aware layout used by printing and scanning.
 */
export function answerSheetGeometry(test: Test): AnswerBlockGeometry[] {
    const { margin, width } = EXAM_PAGE_MM;
    const blocks: AnswerBlockGeometry[] = [];
    let y = ANSWER_SHEET_FIRST_BLOCK_MM;
    for (const group of groupQuestionsBySection(test)) {
        for (const { question, number } of group.questions) {
            const space = answerSpaceFor(question);
            const height = blockHeightMm(space);
            blocks.push({ questionId: question.id, number, space, x: margin, y, width: width - margin * 2, height });
            y += height;
        }
    }
    return blocks;
}

export interface AnswerSheetPage {
    /** 1-based printed page number. */
    pageNumber: number;
    blocks: AnswerBlockGeometry[];
}

/**
 * The authoritative page-break-aware answer-sheet layout. Blocks are packed in question order and
 * never split across pages, except numbered sub-item lines taller than a page, which continue on the
 * next page with their numbering carried on; each page's block `y` is its absolute position from that page's top.
 * Both the renderer and the scanner use this function, so a scanned page N maps onto exactly the
 * blocks that were printed on page N. The layout does not depend on scan markers being printed.
 */
export function answerSheetPages(test: Test): AnswerSheetPage[] {
    const margins = answerSheetPageMargins();
    const bottomLimit = EXAM_PAGE_MM.height - margins.bottom - ANSWER_SHEET_FOOTER_MM;
    const pages: AnswerSheetPage[] = [];
    let blocks: AnswerBlockGeometry[] = [];
    let y = ANSWER_SHEET_FIRST_BLOCK_MM;

    const continuationTop = margins.top + ANSWER_SHEET_CONTINUATION_MM;
    const newPage = () => {
        pages.push({ pageNumber: pages.length + 1, blocks });
        blocks = [];
        y = continuationTop;
    };

    for (const block of answerSheetGeometry(test)) {
        if (y + block.height <= bottomLimit) {
            blocks.push({ ...block, y });
            y += block.height;
            continue;
        }
        // Numbered lines taller than the space a fresh page offers continue onto the next page,
        // so no block runs past the footer; anything else moves whole to a new page.
        if (block.space.kind === 'subitems' && block.height > bottomLimit - (blocks.length > 0 ? continuationTop : y)) {
            const total = block.space.subItemCount ?? 1;
            let start = 0;
            while (start < total) {
                const fit = Math.floor((bottomLimit - y - ANSWER_SPACE_HEIGHT_MM.subitems) / SUBITEM_LINE_MM);
                if (fit < 1) {
                    newPage();
                    continue;
                }
                const count = Math.min(fit, total - start);
                const space: AnswerSpaceSpec = { ...block.space, subItemCount: count, subItemStart: start };
                const height = blockHeightMm(space);
                blocks.push({ ...block, space, y, height });
                y += height;
                start += count;
                if (start < total) newPage();
            }
            continue;
        }
        if (blocks.length > 0) newPage();
        blocks.push({ ...block, y });
        y += block.height;
    }
    pages.push({ pageNumber: pages.length + 1, blocks });
    return pages;
}

export function answerSheetPageCount(test: Test): number {
    return answerSheetPages(test).length;
}

/**
 * Version of the answer-sheet block layout, written into the QR. Bump it whenever a change to
 * answerSpaceFor or the block heights moves where answers are printed: a scan of a sheet printed
 * with another layout would read answers from the wrong places, and the scanner warns about it.
 * 1 (no field) = before bubble grids; 2 = bubble grids, hot-text bubbles, dictation lines, 8 mm sub-item lines,
 * a name/class line atop every later page.
 */
export const ANSWER_SHEET_LAYOUT = 2;

export interface AnswerSheetQrPayload {
    testId: string;
    /** ANSWER_SHEET_LAYOUT at print time. */
    layout?: number;
    studentId?: string;
    sheetType: 'answer';
    /** Total printed pages of this student's answer sheet, when known. */
    pages?: number;
    /** Easier-cloze family members this paper was printed with, so a scan reads the printed layout. */
    variants?: string[];
}

export interface AnswerSheetQrOptions {
    pages?: number;
    variants?: string[];
}

/**
 * JSON payload encoded into an answer sheet's QR marker. It repeats on every page of the sheet
 * (no page number): a scanner groups pages by the student id and recovers page order from scan
 * order. This is a plain identifier, not a signed/verifiable credential — anyone who can read the
 * QR (e.g. a photo of a handed-out sheet) can reconstruct or forge one. Ingestion must treat a
 * scanned `studentId` as a prefilled suggestion for the teacher, never as proof of submission.
 */
export function answerSheetQrPayload(testId: string, studentId?: string, opts: AnswerSheetQrOptions = {}): string {
    const payload: AnswerSheetQrPayload = { testId, studentId, sheetType: 'answer', layout: ANSWER_SHEET_LAYOUT };
    if (opts.pages !== undefined) payload.pages = opts.pages;
    if (opts.variants?.length) payload.variants = opts.variants;
    return JSON.stringify(payload);
}
