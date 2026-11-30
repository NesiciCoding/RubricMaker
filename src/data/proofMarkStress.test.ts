import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import {
    PROOF_MARK_STRESS_ESSAY,
    PROOF_MARK_STRESS_MARK_COUNT,
    PROOF_MARK_STRESS_PARAGRAPHS,
    buildProofMarkStress,
} from './proofMarkStress';
import { getTipTapExtensions } from '../components/Editor/tiptapExtensions';
import { A4_PAGE_HEIGHT, RAIL_LINE_PITCH, resolveMarkRange } from '../utils/proofRail';

/** Conservative chars per rendered line, used only to size the fixture, never to position marks. */
const NOMINAL_CHARS_PER_LINE = 90;

describe('proof-mark density fixture (PM-10)', () => {
    const marks = buildProofMarkStress('att-1', 'teacher-1');

    it('builds 200 marks with unique ids, in document order', () => {
        expect(marks).toHaveLength(PROOF_MARK_STRESS_MARK_COUNT);
        expect(new Set(marks.map((m) => m.id)).size).toBe(PROOF_MARK_STRESS_MARK_COUNT);
        expect(new Set(marks.map((m) => m.symbolId)).size).toBeGreaterThan(1);

        const froms = marks.map((m) => m.anchor.from);
        expect([...froms].sort((a, b) => a - b)).toEqual(froms);
    });

    it('is long enough to fill three A4 sheets at the production metrics', () => {
        const lines = PROOF_MARK_STRESS_PARAGRAPHS.reduce(
            (total, text) => total + Math.ceil(text.length / NOMINAL_CHARS_PER_LINE),
            0
        );
        const linesPerSheet = Math.floor(A4_PAGE_HEIGHT / RAIL_LINE_PITCH);
        expect(linesPerSheet).toBe(40);
        expect(lines).toBeGreaterThanOrEqual(linesPerSheet * 3);
        expect(PROOF_MARK_STRESS_PARAGRAPHS.length).toBeGreaterThan(linesPerSheet);
    });

    it('anchors every mark on text the parsed essay really contains', () => {
        const editor = new Editor({ content: PROOF_MARK_STRESS_ESSAY, extensions: getTipTapExtensions() });
        try {
            for (const mark of marks) {
                const range = resolveMarkRange(editor.state.doc, mark);
                expect(range, `${mark.id} does not resolve against the essay`).not.toBeNull();
                expect(editor.state.doc.textBetween(range!.from, range!.to).length).toBeGreaterThanOrEqual(3);
            }
        } finally {
            editor.destroy();
        }
    });

    it('spreads the marks across all three sheet-sized spans', () => {
        const editor = new Editor({ content: PROOF_MARK_STRESS_ESSAY, extensions: getTipTapExtensions() });
        try {
            const third = editor.state.doc.content.size / 3;
            const perSpan = [0, 0, 0];
            for (const mark of marks) {
                perSpan[Math.min(2, Math.floor(mark.anchor.from / third))] += 1;
            }
            expect(perSpan.every((count) => count >= 40)).toBe(true);
        } finally {
            editor.destroy();
        }
    });
});
