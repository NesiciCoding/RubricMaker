import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translationChunkSets, translationMarks } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    response: string;
}

/** A translation answer followed by each chunk of the closest accepted answer, found or missing. */
export default function TranslationChunkList({ question, response }: Props) {
    const { t } = useTranslation();
    const marks = translationMarks(question, response);
    const chunks = translationChunkSets(question)[marks.setIndex] ?? [];
    const found = new Map(marks.matches.map((m) => [m.pointId, m]));
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span>{response.trim() || '___'}</span>
            {chunks.length > 0 && (
                <ul
                    aria-label={t('tests.results.translation_chunks_label')}
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: 0, padding: 0, listStyle: 'none' }}
                >
                    {chunks.map((wordings, i) => {
                        const match = found.get(String(i));
                        const ok = !!match?.found;
                        const tone = ok ? 'var(--green-text)' : 'var(--red-text)';
                        const Icon = ok ? Check : X;
                        return (
                            <li
                                key={i}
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
                                {wordings.join(' / ')}
                                {ok && match?.viaTolerance && (
                                    <span title={t('tests.results.chunk_via_tolerance')}>≈</span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
