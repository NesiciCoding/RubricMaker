import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translationChunkSpans } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';
import type { PartCreditChoices } from '../../utils/answerKeyParts';
import PartCreditButton from './PartCreditButton';
import { PART_TONES, partVerdict } from './partVerdict';

interface Props {
    question: TestQuestion;
    response: string;
    /** Credit (0 or 1) the teacher chose per chunk, shown instead of the auto-score. */
    partCredits?: PartCreditChoices;
    /** Makes the student's words for a missing chunk clickable, so the teacher can accept them. */
    onPartClick?: (partId: string, currentCredit: number) => void;
}

/** A translation answer followed by each chunk of the closest accepted answer, found or missing. */
export default function TranslationChunkList({ question, response, partCredits, onPartClick }: Props) {
    const { t } = useTranslation();
    const spans = translationChunkSpans(question, response);
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span>{response.trim() || '___'}</span>
            {spans.length > 0 && (
                <ul
                    aria-label={t('tests.results.translation_chunks_label')}
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: 0, padding: 0, listStyle: 'none' }}
                >
                    {spans.map((span) => {
                        const id = `${span.answerIndex}:${span.chunkIndex}`;
                        const chosen = partCredits?.[id];
                        const ok = (chosen ?? (span.found ? 1 : 0)) >= 1;
                        const tone = ok ? 'var(--green-text)' : 'var(--red-text)';
                        const Icon = ok ? Check : X;
                        const decidable = !!onPartClick && !span.found && span.given !== '';
                        const credit = chosen ?? 0;
                        return (
                            <li
                                key={id}
                                data-chunk-found={ok}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '0 8px',
                                    borderRadius: 999,
                                    border: `1px solid ${tone}`,
                                    color: tone,
                                    fontSize: '0.85rem',
                                }}
                            >
                                <Icon size={12} aria-hidden="true" />
                                <span className="sr-only">
                                    {ok ? t('tests.results.chunk_found') : t('tests.results.chunk_missing')}{' '}
                                </span>
                                {span.wordings.join(' / ')}
                                {span.found && span.viaTolerance && (
                                    <span title={t('tests.results.chunk_via_tolerance')}>≈</span>
                                )}
                                {decidable && (
                                    <>
                                        <span aria-hidden="true">→</span>
                                        <PartCreditButton
                                            credit={credit}
                                            hint={t('tests.queue.chunk_click_hint')}
                                            style={{
                                                padding: '0 6px',
                                                borderRadius: 999,
                                                border: `1px solid ${PART_TONES[partVerdict(credit)]}`,
                                                background: `color-mix(in srgb, ${PART_TONES[partVerdict(credit)]} 22%, transparent)`,
                                                color: 'var(--text)',
                                            }}
                                            onClick={() => onPartClick(id, credit)}
                                        >
                                            {span.given}
                                        </PartCreditButton>
                                    </>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
