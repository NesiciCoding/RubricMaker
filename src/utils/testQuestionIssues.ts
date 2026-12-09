import type { Test, TestQuestion, TestSection } from '../types';
import { overlappingZones } from './imageLabelZones';
import {
    activeGapWordLimit,
    gapAnswerOverLimit,
    gapCorrectAnswers,
    isSentenceCombining,
    parseClozeGaps,
    parseHotTextFragments,
    parseErrorPassage,
    parseProofPassage,
    builderTargetTiles,
    matrixRowKey,
    paradigmGaps,
    translationChunkSets,
    usableMarkingPoints,
} from '../../supabase/functions/_shared/testScoring.ts';
import { stripHtmlTags } from './exportDataPrep';
import { TWO_PART_KEYS, twoPartSubQuestion } from './twoPart';

export type TestQuestionIssue =
    | 'empty_prompt'
    | 'too_few_options'
    | 'empty_option'
    | 'no_correct_option'
    | 'no_gaps'
    | 'empty_gap'
    | 'no_correct_gap_answer'
    | 'no_statements'
    | 'empty_statement'
    | 'too_few_columns'
    | 'no_table_gaps'
    | 'empty_table_gap'
    | 'no_errors'
    | 'no_proofread_errors'
    | 'proofread_no_symbols'
    | 'no_fragments'
    | 'no_correct_fragment'
    | 'no_target_sentence'
    | 'no_key_word'
    | 'too_few_combine_sources'
    | 'no_translation_source'
    | 'no_marking_points'
    | 'empty_marking_point'
    | 'no_can_do_statements'
    | 'no_rating_statements'
    | 'rating_scale_no_anchors'
    | 'no_model_answer'
    | 'too_few_pairs'
    | 'empty_pair'
    | 'too_few_items'
    | 'empty_item'
    | 'no_categories'
    | 'no_numeric_answer'
    | 'two_part_a_incomplete'
    | 'two_part_b_incomplete'
    | 'no_vocab_words'
    | 'no_pseudowords'
    | 'no_read_aloud_passage'
    | 'no_dictogloss_text'
    | 'no_mediation_task'
    | 'no_mediation_passage'
    | 'no_image_label_image'
    | 'no_image_label_zones'
    | 'image_label_zone_no_alt'
    | 'image_label_zone_no_label'
    | 'no_image_label_target'
    | 'image_label_zones_overlap'
    | 'number_line_no_range'
    | 'number_line_no_targets'
    | 'number_line_target_off_scale'
    | 'ei_no_sentences'
    | 'ei_sentence_no_text'
    | 'dialogue_gap_count'
    | 'rate_sample_no_rubric'
    | 'rate_sample_no_reference'
    | 'rate_sample_no_sample'
    | 'gjt_too_few_items'
    | 'gjt_no_verdict'
    | 'gjt_no_correction'
    | 'gap_answer_over_limit'
    | 'duplicate_vocab_word';

export interface TestIssueEntry {
    /** 1-based position in the order students see */
    number: number;
    questionId: string;
    issues: TestQuestionIssue[];
}

const isBlank = (text: string | undefined) => !text || text.trim() === '';
const isBlankHtml = (html: string | undefined) => isBlank(stripHtmlTags(html ?? ''));

// These carry their content in a passage, the gaps or an audio clip rather than the prompt.
const PROMPT_OPTIONAL = new Set<TestQuestion['type']>([
    'cloze',
    'cloze-dropdown',
    'cloze-bank',
    'error-correction',
    'proofread',
    'hot-text',
    'dictation',
    'can-do-rating',
    'rating-scale',
    'two-part',
]);

/** What makes a question unanswerable or impossible to score, as issue codes (empty when it is complete). */
export function testQuestionIssues(q: TestQuestion): TestQuestionIssue[] {
    const issues: TestQuestionIssue[] = [];
    // In sentence combining the sentences to join stand where the prompt's first sentence would be.
    const promptOptional = PROMPT_OPTIONAL.has(q.type) || isSentenceCombining(q);
    if (!promptOptional && isBlankHtml(q.prompt)) issues.push('empty_prompt');

    if (q.dialogue && q.dialogue.turns.filter((turn) => turn.isGap).length !== 1) issues.push('dialogue_gap_count');

    switch (q.type) {
        case 'multiple-choice':
        case 'multiple-response': {
            const options = q.options ?? [];
            const blank = options.filter((o) => isBlank(o.text) && !o.imageUrl && !o.audioUrl && isBlank(o.spokenText));
            if (options.length - blank.length < 2) issues.push('too_few_options');
            if (blank.length > 0) issues.push('empty_option');
            if (!options.some((o) => o.isCorrect)) issues.push('no_correct_option');
            break;
        }
        case 'cloze':
        case 'cloze-dropdown':
        case 'cloze-bank': {
            const gaps = parseClozeGaps(q.prompt ?? '');
            if (gaps.length === 0) issues.push('no_gaps');
            else if (gaps.some((g) => g.alternatives.length === 0)) issues.push('empty_gap');
            else if (gaps.some((g) => gapCorrectAnswers(g, q.type === 'cloze-dropdown').length === 0))
                issues.push('no_correct_gap_answer');
            const limit = activeGapWordLimit(q);
            if (limit && gaps.some((g) => g.alternatives.some((answer) => gapAnswerOverLimit(limit, answer))))
                issues.push('gap_answer_over_limit');
            break;
        }
        case 'matrix': {
            const rows = q.matrixRows ?? [];
            const columns = q.matrixColumns ?? [];
            if (rows.length === 0) issues.push('no_statements');
            else if (
                rows.some(
                    (r) =>
                        isBlank(r.text) ||
                        (q.matrixMultiSelect
                            ? !matrixRowKey(r).every((id) => columns.some((c) => c.id === id))
                            : !columns.some((c) => c.id === r.correctColumnId))
                )
            )
                issues.push('empty_statement');
            if (columns.filter((c) => !isBlank(c.text)).length < 2) issues.push('too_few_columns');
            break;
        }
        case 'paradigm-table': {
            const gaps = paradigmGaps(q);
            if (gaps.length === 0) issues.push('no_table_gaps');
            else if (gaps.some((gap) => gap.accept.length === 0)) issues.push('empty_table_gap');
            break;
        }
        case 'error-correction': {
            const fragments = parseErrorPassage(q.errorPassage ?? '').filter((s) => s.type === 'fragment');
            if (!fragments.some((f) => f.type === 'fragment' && f.corrections.length > 0)) issues.push('no_errors');
            break;
        }
        case 'proofread': {
            const { errors } = parseProofPassage(q.proofPassage ?? '');
            if (errors.length === 0) issues.push('no_proofread_errors');
            else if (errors.some((e) => e.symbols.length === 0)) issues.push('proofread_no_symbols');
            break;
        }
        case 'hot-text': {
            const count = parseHotTextFragments(q.hotTextPassage ?? '').filter((s) => s.type === 'fragment').length;
            if (count === 0) issues.push('no_fragments');
            else if (!(q.hotTextCorrectIndices ?? []).some((i) => i >= 0 && i < count))
                issues.push('no_correct_fragment');
            break;
        }
        case 'sentence-builder':
            if (!(q.sentenceTargets ?? []).some((s) => builderTargetTiles(q, s).length > 1))
                issues.push('no_target_sentence');
            break;
        case 'key-word-transformation':
            if (isBlank(q.keyWord)) issues.push('no_key_word');
            if (isSentenceCombining(q) && (q.combineSources ?? []).filter((s) => !isBlank(s)).length < 2)
                issues.push('too_few_combine_sources');
            if (!(q.expectedAnswers ?? []).some((a) => !isBlank(a)) && isBlank(q.expectedAnswer))
                issues.push('no_model_answer');
            break;
        case 'translation':
            if (isBlank(stripHtmlTags(q.translationSource ?? ''))) issues.push('no_translation_source');
            if (translationChunkSets(q).length === 0) issues.push('no_model_answer');
            break;
        case 'marking-points':
        case 'dictogloss':
            if (q.type === 'dictogloss' && q.dictoglossSource === 'text') {
                if (isBlank(q.mediationTask)) issues.push('no_mediation_task');
            } else if (q.type === 'dictogloss' && isBlank(q.audioUrl) && isBlank(q.spokenText))
                issues.push('no_dictogloss_text');
            if (usableMarkingPoints(q).length === 0) issues.push('no_marking_points');
            else if ((q.markingPoints ?? []).some((point) => point.accept.every(isBlank)))
                issues.push('empty_marking_point');
            break;
        case 'can-do-rating':
            if (!(q.canDoDescriptors ?? []).length) issues.push('no_can_do_statements');
            break;
        case 'rating-scale': {
            const spec = q.ratingScale;
            if (!(spec?.statements ?? []).some((s) => !isBlank(s.text))) issues.push('no_rating_statements');
            if (isBlank(spec?.anchors.low) || isBlank(spec?.anchors.high)) issues.push('rating_scale_no_anchors');
            break;
        }
        case 'dictation':
            if (isBlank(q.dictationText)) issues.push('no_model_answer');
            break;
        case 'matching': {
            const pairs = q.matchingPairs ?? [];
            if (pairs.length < 2) issues.push('too_few_pairs');
            if (pairs.some((p) => isBlank(p.left) || isBlank(p.right))) issues.push('empty_pair');
            break;
        }
        case 'ordering': {
            const items = q.orderItems ?? [];
            if (items.length < 2) issues.push('too_few_items');
            if (items.some((i) => isBlank(i.text))) issues.push('empty_item');
            break;
        }
        case 'categorize': {
            const categories = q.categories ?? [];
            const items = q.categorizeItems ?? [];
            if (categories.filter((c) => !isBlank(c.label)).length < 2) issues.push('no_categories');
            if (items.length === 0) issues.push('too_few_items');
            else if (items.some((i) => isBlank(i.text) || !categories.some((c) => c.id === i.categoryId)))
                issues.push('empty_item');
            break;
        }
        case 'two-part':
            for (const part of TWO_PART_KEYS) {
                if (testQuestionIssues(twoPartSubQuestion(q, part)).length > 0)
                    issues.push(`two_part_${part}_incomplete`);
            }
            break;
        case 'read-aloud':
            if (isBlank(q.readAloudPassage)) issues.push('no_read_aloud_passage');
            break;
        case 'number-line': {
            const scale = q.numberLine;
            const targets = (q.numberLineTargets ?? []).filter(
                (target) => typeof target.value === 'number' && Number.isFinite(target.value)
            );
            if (!scale || !(scale.max > scale.min)) issues.push('number_line_no_range');
            if (targets.length === 0) issues.push('number_line_no_targets');
            else if (
                scale &&
                scale.max > scale.min &&
                targets.some((t) => t.value! < scale.min || t.value! > scale.max)
            )
                issues.push('number_line_target_off_scale');
            break;
        }
        case 'image-label': {
            const zones = q.imageLabelZones ?? [];
            if (isBlank(q.imageUrl)) issues.push('no_image_label_image');
            if (zones.length === 0) {
                issues.push('no_image_label_zones');
                break;
            }
            if (zones.some((zone) => isBlank(zone.altText))) issues.push('image_label_zone_no_alt');
            if (q.imageLabelMode === 'hotspot') {
                if (!zones.some((zone) => zone.isTarget)) issues.push('no_image_label_target');
            } else if (zones.some((zone) => isBlank(zone.correctLabel))) {
                issues.push('image_label_zone_no_label');
            }
            if (overlappingZones(zones).length > 0) issues.push('image_label_zones_overlap');
            break;
        }
        case 'elicited-imitation': {
            const all = q.eiSentences ?? [];
            if (all.every((s) => isBlank(s.text))) issues.push('ei_no_sentences');
            else if (all.some((s) => isBlank(s.text))) issues.push('ei_sentence_no_text');
            break;
        }
        case 'rate-sample': {
            const spec = q.rateSample;
            if (!spec || spec.criteria.length === 0) issues.push('rate_sample_no_rubric');
            else if (spec.criteria.some((c) => !spec.reference?.some((r) => r.criterionId === c.id)))
                issues.push('rate_sample_no_reference');
            if (isBlankHtml(spec?.sampleHtml) && !q.audioUrl) issues.push('rate_sample_no_sample');
            break;
        }
        case 'grammaticality-judgement': {
            const items = (q.gjtItems ?? []).filter((item) => !isBlank(item.sentence));
            if (items.length < 2) issues.push('gjt_too_few_items');
            if (items.some((item) => item.grammatical === undefined)) issues.push('gjt_no_verdict');
            if (
                q.gjtCorrect &&
                items.some((item) => item.grammatical === false && !(item.corrections ?? []).some((c) => !isBlank(c)))
            )
                issues.push('gjt_no_correction');
            break;
        }
        case 'vocab-checklist': {
            const words = (q.vocabChecklistItems ?? []).filter((item) => !isBlank(item.word));
            if (!words.some((item) => !item.pseudo)) issues.push('no_vocab_words');
            if (!words.some((item) => item.pseudo)) issues.push('no_pseudowords');
            const seen = new Set<string>();
            if (
                words.some((item) => {
                    const key = item.word.trim().toLowerCase();
                    if (seen.has(key)) return true;
                    seen.add(key);
                    return false;
                })
            )
                issues.push('duplicate_vocab_word');
            break;
        }
        case 'numeric':
            if (typeof q.expectedNumericValue !== 'number' || !Number.isFinite(q.expectedNumericValue))
                issues.push('no_numeric_answer');
            break;
    }
    return issues;
}

/** A text-source dictogloss (mediation) is read from its section's passage, so it needs a section with text. */
function lacksMediationPassage(q: TestQuestion, sections: TestSection[]): boolean {
    if (q.type !== 'dictogloss' || q.dictoglossSource !== 'text') return false;
    const section = sections.find((s) => s.id === q.sectionId);
    return !section || isBlankHtml(section.content);
}

/** Every incomplete question of a test, numbered in the order given. */
export function testIssues(questions: TestQuestion[], sections: TestSection[] = []): TestIssueEntry[] {
    return questions.flatMap((q, i) => {
        const issues = testQuestionIssues(q);
        if (lacksMediationPassage(q, sections)) issues.push('no_mediation_passage');
        return issues.length > 0 ? [{ number: i + 1, questionId: q.id, issues }] : [];
    });
}

/** Why a test can't be handed out yet; a placement generator test draws its questions from the bank, so only its own questions are checked otherwise. */
export function testAssignBlockers(
    test: Pick<Test, 'questions' | 'mode' | 'placementEngine'> & { sections?: TestSection[] }
): {
    noQuestions: boolean;
    entries: TestIssueEntry[];
} {
    if (test.mode === 'placement' && test.placementEngine === 'generator') return { noQuestions: false, entries: [] };
    return { noQuestions: test.questions.length === 0, entries: testIssues(test.questions, test.sections) };
}
