import type { NumberLineScale } from '../types';

/** Decimals a value is shown with: as many as the step has, at most four. */
export function stepDecimals(step: number | undefined): number {
    if (!step || !Number.isFinite(step)) return 2;
    const text = String(step);
    const dot = text.indexOf('.');
    return dot < 0 ? 0 : Math.min(4, text.length - dot - 1);
}

export function formatScaleValue(value: number, scale: NumberLineScale | undefined): string {
    return String(Number(value.toFixed(stepDecimals(scale?.step))));
}

/** Where a value sits along the line, in percent, kept on the line. */
export function scalePercent(value: number, scale: NumberLineScale): number {
    const length = scale.max - scale.min;
    if (!(length > 0)) return 0;
    return Math.min(100, Math.max(0, ((value - scale.min) / length) * 100));
}

export interface NumberLineTick {
    /** Distance along the line, 0–100. */
    percent: number;
    text: string;
}

/** The ticks a line carries: its two ends (a label at an end replaces the number) and every label in between. */
export function numberLineTicks(scale: NumberLineScale): NumberLineTick[] {
    if (!(scale.max - scale.min > 0)) return [];
    const labels = new Map((scale.labels ?? []).map((label) => [label.at, label.text]));
    const inner = (scale.labels ?? [])
        .filter((label) => label.at > scale.min && label.at < scale.max)
        .map((label) => ({ percent: scalePercent(label.at, scale), text: label.text }))
        .sort((a, b) => a.percent - b.percent);
    return [
        { percent: 0, text: labels.get(scale.min) ?? formatScaleValue(scale.min, scale) },
        ...inner,
        { percent: 100, text: labels.get(scale.max) ?? formatScaleValue(scale.max, scale) },
    ];
}
