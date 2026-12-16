import type { GradeRange } from '../types';

/**
 * Color for the Dashboard student snapshot's Grammar column. Uses the teacher's configured
 * `Settings.masteryColorBands` (same GradeRange shape as grade-scale colors, edited the same way
 * in SettingsPage) when set, otherwise falls back to the app's existing red→yellow→green
 * `pctToColor` interpolation so the default look needs no configuration.
 */
export function scoreToMasteryColor(pct: number, bands?: GradeRange[]): string {
    if (bands && bands.length > 0) {
        const clamped = Math.max(0, Math.min(100, pct));
        const match = bands.find((b) => clamped >= b.min && clamped <= b.max);
        if (match) return match.color;
    }
    return pctToColor(pct);
}

/** Interpolates red→yellow→green based on 0–100 percentage. */
export function pctToColor(pct: number): string {
    const clamped = Math.max(0, Math.min(100, pct));
    if (clamped <= 50) {
        // red (#ef4444) → yellow (#eab308)
        const t = clamped / 50;
        const r = Math.round(239 + (234 - 239) * t);
        const g = Math.round(68 + (179 - 68) * t);
        const b = Math.round(68 + (8 - 68) * t);
        return `rgb(${r},${g},${b})`;
    } else {
        // yellow (#eab308) → green (#22c55e)
        const t = (clamped - 50) / 50;
        const r = Math.round(234 + (34 - 234) * t);
        const g = Math.round(179 + (197 - 179) * t);
        const b = Math.round(8 + (94 - 8) * t);
        return `rgb(${r},${g},${b})`;
    }
}

/** Strength of the heat-map tint; the rest is white, so near-black text keeps 7:1 on every shade. */
const HEAT_TINT = 0.6;
export const HEAT_TEXT = '#111827';

/** pctToColor lightened towards white, as a heat-map cell background that HEAT_TEXT stays legible on (WCAG AAA). */
export function pctToHeatTint(pct: number): string {
    const [r, g, b] = pctToColor(pct)
        .slice(4, -1)
        .split(',')
        .map((c) => Math.round(255 - (255 - Number(c)) * HEAT_TINT));
    return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
