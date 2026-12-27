import { describe, expect, it } from 'vitest';
import {
    accommodatedDeadline,
    accommodatedMinutes,
    accommodatedSeconds,
    parseExtraTimePercent,
    parseStudentAccommodations,
    parseTimeAccommodation,
} from '@shared/accommodations';

describe('accommodatedSeconds', () => {
    it('leaves the timer alone without an accommodation', () => {
        expect(accommodatedSeconds(6, undefined)).toBe(6);
    });

    it('lengthens a timer by the default 50%, rounding up', () => {
        expect(accommodatedSeconds(6, 'extra')).toBe(9);
        expect(accommodatedSeconds(5, 'extra')).toBe(8);
    });

    it('uses a custom extra-time percentage', () => {
        expect(accommodatedSeconds(10, 'extra', 25)).toBe(13);
        expect(accommodatedSeconds(10, 'extra', 100)).toBe(20);
        expect(accommodatedSeconds(10, 'extra', 0)).toBe(11);
        expect(accommodatedSeconds(10, 'extra', 900)).toBe(30);
    });

    it('removes the timer when untimed', () => {
        expect(accommodatedSeconds(6, 'untimed')).toBe(0);
    });

    it('keeps an untimed question untimed', () => {
        expect(accommodatedSeconds(0, 'extra')).toBe(0);
        expect(accommodatedSeconds(0, undefined)).toBe(0);
    });
});

describe('parseTimeAccommodation', () => {
    it('accepts only the two known values', () => {
        expect(parseTimeAccommodation('extra')).toBe('extra');
        expect(parseTimeAccommodation('untimed')).toBe('untimed');
        expect(parseTimeAccommodation('double')).toBeUndefined();
        expect(parseTimeAccommodation(true)).toBeUndefined();
        expect(parseTimeAccommodation(undefined)).toBeUndefined();
    });
});

describe('parseExtraTimePercent', () => {
    it('defaults malformed values to 50 and clamps to 1–200', () => {
        expect(parseExtraTimePercent(undefined)).toBe(50);
        expect(parseExtraTimePercent('')).toBe(50);
        expect(parseExtraTimePercent('abc')).toBe(50);
        expect(parseExtraTimePercent(Number.NaN)).toBe(50);
        expect(parseExtraTimePercent(0)).toBe(1);
        expect(parseExtraTimePercent(-10)).toBe(1);
        expect(parseExtraTimePercent(250)).toBe(200);
        expect(parseExtraTimePercent('75')).toBe(75);
        expect(parseExtraTimePercent(33.6)).toBe(34);
    });
});

describe('parseStudentAccommodations', () => {
    it('reads both flags and the extra-time percentage from a student record', () => {
        expect(
            parseStudentAccommodations({
                readAloudAccommodation: true,
                timeAccommodation: 'extra',
                extraTimePercent: 75,
            })
        ).toEqual({
            readAloud: true,
            time: 'extra',
            extraTimePercent: 75,
        });
        expect(parseStudentAccommodations({ timeAccommodation: 'extra' })).toEqual({
            readAloud: false,
            time: 'extra',
            extraTimePercent: 50,
        });
        expect(parseStudentAccommodations({ timeAccommodation: 'double' })).toEqual({
            readAloud: false,
            time: undefined,
            extraTimePercent: 50,
        });
        expect(parseStudentAccommodations(null)).toEqual({ readAloud: false, time: undefined, extraTimePercent: 50 });
    });
});

describe('accommodatedMinutes', () => {
    it('lengthens a whole-task timer by the default 50%', () => {
        expect(accommodatedMinutes(60, 'extra')).toBe(90);
        expect(accommodatedMinutes(45, 'extra')).toBe(68);
        expect(accommodatedMinutes(60, undefined)).toBe(60);
    });

    it('uses a custom extra-time percentage, rounding up', () => {
        expect(accommodatedMinutes(60, 'extra', 25)).toBe(75);
        expect(accommodatedMinutes(45, 'extra', 10)).toBe(50);
        expect(accommodatedMinutes(60, 'extra', 200)).toBe(180);
    });

    it('removes the timer when untimed or when none was set', () => {
        expect(accommodatedMinutes(60, 'untimed')).toBeNull();
        expect(accommodatedMinutes(null, 'extra')).toBeNull();
        expect(accommodatedMinutes(0, undefined)).toBeNull();
    });
});

describe('accommodatedDeadline', () => {
    it('extends an extra-time deadline by the default half of the window from the start', () => {
        const start = '2026-01-01T10:00:00.000Z';
        const expires = '2026-01-01T12:00:00.000Z';
        expect(accommodatedDeadline(start, expires, 'extra')).toBe('2026-01-01T13:00:00.000Z');
    });

    it('extends a deadline by a custom percentage', () => {
        const start = '2026-01-01T10:00:00.000Z';
        const expires = '2026-01-01T12:00:00.000Z';
        expect(accommodatedDeadline(start, expires, 'extra', 25)).toBe('2026-01-01T12:30:00.000Z');
        expect(accommodatedDeadline(start, expires, 'extra', 100)).toBe('2026-01-01T14:00:00.000Z');
    });

    it('leaves the deadline alone without accommodation or when untimed', () => {
        const start = '2026-01-01T10:00:00.000Z';
        const expires = '2026-01-01T12:00:00.000Z';
        expect(accommodatedDeadline(start, expires, undefined)).toBe(expires);
        expect(accommodatedDeadline(start, expires, 'untimed')).toBe(expires);
    });

    it('returns no deadline when none was set, and keeps an unparseable or invalid window as it is', () => {
        expect(accommodatedDeadline('2026-01-01T10:00:00.000Z', null, 'extra')).toBeNull();
        expect(accommodatedDeadline(undefined, '2026-01-01T12:00:00.000Z', 'extra')).toBe('2026-01-01T12:00:00.000Z');
        expect(accommodatedDeadline('not-a-date', '2026-01-01T12:00:00.000Z', 'extra')).toBe(
            '2026-01-01T12:00:00.000Z'
        );
        expect(accommodatedDeadline('2026-01-01T13:00:00.000Z', '2026-01-01T12:00:00.000Z', 'extra')).toBe(
            '2026-01-01T12:00:00.000Z'
        );
        expect(accommodatedDeadline(undefined, 'not-a-date', 'extra')).toBe('not-a-date');
    });
});
