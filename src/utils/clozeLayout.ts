import type { ClozeSegment } from './clozeParse';
import type { ClozeLayout } from '../types';

/** One line of a cloze passage, as the segments on it. */
export type ClozeLine = ClozeSegment[];

/** The passage split into lines at its line breaks; gaps never contain one, so they stay whole. Blank lines are dropped. */
export function clozeLines(segments: ClozeSegment[]): ClozeLine[] {
    const lines: ClozeLine[] = [[]];
    for (const segment of segments) {
        if (segment.type === 'gap') {
            lines[lines.length - 1].push(segment);
            continue;
        }
        segment.text.split('\n').forEach((part, i) => {
            if (i > 0) lines.push([]);
            if (part) lines[lines.length - 1].push({ type: 'text', text: part });
        });
    }
    return lines.filter((line) => line.some((s) => s.type === 'gap' || s.text.trim()));
}

/**
 * Each line split into table cells at `|`. A gap's alternatives are already parsed out of the text,
 * so only a `|` the teacher typed between cells splits a row. Cell text is trimmed at the cell edges.
 */
export function clozeTableRows(segments: ClozeSegment[]): ClozeLine[][] {
    return clozeLines(segments).map((line) => {
        const cells: ClozeLine[] = [[]];
        for (const segment of line) {
            if (segment.type === 'gap') {
                cells[cells.length - 1].push(segment);
                continue;
            }
            segment.text.split('|').forEach((part, i) => {
                if (i > 0) cells.push([]);
                if (part) cells[cells.length - 1].push({ type: 'text', text: part });
            });
        }
        return cells.map((cell) =>
            cell
                .map((segment, i) => {
                    if (segment.type === 'gap') return segment;
                    let text = segment.text;
                    if (i === 0) text = text.trimStart();
                    if (i === cell.length - 1) text = text.trimEnd();
                    return { type: 'text' as const, text };
                })
                .filter((segment) => segment.type === 'gap' || segment.text)
        );
    });
}

/** The layout a plain-text passage is shown in; a formatted prompt keeps its own markup. */
export function effectiveClozeLayout(layout: ClozeLayout | undefined): ClozeLayout {
    return layout === 'notes' || layout === 'table' ? layout : 'prose';
}
