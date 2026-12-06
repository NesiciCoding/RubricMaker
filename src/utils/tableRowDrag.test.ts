import { afterEach, describe, expect, it } from 'vitest';
import { lockTableRowCells, unlockTableRowCells } from './tableRowDrag';

function mountRow(id: string) {
    document.body.innerHTML = `<table><tbody><tr data-rfd-draggable-id="${id}"><td>a</td><td>b</td></tr></tbody></table>`;
    const cells = Array.from(document.querySelectorAll('td'));
    cells.forEach((cell, i) => (cell.getBoundingClientRect = () => ({ width: 100 + i * 50 }) as DOMRect));
    return cells;
}

describe('tableRowDrag', () => {
    afterEach(() => {
        unlockTableRowCells();
        document.body.innerHTML = '';
    });

    it('pins each cell of the dragged row to its width and releases it afterwards', () => {
        const cells = mountRow('r1');
        lockTableRowCells('r1');
        expect(cells.map((cell) => cell.style.width)).toEqual(['100px', '150px']);
        unlockTableRowCells();
        expect(cells.map((cell) => cell.style.width)).toEqual(['', '']);
    });

    it('does nothing for a draggable that is not a table row', () => {
        document.body.innerHTML = '<div data-rfd-draggable-id="card"></div>';
        expect(() => lockTableRowCells('card')).not.toThrow();
    });
});
