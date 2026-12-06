import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import { gapCorrectAnswers, parseClozeGaps, renderClozeSegments } from '../../utils/clozeParse';
import { stripHtmlTags } from '../../utils/exportDataPrep';
import { parseClozeAnswers, parsePlacedWords } from '../../utils/answerResponseParsers';
import { builderTargetTiles, clozeGapCredits } from '../../../supabase/functions/_shared/testScoring';
import { formatCorrectAnswer, formatGivenAnswer } from '../../utils/testAnswerText';
import ParadigmResponseTable from './ParadigmResponseTable';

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

const GAP_TONES = {
    correct: 'var(--green)',
    partial: 'var(--yellow)',
    wrong: 'var(--red)',
} as const;

type GapVerdict = keyof typeof GAP_TONES;

function gapVerdict(credit: number): GapVerdict {
    return credit >= 1 ? 'correct' : credit > 0 ? 'partial' : 'wrong';
}

const CLOZE_TYPES: ReadonlySet<TestQuestion['type']> = new Set(['cloze', 'cloze-dropdown', 'cloze-bank']);

interface Props {
    question: TestQuestion;
    /** The stored student response; omit it to render the model answer instead. */
    response?: string;
    /** Credit (0–1) the teacher chose per gap index, shown instead of the auto-score for that gap. */
    gapCredits?: Record<number, number>;
    /** Makes wrong gaps clickable so the teacher can cycle the credit they deserve. */
    onGapClick?: (gapIndex: number, currentCredit: number) => void;
}

/**
 * Grading-queue rendering of one answer. Cloze gaps and sentence-builder tiles become inline pills so a
 * stored JSON response never reaches the teacher as raw `{"0":"went"}` / `["The","cat"]` text.
 */
export default function QueueAnswer({ question, response, gapCredits, onGapClick }: Props) {
    const { t } = useTranslation();
    if (CLOZE_TYPES.has(question.type)) {
        const segments = renderClozeSegments(stripHtmlTags(question.prompt));
        const answers = response === undefined ? {} : parseClozeAnswers(response);
        const gaps = parseClozeGaps(question.prompt);
        // Colouring needs an answer model for every gap, otherwise "wrong" would just mean "not keyed yet".
        const gapScores =
            response !== undefined && gaps.length > 0 && gaps.every((g) => g.alternatives.length > 0)
                ? clozeGapCredits(question, response)
                : undefined;
        const credits = gapScores && new Map(gaps.map((gap, i) => [gap.index, gapScores[i]]));
        return (
            <p style={{ margin: 0, lineHeight: 2.4 }}>
                {segments.map((segment, i) => {
                    if (segment.type === 'text') return <span key={i}>{segment.text}</span>;
                    const given = (answers[segment.gap.index] ?? '').trim();
                    const text =
                        response === undefined
                            ? gapCorrectAnswers(segment.gap, question.type === 'cloze-dropdown').join(' / ') || '___'
                            : given || '___';
                    const autoCredit = credits?.get(segment.gap.index);
                    const credit = gapCredits?.[segment.gap.index] ?? autoCredit;
                    const verdict = credit === undefined ? undefined : gapVerdict(credit);
                    const base = response === undefined || given ? PILL : BLANK_PILL;
                    const style: CSSProperties = verdict
                        ? {
                              ...base,
                              border: `1px ${given ? 'solid' : 'dashed'} ${GAP_TONES[verdict]}`,
                              background: `color-mix(in srgb, ${GAP_TONES[verdict]} 22%, transparent)`,
                              color: 'var(--text)',
                          }
                        : base;
                    const title = verdict ? t(`tests.queue.gap_${verdict}`) : undefined;
                    if (onGapClick && given && autoCredit !== undefined && autoCredit < 1 && credit !== undefined) {
                        return (
                            <button
                                key={i}
                                type="button"
                                style={{ ...style, font: 'inherit', fontWeight: 600, cursor: 'pointer' }}
                                data-gap-verdict={verdict}
                                title={`${title} — ${t('tests.queue.gap_click_hint')}`}
                                onClick={() => onGapClick(segment.gap.index, credit)}
                            >
                                {text}
                            </button>
                        );
                    }
                    return (
                        <span key={i} style={style} data-gap-verdict={verdict} title={title}>
                            {text}
                        </span>
                    );
                })}
            </p>
        );
    }

    if (question.type === 'paradigm-table') return <ParadigmResponseTable question={question} response={response} />;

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
