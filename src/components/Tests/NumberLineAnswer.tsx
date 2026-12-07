import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { parseNumberLineResponse } from '../../../supabase/functions/_shared/testScoring';
import { formatScaleValue } from '../../utils/numberLineScale';
import NumberLineScaleView from './NumberLineScaleView';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    lang?: string;
}

/** The marker's name: its label, or its number when there is only a line to place it on. */
export function numberLineTargetName(t: TFunction, question: TestQuestion, index: number): string {
    const label = question.numberLineTargets?.[index]?.label?.trim();
    return label || t('tests.taking.number_line_marker', { number: index + 1 });
}

/**
 * A number line or timeline: one native slider per marker, so arrow, Page and Home/End keys, touch and
 * screen readers all work as they do on any slider. A marker counts as placed once it has been moved
 * or tapped; the line above shows every placed marker.
 */
export default function NumberLineAnswer({ question, value, onChange, lang }: Props) {
    const { t } = useTranslation();
    const base = useId();
    const scale = question.numberLine;
    const targets = question.numberLineTargets ?? [];
    const placed = useMemo(() => parseNumberLineResponse(value), [value]);
    if (!scale || !(scale.max > scale.min)) return null;
    const step = scale.step && scale.step > 0 ? scale.step : (scale.max - scale.min) / 100;
    const middle = scale.min + Math.round((scale.max - scale.min) / 2 / step) * step;
    const name = (index: number) => numberLineTargetName(t, question, index);

    const place = (targetId: string, raw: number) => {
        if (!Number.isFinite(raw)) return;
        onChange(JSON.stringify({ ...placed, [targetId]: Number(raw.toFixed(6)) }));
    };

    return (
        <div lang={lang ?? 'en'} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <NumberLineScaleView
                scale={scale}
                markers={targets.flatMap((target, index) =>
                    placed[target.id] === undefined
                        ? []
                        : [{ key: target.id, value: placed[target.id], text: String(index + 1) }]
                )}
            />
            {targets.map((target, index) => {
                const at = placed[target.id];
                const id = `${base}-${target.id}`;
                return (
                    <div key={target.id} style={{ display: 'grid', gap: 2 }} data-number-line-target={index + 1}>
                        <label htmlFor={id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <span>
                                <strong>{index + 1}.</strong> {name(index)}
                            </span>
                            <span className="text-muted text-sm" aria-hidden="true">
                                {at === undefined
                                    ? t('tests.taking.number_line_not_placed')
                                    : formatScaleValue(at, scale)}
                            </span>
                        </label>
                        <input
                            id={id}
                            type="range"
                            min={scale.min}
                            max={scale.max}
                            step={step}
                            value={at ?? middle}
                            aria-valuetext={
                                at === undefined
                                    ? t('tests.taking.number_line_not_placed')
                                    : formatScaleValue(at, scale)
                            }
                            onChange={(e) => place(target.id, Number(e.target.value))}
                            // A tap where the thumb already is fires no change, so place the marker on release too.
                            onPointerUp={(e) => place(target.id, Number((e.target as HTMLInputElement).value))}
                            style={{ width: '100%', minHeight: 24, margin: 0 }}
                        />
                    </div>
                );
            })}
        </div>
    );
}
