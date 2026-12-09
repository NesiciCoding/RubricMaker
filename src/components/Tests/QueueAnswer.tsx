import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReadingMark, TestQuestion } from '../../types';
import { gapCorrectAnswers, renderClozeSegments } from '../../utils/clozeParse';
import { stripHtmlTags } from '../../utils/exportDataPrep';
import { parseClozeAnswers, parsePlacedWords } from '../../utils/answerResponseParsers';
import {
    builderTargetTiles,
    clozeGapsOverLimit,
    compositePartCorrectness,
} from '../../../supabase/functions/_shared/testScoring';
import { TWO_PART_KEYS, twoPartSubQuestion, twoPartSubValue } from '../../utils/twoPart';
import { adoptionUnitFor, type PartCreditChoices } from '../../utils/answerKeyParts';
import { formatCorrectAnswer, formatGivenAnswer } from '../../utils/testAnswerText';
import ParadigmResponseTable from './ParadigmResponseTable';
import PartCreditButton from './PartCreditButton';
import TranslationChunkList from './TranslationChunkList';
import MarkingPointsAnswer from './MarkingPointsAnswer';
import DictoglossResult from './DictoglossResult';
import ImageLabelResult from './ImageLabelResult';
import NumberLineResult from './NumberLineResult';
import RateSampleResult from './RateSampleResult';
import GjtResult from './GjtResult';
import VocabProfileTable from './VocabProfileTable';
import ReadAloudMarker from './ReadAloudMarker';
import EiMarker from './EiMarker';
import { PART_TONES, partVerdict } from './partVerdict';

const PILL: CSSProperties = {
    display: 'inline-block',
    margin: '0 4px',
    padding: '0 8px',
    borderRadius: 999,
    border: '1px solid var(--accent)',
    background: 'color-mix(in srgb, var(--accent) 12%, transparent)',
    fontWeight: 600,
    lineHeight: 1.9,
};

const BLANK_PILL: CSSProperties = {
    ...PILL,
    border: '1px dashed var(--border)',
    background: 'transparent',
    color: 'var(--text-muted)',
    fontWeight: 400,
};

const CLOZE_TYPES: ReadonlySet<TestQuestion['type']> = new Set(['cloze', 'cloze-dropdown', 'cloze-bank']);

interface Props {
    question: TestQuestion;
    /** The stored student response; omit it to render the model answer instead. */
    response?: string;
    /** Credit (0–1) the teacher chose per part (a gap's index, a cell's key), shown instead of the auto-score. */
    partCredits?: PartCreditChoices;
    /** Makes answered parts the auto-score did not accept clickable, so the teacher can set their credit. */
    onPartClick?: (partId: string, currentCredit: number) => void;
    /** Read-aloud miscue marks to show; with onReadingChange the teacher can edit them. */
    reading?: { marks: ReadingMark[]; lastWordIndex?: number; eiMarks?: Record<string, number> };
    onReadingChange?: (marks: ReadingMark[], lastWordIndex: number | undefined) => void;
    /** Elicited imitation: the teacher's 0–4 marks per sentence; with onEiChange they can be edited. */
    onEiChange?: (marks: Record<string, number>) => void;
}

/**
 * Grading-queue rendering of one answer. Cloze gaps and sentence-builder tiles become inline pills so a
 * stored JSON response never reaches the teacher as raw `{"0":"went"}` / `["The","cat"]` text.
 */
export default function QueueAnswer({
    question,
    response,
    partCredits,
    onPartClick,
    reading,
    onReadingChange,
    onEiChange,
}: Props) {
    const { t } = useTranslation();
    if (CLOZE_TYPES.has(question.type)) {
        const segments = renderClozeSegments(stripHtmlTags(question.prompt));
        const answers = response === undefined ? {} : parseClozeAnswers(response);
        // Colouring needs an answer model for every gap, otherwise "wrong" would just mean "not keyed yet".
        const parts = response === undefined ? null : adoptionUnitFor(question)?.partsOf(question, response);
        const credits = parts && new Map(parts.map((part) => [part.id, part.autoCredit]));
        // Over the word limit is wrong by the rule, so adopting such an answer could never earn credit.
        const overLimit = response === undefined ? [] : clozeGapsOverLimit(question, response);
        return (
            <p style={{ margin: 0, lineHeight: 2.4 }}>
                {segments.map((segment, i) => {
                    if (segment.type === 'text') return <span key={i}>{segment.text}</span>;
                    const given = (answers[segment.gap.index] ?? '').trim();
                    const text =
                        response === undefined
                            ? gapCorrectAnswers(segment.gap, question.type === 'cloze-dropdown').join(' / ') || '___'
                            : given || '___';
                    const partId = String(segment.gap.index);
                    const autoCredit = credits?.get(partId);
                    const credit = partCredits?.[partId] ?? autoCredit;
                    const verdict = credit === undefined ? undefined : partVerdict(credit);
                    const base = response === undefined || given ? PILL : BLANK_PILL;
                    const style: CSSProperties = verdict
                        ? {
                              ...base,
                              border: `1px ${given ? 'solid' : 'dashed'} ${PART_TONES[verdict]}`,
                              background: `color-mix(in srgb, ${PART_TONES[verdict]} 22%, transparent)`,
                              color: 'var(--text)',
                          }
                        : base;
                    const over = overLimit[segment.gap.index] === true;
                    const title = over
                        ? t('tests.queue.gap_over_limit')
                        : verdict
                          ? t(`tests.queue.gap_${verdict}`)
                          : undefined;
                    if (
                        onPartClick &&
                        given &&
                        !over &&
                        autoCredit !== undefined &&
                        autoCredit < 1 &&
                        credit !== undefined
                    ) {
                        return (
                            <PartCreditButton
                                key={i}
                                credit={credit}
                                hint={t('tests.queue.gap_click_hint')}
                                style={style}
                                onClick={() => onPartClick(partId, credit)}
                            >
                                {text}
                            </PartCreditButton>
                        );
                    }
                    return (
                        <span
                            key={i}
                            style={style}
                            data-gap-verdict={verdict}
                            data-gap-over-limit={over || undefined}
                            title={title}
                        >
                            {text}
                            {over && <span className="sr-only"> ({t('tests.queue.gap_over_limit')})</span>}
                        </span>
                    );
                })}
            </p>
        );
    }

    if (question.type === 'paradigm-table') {
        return (
            <ParadigmResponseTable
                question={question}
                response={response}
                partCredits={partCredits}
                onPartClick={onPartClick}
            />
        );
    }

    if (question.type === 'translation' && response !== undefined) {
        return (
            <TranslationChunkList
                question={question}
                response={response}
                partCredits={partCredits}
                onPartClick={onPartClick}
            />
        );
    }

    if (question.type === 'rate-sample' && response !== undefined) {
        return <RateSampleResult question={question} response={response} />;
    }

    if (question.type === 'grammaticality-judgement' && response !== undefined) {
        return <GjtResult question={question} response={response} />;
    }

    if (question.type === 'number-line' && response !== undefined) {
        return <NumberLineResult question={question} response={response} />;
    }

    if (question.type === 'image-label' && response !== undefined) {
        return <ImageLabelResult question={question} response={response} />;
    }

    if (question.type === 'dictogloss' && response !== undefined) {
        return (
            <DictoglossResult
                question={question}
                response={response}
                partCredits={partCredits}
                onPartClick={onPartClick}
            />
        );
    }

    if (question.type === 'marking-points' && response !== undefined) {
        return (
            <MarkingPointsAnswer
                question={question}
                response={response}
                partCredits={partCredits}
                onPartClick={onPartClick}
            />
        );
    }

    if (question.type === 'elicited-imitation') {
        return (
            <EiMarker question={question} response={response} marks={reading?.eiMarks ?? {}} onChange={onEiChange} />
        );
    }

    if (question.type === 'read-aloud') {
        return (
            <ReadAloudMarker
                question={question}
                response={response}
                marks={reading?.marks ?? []}
                lastWordIndex={reading?.lastWordIndex}
                onChange={onReadingChange}
            />
        );
    }

    if (question.type === 'vocab-checklist') {
        return <VocabProfileTable question={question} response={response ?? ''} showWords />;
    }

    if (question.type === 'two-part') {
        const correctness = response === undefined ? null : compositePartCorrectness(question, response);
        return (
            <div style={{ display: 'grid', gap: 6 }}>
                {TWO_PART_KEYS.map((part) => {
                    const sub = twoPartSubQuestion(question, part);
                    const value = response === undefined ? undefined : twoPartSubValue(question, response, part);
                    const verdict = correctness ? partVerdict(correctness[part]) : undefined;
                    return (
                        <div
                            key={part}
                            data-two-part-verdict={verdict}
                            style={{
                                display: 'flex',
                                gap: 8,
                                alignItems: 'baseline',
                                paddingLeft: 8,
                                borderLeft: `3px solid ${verdict ? PART_TONES[verdict] : 'var(--border)'}`,
                            }}
                        >
                            <span className="text-muted text-xs" style={{ fontWeight: 600 }}>
                                {t(`tests.taking.two_part_${part}`)}
                            </span>
                            {value === '' ? (
                                <span style={BLANK_PILL}>___</span>
                            ) : (
                                <QueueAnswer question={sub} response={value} />
                            )}
                        </div>
                    );
                })}
            </div>
        );
    }

    if (question.type === 'sentence-builder') {
        const rows =
            response === undefined
                ? (question.sentenceTargets ?? []).map((target) => builderTargetTiles(question, target))
                : [parsePlacedWords(response)];
        return (
            <>
                {rows.map((words, rowIndex) => (
                    <div
                        key={rowIndex}
                        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: rowIndex === 0 ? 0 : 6 }}
                    >
                        {words.length === 0 ? (
                            <span style={BLANK_PILL}>___</span>
                        ) : (
                            words.map((word, i) => (
                                <span key={i} style={PILL}>
                                    {word}
                                </span>
                            ))
                        )}
                    </div>
                ))}
            </>
        );
    }

    if (response === undefined) {
        const model = formatCorrectAnswer(question);
        if (model.trim() !== '') return <span>{model}</span>;
        const accepted = question.expectedAnswers ?? (question.expectedAnswer ? [question.expectedAnswer] : []);
        return <span>{accepted.map(stripHtmlTags).join(' / ')}</span>;
    }

    return <span>{formatGivenAnswer(question, { questionId: question.id, response })}</span>;
}
