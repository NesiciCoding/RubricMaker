import { describe, expect, it } from 'vitest';
import {
    A4_PAGE_HEIGHT,
    COMPACT_RAIL_MAX_WIDTH,
    SHEET_COUNT_TOLERANCE,
    countSheets,
    shouldUseCompactRail,
} from './proofRail';

describe('countSheets', () => {
    it('counts A4 sheets in a measured page box, tolerating a rounding overhang', () => {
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

describe('shouldUseCompactRail with a measured page box', () => {
    it('lists the marks when the page spans more than one sheet', () => {
        const wide = { width: 1280, pageMode: true, hasMarks: true };
        expect(shouldUseCompactRail({ ...wide, sheetCount: 2 })).toBe(true);
        expect(shouldUseCompactRail({ ...wide, sheetCount: 3 })).toBe(true);
        expect(shouldUseCompactRail({ ...wide, sheetCount: 1 })).toBe(false);
    });

    it('lets a narrow or non-page-mode surface still decide', () => {
        expect(shouldUseCompactRail({ width: COMPACT_RAIL_MAX_WIDTH - 1, pageMode: true, hasMarks: true })).toBe(true);
        expect(shouldUseCompactRail({ width: 1280, pageMode: false, hasMarks: true })).toBe(true);
        // Before measurement or when the editor has not reported, neither can decide.
        expect(shouldUseCompactRail({ width: 0, pageMode: null, hasMarks: true })).toBe(false);
    });

    it('never lists anything when the document has no marks', () => {
        expect(shouldUseCompactRail({ width: 640, pageMode: false, hasMarks: false, sheetCount: 3 })).toBe(false);
    });
});
