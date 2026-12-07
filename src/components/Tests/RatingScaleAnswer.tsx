import { useTranslation } from 'react-i18next';
import { EyeOff } from 'lucide-react';
import type { TestQuestion } from '../../types';
import {
    RATING_COMMENT_MAX,
    parseRatingScaleResponse,
    ratingAnchor,
    serializeRatingScaleResponse,
} from '../../utils/ratingScale';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    lang?: string;
}

/** Each statement as its own labelled radio group on the questionnaire's scale, with an optional comment. */
export default function RatingScaleAnswer({ question, value, onChange, lang }: Props) {
    const { t } = useTranslation();
    const spec = question.ratingScale;
    const statements = (spec?.statements ?? []).filter((s) => s.text.trim());
    if (!spec || statements.length === 0) {
        return <p className="text-muted">{t('tests.taking.rating_scale_empty')}</p>;
    }
    const response = parseRatingScaleResponse(value);
    const save = (next: typeof response) => onChange(serializeRatingScaleResponse(next));
    const points = Array.from({ length: spec.points }, (_, i) => i + 1);
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {spec.anonymous && (
                <p
                    className="text-sm"
                    style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0, color: 'var(--text-muted)' }}
                >
                    <EyeOff size={14} aria-hidden="true" />
                    {t('tests.taking.rating_scale_anonymous')}
                </p>
            )}
            {statements.map((statement, index) => {
                const current = response.ratings[statement.id];
                const commentId = `rating-comment-${question.id}-${statement.id}`;
                return (
                    <fieldset
                        key={statement.id}
                        style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', margin: 0 }}
                    >
                        <legend lang={lang} style={{ padding: '0 4px', color: 'var(--text)', lineHeight: 1.5 }}>
                            <span className="sr-only">
                                {t('tests.taking.rating_scale_statement', { number: index + 1 })}{' '}
                            </span>
                            {statement.text}
                        </legend>
                        <div style={{ display: 'flex', gap: 6 }}>
                            {points.map((point) => {
                                const selected = current === point;
                                const anchor = ratingAnchor(spec, point);
                                return (
                                    <label
                                        key={point}
                                        style={{
                                            flex: '1 1 0',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            justifyContent: 'flex-start',
                                            gap: 2,
                                            minHeight: 44,
                                            minWidth: 44,
                                            padding: '6px 4px',
                                            borderRadius: 6,
                                            border: `1px solid ${selected ? 'var(--accent)' : 'var(--border)'}`,
                                            background: selected
                                                ? 'color-mix(in srgb, var(--accent) 12%, transparent)'
                                                : 'var(--bg)',
                                            color: 'var(--text)',
                                            fontWeight: selected ? 700 : 400,
                                            cursor: 'pointer',
                                            textAlign: 'center',
                                        }}
                                    >
                                        <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                            <input
                                                type="radio"
                                                name={`rating-${question.id}-${statement.id}`}
                                                checked={selected}
                                                onChange={() =>
                                                    save({
                                                        ...response,
                                                        ratings: { ...response.ratings, [statement.id]: point },
                                                    })
                                                }
                                            />
                                            {point}
                                        </span>
                                        {anchor && (
                                            <span lang={lang} className="text-xs" style={{ lineHeight: 1.3 }}>
                                                {anchor}
                                            </span>
                                        )}
                                    </label>
                                );
                            })}
                        </div>
                        {spec.allowComment && (
                            <div style={{ marginTop: 8 }}>
                                <label htmlFor={commentId} className="text-sm" style={{ display: 'block' }}>
                                    {t('tests.taking.rating_scale_comment')}
                                </label>
                                <textarea
                                    id={commentId}
                                    rows={2}
                                    maxLength={RATING_COMMENT_MAX}
                                    lang={lang}
                                    value={response.comments[statement.id] ?? ''}
                                    onChange={(e) =>
                                        save({
                                            ...response,
                                            comments: { ...response.comments, [statement.id]: e.target.value },
                                        })
                                    }
                                    style={{ width: '100%' }}
                                />
                            </div>
                        )}
                    </fieldset>
                );
            })}
        </div>
    );
}
