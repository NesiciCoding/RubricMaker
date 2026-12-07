import { describe, it, expect } from 'vitest';
import type { RgbaImage } from '../types';
import {
    ANSWER_SPACE_TOP_MM,
    CHOICE_CELL_WIDTH_MM,
    CHOICE_CELL_GAP_MM,
    GRID_CELL_MM,
    GRID_ROW_LABEL_MM,
    GRID_ROW_MM,
    type AnswerBlockGeometry,
} from './testExamContent';
import {
    choiceCellRects,
    mmRectToPixelRect,
    cropRegion,
    cropAnswerBlock,
    inkCoverage,
    detectChoiceAnswer,
    detectGridAnswer,
    detectGridMarks,
    gridCellRects,
} from './examScanRegions';

function solidImage(width: number, height: number, value: number): RgbaImage {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
        data[i] = data[i + 1] = data[i + 2] = value;
        data[i + 3] = 255;
    }
    return { data, width, height };
}

/** Paint a pixel rect black on an otherwise-white image, in place. */
function paintBlack(img: RgbaImage, x: number, y: number, width: number, height: number): void {
    for (let py = y; py < y + height; py++) {
        for (let px = x; px < x + width; px++) {
            const i = (py * img.width + px) * 4;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
        }
    }
}

function choiceBlock(overrides: Partial<AnswerBlockGeometry> = {}): AnswerBlockGeometry {
    return {
        questionId: 'q1',
        number: 1,
        space: { kind: 'choice', optionLetters: ['A', 'B'] },
        x: 10,
        y: 40,
        width: 190,
        height: 12,
        ...overrides,
    };
}

describe('choiceCellRects', () => {
    it('lays out one cell per option letter below the printed question number, left to right with a fixed gap', () => {
        const cells = choiceCellRects(choiceBlock());
        expect(cells.map((c) => c.letter)).toEqual(['A', 'B']);
        expect(cells[0].rect).toEqual({
            x: 10,
            y: 40 + ANSWER_SPACE_TOP_MM,
            width: CHOICE_CELL_WIDTH_MM,
            height: CHOICE_CELL_WIDTH_MM,
        });
        expect(cells[1].rect.x).toBe(10 + CHOICE_CELL_WIDTH_MM + CHOICE_CELL_GAP_MM);
    });

    it('returns [] when the block has no option letters', () => {
        expect(choiceCellRects(choiceBlock({ space: { kind: 'short' } }))).toEqual([]);
    });
});

describe('mmRectToPixelRect', () => {
    it('scales mm coordinates onto the target pixel dimensions', () => {
        // EXAM_PAGE_MM is 210x297mm; a 420x594px image is exactly 2px/mm.
        const rect = mmRectToPixelRect({ x: 10, y: 20, width: 30, height: 40 }, 420, 594);
        expect(rect).toEqual({ x: 20, y: 40, width: 60, height: 80 });
    });
});

describe('cropRegion', () => {
    it('extracts the requested pixel rect', () => {
        const img = solidImage(4, 4, 255);
        paintBlack(img, 1, 1, 2, 2);
        const cropped = cropRegion(img, { x: 1, y: 1, width: 2, height: 2 });
        expect(cropped.width).toBe(2);
        expect(cropped.height).toBe(2);
        expect(Array.from(cropped.data.slice(0, 3))).toEqual([0, 0, 0]);
    });

    it('clamps a rect that runs past the image bounds', () => {
        const img = solidImage(4, 4, 255);
        const cropped = cropRegion(img, { x: 2, y: 2, width: 10, height: 10 });
        expect(cropped.width).toBe(2);
        expect(cropped.height).toBe(2);
    });
});

describe('cropAnswerBlock', () => {
    it('crops the block region out of a full-page image at a 1px/mm scale', () => {
        const page = solidImage(210, 297, 255);
        paintBlack(page, 10, 40, 5, 5);
        const block = choiceBlock({ x: 10, y: 40, width: 20, height: 20 });
        const cropped = cropAnswerBlock(page, block);
        expect(cropped.width).toBe(20);
        expect(cropped.height).toBe(20);
        expect(Array.from(cropped.data.slice(0, 3))).toEqual([0, 0, 0]);
    });
});

describe('inkCoverage', () => {
    it('is 0 for a blank white image', () => {
        expect(inkCoverage(solidImage(10, 10, 255))).toBe(0);
    });

    it('is 1 for a fully black image', () => {
        expect(inkCoverage(solidImage(10, 10, 0))).toBe(1);
    });

    it('reflects a partially-filled region', () => {
        const img = solidImage(10, 10, 255);
        paintBlack(img, 0, 0, 5, 10); // half the image
        expect(inkCoverage(img)).toBeCloseTo(0.5, 5);
    });

    it('is 0 for an empty (zero-area) image', () => {
        expect(inkCoverage({ data: new Uint8ClampedArray(0), width: 0, height: 0 })).toBe(0);
    });
});

describe('detectChoiceAnswer', () => {
    // 1px/mm page so mm geometry maps directly to pixel coordinates.
    const PAGE_WIDTH = 210;
    const PAGE_HEIGHT = 297;

    it('picks the single marked bubble for a single-select question', () => {
        const page = solidImage(PAGE_WIDTH, PAGE_HEIGHT, 255);
        const block = choiceBlock();
        const [, bCell] = choiceCellRects(block);
        paintBlack(page, bCell.rect.x, bCell.rect.y, bCell.rect.width, bCell.rect.height);
        expect(detectChoiceAnswer(page, block)).toEqual(['B']);
    });

    it('returns [] when no bubble is marked', () => {
        const page = solidImage(PAGE_WIDTH, PAGE_HEIGHT, 255);
        expect(detectChoiceAnswer(page, choiceBlock())).toEqual([]);
    });

    it('returns every marked bubble for a multi-select question', () => {
        const page = solidImage(PAGE_WIDTH, PAGE_HEIGHT, 255);
        const block = choiceBlock({ space: { kind: 'choice', optionLetters: ['A', 'B', 'C'], multiSelect: true } });
        const [aCell, , cCell] = choiceCellRects(block);
        paintBlack(page, aCell.rect.x, aCell.rect.y, aCell.rect.width, aCell.rect.height);
        paintBlack(page, cCell.rect.x, cCell.rect.y, cCell.rect.width, cCell.rect.height);
        expect(detectChoiceAnswer(page, block).sort()).toEqual(['A', 'C']);
    });

    it('returns [] for a block with no option letters', () => {
        const page = solidImage(PAGE_WIDTH, PAGE_HEIGHT, 255);
        expect(detectChoiceAnswer(page, choiceBlock({ space: { kind: 'short' } }))).toEqual([]);
    });
});

describe('grid detection', () => {
    function gridBlock(rows = 3, letters = ['A', 'B', 'C']): AnswerBlockGeometry {
        return {
            questionId: 'g',
            number: 1,
            space: { kind: 'grid', gridRows: rows, optionLetters: letters },
            x: 10,
            y: 40,
            width: 190,
            height: 10 + rows * GRID_ROW_MM,
        };
    }
    const fill = (img: RgbaImage, rect: { x: number; y: number; width: number; height: number }) =>
        paintBlack(img, Math.round(rect.x), Math.round(rect.y), Math.round(rect.width), Math.round(rect.height));

    it('places each row one GRID_ROW_MM below the last, after the row number', () => {
        const cells = gridCellRects(gridBlock());
        expect(cells).toHaveLength(3);
        expect(cells[0][0].rect).toEqual({
            x: 10 + GRID_ROW_LABEL_MM,
            y: 40 + ANSWER_SPACE_TOP_MM,
            width: GRID_CELL_MM,
            height: GRID_CELL_MM,
        });
        expect(cells[2][1].rect.y - cells[0][1].rect.y).toBe(2 * GRID_ROW_MM);
        expect(cells[0][1].rect.x - cells[0][0].rect.x).toBe(GRID_CELL_MM + CHOICE_CELL_GAP_MM);
    });

    it('uses a row’s own letters when rows differ', () => {
        const block = gridBlock(2, ['A', 'B', 'C']);
        block.space.rowLetters = [
            ['A', 'B', 'C'],
            ['A', 'B'],
        ];
        expect(gridCellRects(block)[1].map((c) => c.letter)).toEqual(['A', 'B']);
    });

    it('reads one filled bubble per row, leaves blank rows empty and flags a row with two', () => {
        // 1 px per mm on an A4-sized page, so mm rects map straight onto pixels.
        const page = solidImage(210, 297, 255);
        const block = gridBlock();
        const cells = gridCellRects(block);
        fill(page, cells[0][2].rect);
        fill(page, cells[2][0].rect);
        fill(page, cells[2][1].rect);
        expect(detectGridAnswer(page, block)).toEqual({ letters: ['C', null, null], ambiguousRows: [2] });
    });

    it('reads every filled box of a multi-select row, but not a row that is dark all over', () => {
        const page = solidImage(210, 297, 255);
        const block = gridBlock();
        const cells = gridCellRects(block);
        fill(page, cells[0][0].rect);
        fill(page, cells[0][2].rect);
        for (const cell of cells[2]) fill(page, cell.rect);
        expect(detectGridMarks(page, block)).toEqual({ marks: [['A', 'C'], [], []], ambiguousRows: [2] });
    });

    it('does not read a row where every bubble is dark', () => {
        const page = solidImage(210, 297, 255);
        const block = gridBlock(1);
        for (const cell of gridCellRects(block)[0]) fill(page, cell.rect);
        expect(detectGridAnswer(page, block)).toEqual({ letters: [null], ambiguousRows: [0] });
    });

    it('does not guess when every bubble is dark but one stands out', () => {
        const page = solidImage(210, 297, 255);
        const block = gridBlock(1);
        const [a, b, c] = gridCellRects(block)[0];
        fill(page, a.rect);
        // The other two bubbles are inked about a third: dark enough to count, too light to stand out.
        for (const cell of [b, c]) {
            const half = { ...cell.rect, height: cell.rect.height * 0.35 };
            fill(page, half);
        }
        expect(detectGridAnswer(page, block)).toEqual({ letters: [null], ambiguousRows: [0] });
    });
});
