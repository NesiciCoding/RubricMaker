/**
 * Maps the approximate mm geometry from `answerSheetGeometry()` (testExamContent.ts) onto pixel
 * regions of a scanned, perspective-corrected answer sheet (see documentCrop.ts), so a future
 * exam-scan pipeline can isolate one question's answer at a time instead of OCRing the whole page.
 *
 * Multiple-choice/true-false bubbles are detected by ink coverage, not OCR: each bubble already
 * has its option letter pre-printed on the sheet, so reading that letter back with Tesseract would
 * just report the printed option regardless of which one the student actually marked. This is
 * optical mark recognition (OMR) — comparing how much ink is inside each cell — not text
 * recognition.
 *
 * Blocks come from `answerSheetPages()`, whose y-positions are absolute on their printed page, so
 * a page's blocks can be cropped directly out of that page's scan image.
 */

import type { RgbaImage } from '../types';
import { luminance } from './preprocessScan';
import {
    ANSWER_SPACE_TOP_MM,
    EXAM_PAGE_MM,
    CHOICE_CELL_WIDTH_MM,
    CHOICE_CELL_GAP_MM,
    GRID_CELL_MM,
    GRID_ROW_LABEL_MM,
    GRID_ROW_MM,
    gridRowLetters,
    type AnswerBlockGeometry,
} from './testExamContent';

export interface MmRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface PixelRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** Per-letter bubble cells within a 'choice' block's mm box, evenly spaced left-to-right, starting where the renderer prints the bubble row (below the question number). */
export function choiceCellRects(block: AnswerBlockGeometry): { letter: string; rect: MmRect }[] {
    const letters = block.space.optionLetters ?? [];
    return letters.map((letter, i) => ({
        letter,
        rect: {
            x: block.x + i * (CHOICE_CELL_WIDTH_MM + CHOICE_CELL_GAP_MM),
            y: block.y + ANSWER_SPACE_TOP_MM,
            width: CHOICE_CELL_WIDTH_MM,
            height: CHOICE_CELL_WIDTH_MM,
        },
    }));
}

/**
 * Maps an mm rect on the EXAM_PAGE_MM page to pixel coordinates on a scanned image, assuming the
 * image has already been perspective-corrected/cropped to the physical A4 page bounds.
 */
export function mmRectToPixelRect(rect: MmRect, imageWidthPx: number, imageHeightPx: number): PixelRect {
    const scaleX = imageWidthPx / EXAM_PAGE_MM.width;
    const scaleY = imageHeightPx / EXAM_PAGE_MM.height;
    return {
        x: Math.round(rect.x * scaleX),
        y: Math.round(rect.y * scaleY),
        width: Math.round(rect.width * scaleX),
        height: Math.round(rect.height * scaleY),
    };
}

/** Crop a pixel rect out of an image, clamped to the image's bounds. */
export function cropRegion(img: RgbaImage, rect: PixelRect): RgbaImage {
    const x0 = Math.max(0, Math.min(rect.x, img.width));
    const y0 = Math.max(0, Math.min(rect.y, img.height));
    const x1 = Math.max(x0, Math.min(rect.x + rect.width, img.width));
    const y1 = Math.max(y0, Math.min(rect.y + rect.height, img.height));
    const w = x1 - x0;
    const h = y1 - y0;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const srcIdx = ((y0 + y) * img.width + (x0 + x)) * 4;
            const dstIdx = (y * w + x) * 4;
            out[dstIdx] = img.data[srcIdx];
            out[dstIdx + 1] = img.data[srcIdx + 1];
            out[dstIdx + 2] = img.data[srcIdx + 2];
            out[dstIdx + 3] = img.data[srcIdx + 3];
        }
    }
    return { data: out, width: w, height: h };
}

/** Crop a non-choice answer block's region out of the scanned page, for isolated per-question OCR instead of OCRing the whole page. */
export function cropAnswerBlock(pageImage: RgbaImage, block: AnswerBlockGeometry): RgbaImage {
    const rect = mmRectToPixelRect(
        { x: block.x, y: block.y, width: block.width, height: block.height },
        pageImage.width,
        pageImage.height
    );
    return cropRegion(pageImage, rect);
}

/** Fraction of pixels darker than `threshold` (0-255 luminance) — a filled/circled bubble has much higher ink coverage than an empty printed circle outline. */
export function inkCoverage(img: RgbaImage, threshold = 160): number {
    const count = img.width * img.height;
    if (count === 0) return 0;
    const d = img.data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) {
        if (luminance(d[i], d[i + 1], d[i + 2]) < threshold) dark++;
    }
    return dark / count;
}

export interface ChoiceDetectionOptions {
    /** Minimum ink coverage for a bubble to count as marked, in [0,1]. */
    markThreshold?: number;
    /** Luminance below which a pixel counts as "ink" (0-255). */
    inkThreshold?: number;
}

/**
 * Detects which bubble(s) are marked in a 'choice' answer block by comparing ink coverage across
 * each option's cell — single-select questions return at most the darkest cell above the
 * threshold, multi-select (multiple-response) questions return every cell above it.
 */
export function detectChoiceAnswer(
    pageImage: RgbaImage,
    block: AnswerBlockGeometry,
    opts: ChoiceDetectionOptions = {}
): string[] {
    const markThreshold = opts.markThreshold ?? 0.25;
    const cells = choiceCellRects(block);
    if (cells.length === 0) return [];

    const coverages = cells.map(({ letter, rect }) => ({
        letter,
        coverage: inkCoverage(
            cropRegion(pageImage, mmRectToPixelRect(rect, pageImage.width, pageImage.height)),
            opts.inkThreshold
        ),
    }));

    if (block.space.multiSelect) {
        return coverages.filter((c) => c.coverage >= markThreshold).map((c) => c.letter);
    }
    const best = coverages.reduce((a, b) => (b.coverage > a.coverage ? b : a));
    return best.coverage >= markThreshold ? [best.letter] : [];
}

/** Per row of a 'grid' block, its lettered bubble cells, where the renderer prints them: after the row number, one GRID_ROW_MM per row. */
export function gridCellRects(block: AnswerBlockGeometry): { letter: string; rect: MmRect }[][] {
    return Array.from({ length: block.space.gridRows ?? 0 }, (_, row) =>
        gridRowLetters(block.space, row).map((letter, i) => ({
            letter,
            rect: {
                x: block.x + GRID_ROW_LABEL_MM + i * (GRID_CELL_MM + CHOICE_CELL_GAP_MM),
                y: block.y + ANSWER_SPACE_TOP_MM + row * GRID_ROW_MM,
                width: GRID_CELL_MM,
                height: GRID_CELL_MM,
            },
        }))
    );
}

export interface GridDetection {
    /** Per row, the filled letter, or null when none is filled or the row is ambiguous. */
    letters: (string | null)[];
    /** 0-based rows with more than one bubble filled, or every bubble dark: left unanswered for the teacher to decide. */
    ambiguousRows: number[];
}

/**
 * Reads a 'grid' block row by row. A row's bubble counts as filled when its ink is above the mark
 * threshold and clearly above the row's emptiest bubble, so a printed letter or a faint smudge in
 * every cell does not read as an answer. Two filled bubbles in one row are never guessed between.
 */
export function detectGridAnswer(
    pageImage: RgbaImage,
    block: AnswerBlockGeometry,
    opts: ChoiceDetectionOptions = {}
): GridDetection {
    const letters: (string | null)[] = [];
    const ambiguousRows: number[] = [];
    gridRowMarks(pageImage, block, opts).forEach(({ filled, allDark }, row) => {
        if (filled.length > 1 || allDark) ambiguousRows.push(row);
        letters.push(filled.length === 1 && !allDark ? filled[0] : null);
    });
    return { letters, ambiguousRows };
}

export interface GridMarksDetection {
    /** Per row, every filled letter (none for a blank or ambiguous row). */
    marks: string[][];
    /** 0-based rows with every box dark: left unanswered for the teacher to decide. */
    ambiguousRows: number[];
}

/** Reads a multi-select 'grid' block: every filled box per row counts, as in multiple response. */
export function detectGridMarks(
    pageImage: RgbaImage,
    block: AnswerBlockGeometry,
    opts: ChoiceDetectionOptions = {}
): GridMarksDetection {
    const marks: string[][] = [];
    const ambiguousRows: number[] = [];
    gridRowMarks(pageImage, block, opts).forEach(({ filled, allDark }, row) => {
        if (allDark) ambiguousRows.push(row);
        marks.push(allDark ? [] : filled);
    });
    return { marks, ambiguousRows };
}

function gridRowMarks(
    pageImage: RgbaImage,
    block: AnswerBlockGeometry,
    opts: ChoiceDetectionOptions
): { filled: string[]; allDark: boolean }[] {
    const markThreshold = opts.markThreshold ?? 0.25;
    const minContrast = 0.1;
    return gridCellRects(block).map((cells) => {
        const coverages = cells.map(({ letter, rect }) => ({
            letter,
            coverage: inkCoverage(
                cropRegion(pageImage, mmRectToPixelRect(rect, pageImage.width, pageImage.height)),
                opts.inkThreshold
            ),
        }));
        const floor = coverages.length > 1 ? Math.min(...coverages.map((c) => c.coverage)) : 0;
        const filled = coverages.filter((c) => c.coverage >= markThreshold && c.coverage - floor >= minContrast);
        // Every bubble dark (filled in, or the row scribbled over) leaves no contrast to read: ask, don't guess.
        const allDark = coverages.length > 1 && coverages.every((c) => c.coverage >= markThreshold);
        return { filled: filled.map((c) => c.letter), allDark };
    });
}
