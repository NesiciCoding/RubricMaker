import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { parseNumberLineResponse } from '../../../supabase/functions/_shared/testScoring';
import { numberLineTargetName } from './NumberLineAnswer';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
}

/** Each point's place typed as a number: how a teacher enters the marks read off a scanned paper line. */
export default function NumberLineValueFields({ question, value, onChange }: Props) {
    const { t } = useTranslation();
    const base = useId();
    const placed = parseNumberLineResponse(value);
    const scale = question.numberLine;

    const set = (targetId: string, raw: string) => {
        const next = { ...placed };
        const number = Number(raw);
        if (raw.trim() === '' || !Number.isFinite(number)) delete next[targetId];
        else next[targetId] = number;
        onChange(Object.keys(next).length > 0 ? JSON.stringify(next) : '');
    };

    return (
        <div style={{ display: 'grid', gap: 4 }}>
            {(question.numberLineTargets ?? []).map((target, index) => (
                <div key={target.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                    <label htmlFor={`${base}-${target.id}`} style={{ flex: 1 }}>
                        {index + 1}. {numberLineTargetName(t, question, index)}
                    </label>
                    <input
                        id={`${base}-${target.id}`}
                        className="input"
                        type="number"
                        style={{ width: 110 }}
                        min={scale?.min}
                        max={scale?.max}
                        step={scale?.step && scale.step > 0 ? scale.step : 'any'}
                        value={placed[target.id] ?? ''}
                        onChange={(e) => set(target.id, e.target.value)}
                    />
                </div>
            ))}
        </div>
    );
}
