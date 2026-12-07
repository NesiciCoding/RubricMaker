import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { nanoid } from '../../utils/nanoid';
import { NUMBER_LINE_DEFAULT_BANDS } from '../../../supabase/functions/_shared/testScoring';
import HelpPopover from './HelpPopover';
import NumberLineScaleView from './NumberLineScaleView';
import type { NumberLineBand, NumberLineScale, NumberLineTarget, TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

const numberOr = (raw: string, fallback: number) => {
    const value = Number(raw);
    return raw.trim() === '' || !Number.isFinite(value) ? fallback : value;
};

const row: React.CSSProperties = { display: 'flex', alignItems: 'flex-end', gap: 8, flexWrap: 'wrap' };

/** Editor for a number line: the scale and its labels, the markers with their right values, and the credit bands. */
export default function NumberLineFields({ question, update }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const scale: NumberLineScale = question.numberLine ?? { min: 0, max: 100 };
    const labels = scale.labels ?? [];
    const targets = question.numberLineTargets ?? [];
    const bands = question.numberLineBands ?? [];

    const setScale = (patch: Partial<NumberLineScale>) => update({ numberLine: { ...scale, ...patch } });
    const setLabels = (next: NonNullable<NumberLineScale['labels']>) =>
        setScale({ labels: next.length > 0 ? next : undefined });
    const setTargets = (next: NumberLineTarget[]) => update({ numberLineTargets: next });
    const patchTarget = (targetId: string, patch: Partial<NumberLineTarget>) =>
        setTargets(targets.map((target) => (target.id === targetId ? { ...target, ...patch } : target)));
    const setBands = (next: NumberLineBand[]) => update({ numberLineBands: next.length > 0 ? next : undefined });
    const middle = scale.min + (scale.max - scale.min) / 2;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={row}>
                {(['min', 'max', 'step'] as const).map((field) => (
                    <div key={field} style={{ width: 110 }}>
                        <label htmlFor={`number-line-${field}-${id}`}>
                            {t(`tests.number_line_${field}_label`)}
                            {field === 'min' && (
                                <>
                                    {' '}
                                    <HelpPopover title={t('tests.help.number_line_teacher_title')}>
                                        {t('tests.help.number_line_teacher_body')}
                                    </HelpPopover>
                                </>
                            )}
                        </label>
                        <input
                            id={`number-line-${field}-${id}`}
                            type="number"
                            value={scale[field] ?? ''}
                            placeholder={field === 'step' ? t('tests.number_line_step_placeholder') : undefined}
                            min={field === 'step' ? 0 : undefined}
                            onChange={(e) =>
                                field === 'step'
                                    ? setScale({
                                          step:
                                              e.target.value === '' ? undefined : Math.abs(numberOr(e.target.value, 1)),
                                      })
                                    : setScale({ [field]: numberOr(e.target.value, scale[field]) })
                            }
                        />
                    </div>
                ))}
            </div>

            {scale.max > scale.min && (
                <NumberLineScaleView
                    scale={scale}
                    markers={targets.flatMap((target, index) =>
                        target.value === undefined
                            ? []
                            : [{ key: target.id, value: target.value, text: String(index + 1), tone: 'key' as const }]
                    )}
                />
            )}

            <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
                <legend style={{ fontWeight: 600 }}>{t('tests.number_line_targets_label')}</legend>
                {targets.map((target, index) => (
                    <div key={target.id} style={row} data-number-line-target-row={index + 1}>
                        <strong style={{ alignSelf: 'center' }}>{index + 1}.</strong>
                        <div style={{ flex: '2 1 180px' }}>
                            <label htmlFor={`number-line-target-label-${target.id}`} className="text-xs">
                                {t('tests.number_line_target_label', { number: index + 1 })}
                            </label>
                            <input
                                id={`number-line-target-label-${target.id}`}
                                value={target.label ?? ''}
                                placeholder={t('tests.number_line_target_label_placeholder')}
                                onChange={(e) => patchTarget(target.id, { label: e.target.value || undefined })}
                            />
                        </div>
                        <div style={{ width: 120 }}>
                            <label htmlFor={`number-line-target-value-${target.id}`} className="text-xs">
                                {t('tests.number_line_target_value', { number: index + 1 })}
                            </label>
                            <input
                                id={`number-line-target-value-${target.id}`}
                                type="number"
                                value={target.value ?? ''}
                                onChange={(e) =>
                                    patchTarget(target.id, {
                                        value: e.target.value === '' ? undefined : numberOr(e.target.value, middle),
                                    })
                                }
                            />
                        </div>
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={t('tests.number_line_target_remove', { number: index + 1 })}
                            onClick={() => setTargets(targets.filter((other) => other.id !== target.id))}
                        >
                            <Trash2 size={14} />
                        </button>
                    </div>
                ))}
                <div>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setTargets([...targets, { id: nanoid(), value: middle }])}
                    >
                        <Plus size={14} /> {t('tests.number_line_add_target')}
                    </button>
                </div>
            </fieldset>

            <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
                <legend style={{ fontWeight: 600 }}>{t('tests.number_line_labels_label')}</legend>
                <p className="text-muted text-xs" style={{ margin: 0 }}>
                    {t('tests.number_line_labels_help')}
                </p>
                {labels.map((label, index) => (
                    <div key={index} style={row}>
                        <div style={{ width: 110 }}>
                            <label htmlFor={`number-line-label-at-${id}-${index}`} className="text-xs">
                                {t('tests.number_line_label_at', { number: index + 1 })}
                            </label>
                            <input
                                id={`number-line-label-at-${id}-${index}`}
                                type="number"
                                value={label.at}
                                onChange={(e) =>
                                    setLabels(
                                        labels.map((l, i) =>
                                            i === index ? { ...l, at: numberOr(e.target.value, l.at) } : l
                                        )
                                    )
                                }
                            />
                        </div>
                        <div style={{ flex: '1 1 160px' }}>
                            <label htmlFor={`number-line-label-text-${id}-${index}`} className="text-xs">
                                {t('tests.number_line_label_text', { number: index + 1 })}
                            </label>
                            <input
                                id={`number-line-label-text-${id}-${index}`}
                                value={label.text}
                                onChange={(e) =>
                                    setLabels(labels.map((l, i) => (i === index ? { ...l, text: e.target.value } : l)))
                                }
                            />
                        </div>
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={t('tests.number_line_label_remove', { number: index + 1 })}
                            onClick={() => setLabels(labels.filter((_, i) => i !== index))}
                        >
                            <Trash2 size={14} />
                        </button>
                    </div>
                ))}
                <div>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setLabels([...labels, { at: middle, text: '' }])}
                    >
                        <Plus size={14} /> {t('tests.number_line_add_label')}
                    </button>
                </div>
            </fieldset>

            <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
                <legend style={{ fontWeight: 600 }}>{t('tests.number_line_bands_label')}</legend>
                <p className="text-muted text-xs" style={{ margin: 0 }}>
                    {t('tests.number_line_bands_help', { within: NUMBER_LINE_DEFAULT_BANDS[0].withinPct })}
                </p>
                {bands.map((band, index) => (
                    <div key={index} style={row}>
                        <div style={{ width: 130 }}>
                            <label htmlFor={`number-line-band-within-${id}-${index}`} className="text-xs">
                                {t('tests.number_line_band_within', { number: index + 1 })}
                            </label>
                            <input
                                id={`number-line-band-within-${id}-${index}`}
                                type="number"
                                min={0}
                                max={100}
                                value={band.withinPct}
                                onChange={(e) =>
                                    setBands(
                                        bands.map((b, i) =>
                                            i === index
                                                ? {
                                                      ...b,
                                                      withinPct: Math.max(0, numberOr(e.target.value, b.withinPct)),
                                                  }
                                                : b
                                        )
                                    )
                                }
                            />
                        </div>
                        <div style={{ width: 130 }}>
                            <label htmlFor={`number-line-band-credit-${id}-${index}`} className="text-xs">
                                {t('tests.number_line_band_credit', { number: index + 1 })}
                            </label>
                            <input
                                id={`number-line-band-credit-${id}-${index}`}
                                type="number"
                                min={1}
                                max={100}
                                value={Math.round(band.credit * 100)}
                                onChange={(e) =>
                                    setBands(
                                        bands.map((b, i) =>
                                            i === index
                                                ? {
                                                      ...b,
                                                      credit:
                                                          Math.min(
                                                              100,
                                                              Math.max(0, numberOr(e.target.value, b.credit * 100))
                                                          ) / 100,
                                                  }
                                                : b
                                        )
                                    )
                                }
                            />
                        </div>
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={t('tests.number_line_band_remove', { number: index + 1 })}
                            onClick={() => setBands(bands.filter((_, i) => i !== index))}
                        >
                            <Trash2 size={14} />
                        </button>
                    </div>
                ))}
                <div>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                            setBands([
                                ...(bands.length > 0 ? bands : NUMBER_LINE_DEFAULT_BANDS),
                                {
                                    withinPct: (bands.at(-1)?.withinPct ?? NUMBER_LINE_DEFAULT_BANDS[0].withinPct) * 2,
                                    credit: 0.5,
                                },
                            ])
                        }
                    >
                        <Plus size={14} /> {t('tests.number_line_add_band')}
                    </button>
                </div>
            </fieldset>
        </div>
    );
}
