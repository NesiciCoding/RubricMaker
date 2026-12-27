import { describe, expect, it } from 'vitest';
import { accommodatedSeconds, parseExtraTimePercent, parseTimeAccommodation } from '@shared/accommodations';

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
