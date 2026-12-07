import { useTranslation } from 'react-i18next';
import type { CertaintyLevel, ConfidenceMode } from '../../types';
import { CBM_MARKS } from '../../utils/testCalc';

const LEVELS: CertaintyLevel[] = [1, 2, 3];

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

interface PickerProps {
    questionId: string;
    mode: Exclude<ConfidenceMode, 'off'>;
    value: CertaintyLevel | undefined;
    onChange: (level: CertaintyLevel) => void;
}

/** "How sure are you?" under a closed question: three labelled radios, with the marks at stake in 'cbm' mode. */
export function ConfidencePicker({ questionId, mode, value, onChange }: PickerProps) {
    const { t } = useTranslation();
    return (
        <fieldset
            data-testid="confidence-picker"
            style={{
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '8px 12px 10px',
                margin: '12px 0 0',
            }}
        >
            <legend style={{ padding: '0 4px', fontWeight: 600, color: 'var(--text)' }}>
                {t('tests.taking.confidence_legend')}
            </legend>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {LEVELS.map((level) => {
                    const selected = value === level;
                    return (
                        <label
                            key={level}
                            style={{
                                flex: '1 1 120px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                minHeight: 44,
                                padding: '6px 10px',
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
                                name={`confidence-${questionId}`}
                                checked={selected}
                                onChange={() => onChange(level)}
                            />
                            <span>
                                {t(`tests.taking.confidence_${level}`)}
                                {mode === 'cbm' && (
                                    <span className="text-muted text-xs" style={{ display: 'block', fontWeight: 400 }}>
                                        {t('tests.taking.confidence_marks', {
                                            right: signed(CBM_MARKS[level].correct),
                                            wrong: signed(CBM_MARKS[level].wrong),
                                        })}
                                    </span>
                                )}
                            </span>
                        </label>
                    );
                })}
            </div>
        </fieldset>
    );
}

/** The certainty-based marking rules, shown before the first answer of a 'cbm' test. */
export function CbmRulesCard() {
    const { t } = useTranslation();
    const cell = { padding: '4px 10px', textAlign: 'left' as const };
    return (
        <section
            data-testid="cbm-rules"
            aria-labelledby="cbm-rules-title"
            className="card"
            style={{ marginBottom: 16, borderLeft: '3px solid var(--accent)' }}
        >
            <h2 id="cbm-rules-title" style={{ margin: '0 0 6px', fontSize: '1rem' }}>
                {t('tests.taking.cbm_rules_title')}
            </h2>
            <p style={{ margin: '0 0 8px', fontSize: '0.875rem', color: 'var(--text)' }}>
                {t('tests.taking.cbm_rules_body')}
            </p>
            <table style={{ borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                        <th style={cell}>{t('tests.taking.cbm_rules_level')}</th>
                        <th style={cell}>{t('tests.taking.cbm_rules_right')}</th>
                        <th style={cell}>{t('tests.taking.cbm_rules_wrong')}</th>
                    </tr>
                </thead>
                <tbody>
                    {LEVELS.map((level) => (
                        <tr key={level}>
                            <td style={cell}>{t(`tests.taking.confidence_${level}`)}</td>
                            <td style={cell}>{signed(CBM_MARKS[level].correct)}</td>
                            <td style={cell}>{signed(CBM_MARKS[level].wrong)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="text-muted text-xs" style={{ margin: '8px 0 0' }}>
                {t('tests.taking.cbm_rules_note')}
            </p>
        </section>
    );
}
