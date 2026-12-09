import type { TimeAccommodation } from '../types';

export const EXTRA_TIME_FACTOR = 1.5;

export function parseTimeAccommodation(value: unknown): TimeAccommodation | undefined {
    return value === 'extra' || value === 'untimed' ? value : undefined;
}

/** A timer's length in seconds for this student; 0 means no timer. */
export function accommodatedSeconds(seconds: number, accommodation: TimeAccommodation | undefined): number {
    if (!(seconds > 0) || accommodation === 'untimed') return 0;
    return accommodation === 'extra' ? Math.ceil(seconds * EXTRA_TIME_FACTOR) : seconds;
}
