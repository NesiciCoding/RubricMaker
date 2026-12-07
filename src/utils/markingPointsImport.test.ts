import { describe, expect, it } from 'vitest';
import { importMarkingMax, importMarkingPoints } from './markingPointsImport';

describe('importMarkingPoints', () => {
    it('keeps points with phrasings, trims them, and drops the rest', () => {
        const points = importMarkingPoints([
            { id: 'a', accept: [' light ', '', 3], label: ' Light ' },
            { id: 'b', accept: [] },
            'junk',
            { accept: ['water'] },
        ]);
        expect(points).toHaveLength(2);
        expect(points?.[0]).toEqual({ id: 'a', accept: ['light'], label: 'Light' });
        expect(points?.[1].accept).toEqual(['water']);
        expect(points?.[1].id).toBeTruthy();
    });

    it('gives a repeated id a fresh one, and returns nothing for no usable point', () => {
        const points = importMarkingPoints([
            { id: 'a', accept: ['x'] },
            { id: 'a', accept: ['y'] },
        ]);
        expect(points?.[0].id).not.toBe(points?.[1].id);
        expect(importMarkingPoints([{ accept: [] }])).toBeUndefined();
        expect(importMarkingPoints('nope')).toBeUndefined();
    });
});

describe('importMarkingMax', () => {
    it('accepts a positive whole number only', () => {
        expect(importMarkingMax(2)).toBe(2);
        expect(importMarkingMax(0)).toBeUndefined();
        expect(importMarkingMax(1.5)).toBeUndefined();
        expect(importMarkingMax('2')).toBeUndefined();
    });
});

describe('importMarkingPoints grammar tags', () => {
    it('keeps a point’s grammar tag when it is a string', () => {
        const points = importMarkingPoints([
            { id: 'a', accept: ['x'], grammarItemId: 'gr-past-simple-irregular' },
            { id: 'b', accept: ['y'], grammarItemId: 3 },
        ]);
        expect(points?.[0].grammarItemId).toBe('gr-past-simple-irregular');
        expect(points?.[1]).not.toHaveProperty('grammarItemId');
    });
});
