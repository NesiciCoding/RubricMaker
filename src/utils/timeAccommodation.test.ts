import { describe, expect, it } from 'vitest';
import { accommodatedSeconds, parseTimeAccommodation } from './timeAccommodation';

describe('accommodatedSeconds', () => {
    it('leaves the timer alone without an accommodation', () => {
        expect(accommodatedSeconds(6, undefined)).toBe(6);
    });

    it('lengthens a timer by half again, rounding up', () => {
        expect(accommodatedSeconds(6, 'extra')).toBe(9);
        expect(accommodatedSeconds(5, 'extra')).toBe(8);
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
