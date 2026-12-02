import { describe, it, expect } from 'vitest';
import { deepEqual } from './deepEqual';

describe('deepEqual', () => {
    it('compares primitives, including NaN and null', () => {
        expect(deepEqual(1, 1)).toBe(true);
        expect(deepEqual(NaN, NaN)).toBe(true);
        expect(deepEqual(null, null)).toBe(true);
        expect(deepEqual(1, '1')).toBe(false);
        expect(deepEqual(null, undefined)).toBe(false);
        expect(deepEqual({}, null)).toBe(false);
    });

    it('ignores key order but not values', () => {
        expect(deepEqual({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 })).toBe(true);
        expect(deepEqual({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 3] }, a: 1 })).toBe(false);
    });

    it('treats an undefined property as absent, like JSON does', () => {
        expect(deepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
        expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(true);
        expect(deepEqual({ a: 1, b: null }, { a: 1 })).toBe(false);
    });

    it('distinguishes arrays from objects and respects length and order', () => {
        expect(deepEqual([], {})).toBe(false);
        expect(deepEqual([1, 2], [1, 2, 3])).toBe(false);
        expect(deepEqual([1, 2], [2, 1])).toBe(false);
    });
});
