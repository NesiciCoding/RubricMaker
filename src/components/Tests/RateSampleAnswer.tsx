import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import RichContent from '../Editor/RichContent';
import { parseRateSampleResponse, type RateSampleResponse } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    lang?: string;
}

const encode = (response: RateSampleResponse) => JSON.stringify(response);

/** The student reads the sample (the question's clip plays above it), then picks a level for each criterion of the rubric. */
export default function RateSampleAnswer({ question, value, onChange, lang }: Props) {
    const { t } = useTranslation();
    const id = useId();
    const spec = question.rateSample;
    const response = parseRateSampleResponse(value);
    if (!spec || spec.criteria.length === 0) return null;
    const explained = spec.criteria.find((criterion) => criterion.id === spec.explainCriterionId);
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {spec.sampleHtml && (
                <section aria-label={t('tests.taking.rate_sample_label')}>
                    <RichContent html={spec.sampleHtml} className="rm-question-prompt" lang={lang ?? 'en'} />
                </section>
            )}
            {spec.criteria.map((criterion) => (
                <fieldset key={criterion.id} style={{ border: 'none', padding: 0, margin: 0 }}>
                    <legend style={{ fontWeight: 600, marginBottom: 4 }}>{criterion.title}</legend>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {criterion.levels.map((level) => (
                            <label key={level.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                                <input
                                    type="radio"
                                    name={`${id}-${criterion.id}`}
                                    checked={response.ratings[criterion.id] === level.id}
                                    onChange={() =>
                                        onChange(
                                            encode({
                                                ...response,
                                                ratings: { ...response.ratings, [criterion.id]: level.id },
                                            })
                                        )
                                    }
                                />
                                <span>
                                    <strong>{level.label}</strong>
                                    {level.description ? ` — ${level.description}` : ''}
                                </span>
                            </label>
                        ))}
                    </div>
                </fieldset>
            ))}
            {explained && (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontWeight: 600 }}>
                        {t('tests.taking.rate_sample_explain', { criterion: explained.title })}
                    </span>
                    <textarea
                        rows={3}
                        lang={lang ?? 'en'}
                        value={response.explanation}
                        onChange={(e) => onChange(encode({ ...response, explanation: e.target.value }))}
                        style={{
                            width: '100%',
                            padding: '10px 14px',
                            borderRadius: 8,
                            border: '1px solid var(--border)',
                            background: 'var(--bg)',
                            color: 'var(--text)',
                            fontFamily: 'inherit',
                        }}
                    />
                </label>
            )}
        </div>
    );
}
