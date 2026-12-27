// Per-student learning accommodations, shared by the edge functions and the student pages so the
// server allows exactly what the browser offers: time adjustments on timers and assignment
// deadlines, and the read-aloud flag.

export type TimeAccommodation = 'extra' | 'untimed';

export const DEFAULT_EXTRA_TIME_PERCENT = 50;
export const MIN_EXTRA_TIME_PERCENT = 1;
export const MAX_EXTRA_TIME_PERCENT = 200;

export function parseTimeAccommodation(value: unknown): TimeAccommodation | undefined {
    return value === 'extra' || value === 'untimed' ? value : undefined;
}

/** Reads a stored extra-time percentage; missing or malformed values fall back to the default. */
export function parseExtraTimePercent(value: unknown): number {
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    if (typeof n !== 'number' || !Number.isFinite(n)) return DEFAULT_EXTRA_TIME_PERCENT;
    return Math.min(MAX_EXTRA_TIME_PERCENT, Math.max(MIN_EXTRA_TIME_PERCENT, Math.round(n)));
}

/** Reads both accommodations from a students row's `data` object; anything malformed means none. */
export function parseStudentAccommodations(data: unknown): {
    readAloud: boolean;
    time?: TimeAccommodation;
    extraTimePercent: number;
} {
    const record = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    return {
        readAloud: record.readAloudAccommodation === true,
        time: parseTimeAccommodation(record.timeAccommodation),
        extraTimePercent: parseExtraTimePercent(record.extraTimePercent),
    };
}

function extraTimeMultiplier(extraPercent: number | undefined): number {
    return 1 + parseExtraTimePercent(extraPercent) / 100;
}

/** A timer's length in seconds for this student; 0 means no timer. */
export function accommodatedSeconds(
    seconds: number,
    accommodation: TimeAccommodation | undefined,
    extraPercent?: number
): number {
    if (!(seconds > 0) || accommodation === 'untimed') return 0;
    return accommodation === 'extra' ? Math.ceil(seconds * extraTimeMultiplier(extraPercent)) : seconds;
}

/** A whole-task timer's length in minutes; null means no timer (untimed, or none was set). */
export function accommodatedMinutes(
    minutes: number | null | undefined,
    accommodation: TimeAccommodation | undefined,
    extraPercent?: number
): number | null {
    if (minutes == null || !(minutes > 0)) return null;
    if (accommodation === 'untimed') return null;
    return accommodation === 'extra' ? Math.ceil(minutes * extraTimeMultiplier(extraPercent)) : minutes;
}

/**
 * An assignment deadline for this student. Extra time lengthens the original window by the set
 * percentage, measured from the opening time (or creation time when it opens at once); untimed
 * removes timers but does not move the teacher's deadline.
 */
export function accommodatedDeadline(
    startAt: string | null | undefined,
    expiresAt: string | null | undefined,
    accommodation: TimeAccommodation | undefined,
    extraPercent?: number
): string | null {
    if (!expiresAt) return null;
    const expires = new Date(expiresAt).getTime();
    if (Number.isNaN(expires)) return expiresAt;
    if (accommodation !== 'extra' || !startAt) return expiresAt;
    const start = new Date(startAt).getTime();
    if (Number.isNaN(start) || start >= expires) return expiresAt;
    return new Date(start + (expires - start) * extraTimeMultiplier(extraPercent)).toISOString();
}
