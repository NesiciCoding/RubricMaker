import type { AppSettings } from '../types';

/** The percentage at or above which a result counts as passed. 55% is the Dutch 5.5/10 pass mark. */
export const DEFAULT_PASS_THRESHOLD = 55;

/** The teacher's pass mark, falling back to the default for an unset or out-of-range stored value. */
export function resolvePassThreshold(value: AppSettings['passThreshold']): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 100
        ? value
        : DEFAULT_PASS_THRESHOLD;
}
