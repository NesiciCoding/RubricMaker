import { describe, expect, it } from 'vitest';
import {
    A4_PAGE_HEIGHT,
    COMPACT_RAIL_MAX_WIDTH,
    RAIL_LINE_PITCH,
    SHEET_COUNT_TOLERANCE,
    countSheets,
    railLineCapacity,
    shouldUseCompactRail,
} from './proofRail';

describe('countSheets', () => {
    it('counts A4 sheets, tolerating a rounding overhang', () => {
        expect(countSheets(0)).toBe(1);
        expect(countSheets(A4_PAGE_HEIGHT)).toBe(1);
        expect(countSheets(A4_PAGE_HEIGHT + SHEET_COUNT_TOLERANCE)).toBe(1);
        expect(countSheets(A4_PAGE_HEIGHT + SHEET_COUNT_TOLERANCE + 1)).toBe(2);
        expect(countSheets(A4_PAGE_HEIGHT * 3)).toBe(3);
    });

    it('treats a zero sheet height - the compact column - as a single page', () => {
        expect(countSheets(A4_PAGE_HEIGHT * 3, 0)).toBe(1);
    });
});

describe('railLineCapacity', () => {
    it('counts whole chip rows at the measured line pitch', () => {
        expect(railLineCapacity(0)).toBe(0);
        expect(railLineCapacity(RAIL_LINE_PITCH * 40)).toBe(40);
        expect(railLineCapacity(RAIL_LINE_PITCH * 40 + RAIL_LINE_PITCH - 1)).toBe(40);
    });
});

describe('shouldUseCompactRail with measured capacity', () => {
    it('lists the marks when the page spans more than one sheet', () => {
        const wide = { width: 1280, pageMode: true, hasMarks: true };
        expect(shouldUseCompactRail({ ...wide, sheetCount: 2 })).toBe(true);
        expect(shouldUseCompactRail({ ...wide, sheetCount: 3 })).toBe(true);
        expect(shouldUseCompactRail({ ...wide, sheetCount: 1 })).toBe(false);
    });

    it('lists the marks when there are more rows than the rail can hold', () => {
        const wide = { width: 1280, pageMode: true, hasMarks: true };
        expect(shouldUseCompactRail({ ...wide, rowCount: 41, availableLines: 40 })).toBe(true);
        expect(shouldUseCompactRail({ ...wide, rowCount: 40, availableLines: 40 })).toBe(false);
        // Not measured yet: 0 capacity must never decide on its own.
        expect(shouldUseCompactRail({ ...wide, rowCount: 40, availableLines: 0 })).toBe(false);
    });

    it('lets a narrow or non-page-mode surface still decide', () => {
        expect(shouldUseCompactRail({ width: COMPACT_RAIL_MAX_WIDTH - 1, pageMode: true, hasMarks: true })).toBe(true);
        expect(shouldUseCompactRail({ width: 1280, pageMode: false, hasMarks: true })).toBe(true);
    });

    it('never lists anything when the document has no marks', () => {
        expect(shouldUseCompactRail({ width: 640, pageMode: false, hasMarks: false, sheetCount: 3 })).toBe(false);
    });
});
