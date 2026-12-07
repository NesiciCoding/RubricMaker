import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import CefrBadge from '../CEFR/CefrBadge';
import { CONFIDENCE_LABEL_KEYS, CONFIDENCE_LEVELS, canDoText, parseCanDoRatings } from '../../utils/canDoRating';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
}

/** Each Can-Do statement in the student's interface language, rated on the four-point confidence scale. */
export default function CanDoRatingAnswer({ question, value, onChange }: Props) {
    const { t, i18n } = useTranslation();
    const ratings = parseCanDoRatings(value);
    const descriptors = question.canDoDescriptors ?? [];
    if (descriptors.length === 0) {
        return <p className="text-muted">{t('tests.taking.can_do_empty')}</p>;
    }
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {descriptors.map((descriptor) => {
                const current = ratings[descriptor.descriptorId];
                const text = canDoText(descriptor, i18n.language);
                return (
                    <fieldset
                        key={descriptor.descriptorId}
                        style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', margin: 0 }}
                    >
                        <legend style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 4px' }}>
                            <CefrBadge level={descriptor.level} size="sm" />
                            <span style={{ color: 'var(--text)', lineHeight: 1.5 }}>{text}</span>
                        </legend>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {CONFIDENCE_LEVELS.map((level) => {
                                const selected = current === level;
                                return (
                                    <label
                                        key={level}
                                        style={{
                                            flex: '1 1 90px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: 6,
                                            minHeight: 44,
                                            padding: '6px 8px',
                                            borderRadius: 6,
                                            border: `1px solid ${selected ? 'var(--accent)' : 'var(--border)'}`,
                                            background: selected
                                                ? 'color-mix(in srgb, var(--accent) 12%, transparent)'
                                                : 'var(--bg)',
                                            color: 'var(--text)',
                                            fontWeight: selected ? 700 : 400,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        <input
                                            type="radio"
                                            name={`can-do-${question.id}-${descriptor.descriptorId}`}
                                            checked={selected}
                                            onChange={() =>
                                                onChange(
                                                    JSON.stringify({ ...ratings, [descriptor.descriptorId]: level })
                                                )
                                            }
                                        />
                                        {t(CONFIDENCE_LABEL_KEYS[level])}
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>
                );
            })}
        </div>
    );
}
