let locked: HTMLElement[] = [];

/**
 * Pins every cell of the table row about to be dragged to its current width. @hello-pangea/dnd
 * lifts the dragged `<tr>` out of the table's layout (`position: fixed`), where its cells would
 * otherwise shrink to their content and the floating row would no longer line up with its columns.
 * Returns whether the draggable is a table row; a no-op when it is not.
 */
export function lockTableRowCells(draggableId: string): boolean {
    unlockTableRowCells();
    const row = document.querySelector<HTMLTableRowElement>(`tr[data-rfd-draggable-id="${CSS.escape(draggableId)}"]`);
    if (!row) return false;
    const cells = Array.from(row.cells);
    const widths = cells.map((cell) => cell.getBoundingClientRect().width);
    cells.forEach((cell, i) => {
        cell.style.boxSizing = 'border-box';
        cell.style.width = `${widths[i]}px`;
    });
    locked = cells;
    return true;
}

export function unlockTableRowCells(): void {
    for (const cell of locked) {
        cell.style.removeProperty('box-sizing');
        cell.style.removeProperty('width');
    }
    locked = [];
}
