import { useRef, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { markingPointSpans, usableMarkingPoints } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';
import { markingPhrasePartId, markingPointChoice, type PartCreditChoices } from '../../utils/answerKeyParts';
import PartCreditButton from './PartCreditButton';
import { PART_TONES, partVerdict } from './partVerdict';

interface Props {
    question: TestQuestion;
    response: string;
    /** Credit (0–1) the teacher chose per point, shown instead of the auto-score. */
    partCredits?: PartCreditChoices;
    /** Makes every point clickable; a missed point takes the words the teacher selected in the answer. */
    onPartClick?: (partId: string, currentCredit: number) => void;
}

/** The text selected inside `container`, or '' when the selection is elsewhere or empty. */
function selectionInside(container: HTMLElement | null): string {
    const selection = typeof window === 'undefined' ? null : window.getSelection();
    if (!container || !selection || selection.isCollapsed || selection.rangeCount === 0) return '';
    const range = selection.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return '';
    return selection.toString().replace(/\s+/g, ' ').trim();
}

/** A written answer with each found marking point highlighted, followed by every point, found or missed. */
export default function MarkingPointsAnswer({ question, response, partCredits, onPartClick }: Props) {
    const { t } = useTranslation();
    const answerRef = useRef<HTMLParagraphElement>(null);
    const points = usableMarkingPoints(question);
    const labels = new Map((question.markingPoints ?? []).map((p) => [p.id, p.label?.trim() || p.accept[0] || '']));
    const numbers = new Map(points.map((p, i) => [p.id, i + 1]));
    const spans = markingPointSpans(question, response);

    const text: ReactNode[] = [];
    let cursor = 0;
    spans.forEach((span) => {
        if (span.start < cursor) return;
        if (span.start > cursor) text.push(response.slice(cursor, span.start));
        const number = numbers.get(span.pointId);
        text.push(
            <mark
                key={span.start}
                data-marking-point={span.pointId}
                style={{
                    background: `color-mix(in srgb, ${span.negated ? PART_TONES.partial : PART_TONES.correct} 30%, transparent)`,
                    color: 'var(--text)',
                    borderRadius: 3,
                    padding: '0 2px',
                }}
            >
                {response.slice(span.start, span.end)}
                <sup aria-label={t('tests.results.marking_point_number', { number })}>{number}</sup>
            </mark>
        );
        cursor = span.end;
    });
    if (cursor < response.length) text.push(response.slice(cursor));

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <p ref={answerRef} style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                {response.trim() ? text : '___'}
            </p>
            {points.length > 0 && (
                <ul
                    aria-label={t('tests.results.marking_points_label')}
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        margin: 0,
                        padding: 0,
                        listStyle: 'none',
                    }}
                >
                    {points.map((point) => {
                        const span = spans.find((s) => s.pointId === point.id);
                        const chosen = markingPointChoice(partCredits, point.id);
                        const credit = chosen ?? (span ? 1 : 0);
                        const verdict = partVerdict(credit);
                        const Icon = credit > 0 ? Check : X;
                        const label = (
                            <>
                                {numbers.get(point.id)}. {labels.get(point.id)}
                            </>
                        );
                        return (
                            <li
                                key={point.id}
                                data-point-found={!!span}
                                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.9rem' }}
                            >
                                <Icon size={14} aria-hidden="true" style={{ color: PART_TONES[verdict] }} />
                                <span className="sr-only">
                                    {span ? t('tests.results.point_found') : t('tests.results.point_missing')}{' '}
                                </span>
                                {onPartClick ? (
                                    <PartCreditButton
                                        credit={credit}
                                        hint={t(
                                            span
                                                ? 'tests.queue.marking_point_click_hint'
                                                : 'tests.queue.marking_point_select_hint'
                                        )}
                                        keepSelection
                                        style={{
                                            padding: '0 8px',
                                            borderRadius: 999,
                                            border: `1px solid ${PART_TONES[verdict]}`,
                                            background: `color-mix(in srgb, ${PART_TONES[verdict]} 22%, transparent)`,
                                            color: 'var(--text)',
                                        }}
                                        onClick={() => {
                                            const phrase = span ? '' : selectionInside(answerRef.current);
                                            onPartClick(
                                                phrase ? markingPhrasePartId(point.id, phrase) : point.id,
                                                credit
                                            );
                                        }}
                                    >
                                        {label}
                                    </PartCreditButton>
                                ) : (
                                    <span>{label}</span>
                                )}
                                {span?.negated && (
                                    <span className="badge badge-yellow">{t('tests.results.point_negated')}</span>
                                )}
                                {span?.viaTolerance && <span title={t('tests.results.chunk_via_tolerance')}>≈</span>}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
