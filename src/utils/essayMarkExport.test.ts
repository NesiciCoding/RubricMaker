import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { getTipTapExtensions } from '../components/Editor/tiptapExtensions';
import type { DocumentMark } from '../types';
import { annotateEssayHtml, marksForEssay, type EssayMarkLabels } from './essayMarkExport';
import { hashSnippet, findTextRange } from './proofRail';
import { htmlToDocxChildren } from './essayExport';

const HTML = '<p>The cat sat on teh mat.</p><p>It was <strong>very</strong> happy.</p>';
const labels: EssayMarkLabels = {
    symbol: (id) => `label:${id}`,
    heading: 'Proofreading marks',
    paragraph: (n) => `Paragraph ${n}`,
    unplaced: 'Not placed',
};

function mark(needle: string, symbolId: string, extra: Partial<DocumentMark> = {}): DocumentMark {
    const editor = new Editor({ content: HTML, extensions: getTipTapExtensions() });
    try {
        const [head, tail = head] = needle.split('…');
        const range = {
            from: findTextRange(editor.state.doc, head!)!.from,
            to: findTextRange(editor.state.doc, tail)!.to,
        };
        const text = editor.state.doc.textBetween(range.from, range.to, ' ', ' ');
        return {
            id: `${symbolId}-${needle}`,
            attachmentId: 'att',
            essayId: 'sub-1',
            authorId: 't',
            symbolId,
            anchor: range,
            status: 'noted',
            snippetHash: hashSnippet(text),
            createdAt: '2026-01-01',
            ...extra,
        };
    } finally {
        editor.destroy();
    }
}

describe('annotateEssayHtml', () => {
    it('returns the essay untouched when there are no visible marks', () => {
        const rejected = mark('teh', 'sp', { status: 'rejected' });
        expect(annotateEssayHtml(HTML, [], labels)).toEqual({ html: HTML, placed: [] });
        expect(annotateEssayHtml(HTML, [rejected], labels).html).toBe(HTML);
    });

    it('draws a strike for delete, an underline otherwise, and a code chip after the words', () => {
        const { html } = annotateEssayHtml(
            HTML,
            [mark('cat', 'del'), mark('teh', 'sp', { payload: { text: 'the' } })],
            labels
        );
        expect(html).toContain('<s data-proof-cue="delete" style="color:#991b1b">cat</s><sup data-proof-chip');
        expect(html).toContain('<u data-proof-cue="replace" style="color:#991b1b">teh</u>');
        expect(html).toContain('[sp]');
        expect(html).toContain('→ “the”');
    });

    it('lists marks per paragraph with the plain-language label', () => {
        const { html, placed } = annotateEssayHtml(
            HTML,
            [mark('teh', 'sp'), mark('happy', 'query', { note: 'tone?' })],
            labels
        );
        expect(placed.map((p) => p.paragraph)).toEqual([1, 2]);
        expect(html).toContain('<h2>Proofreading marks</h2>');
        expect(html).toContain('Paragraph 1');
        expect(html).toContain('Paragraph 2');
        expect(html).toContain('label:sp');
        expect(html).toContain('tone?');
    });

    it('wraps a range that crosses formatting without changing the essay text', () => {
        const { html } = annotateEssayHtml(HTML, [mark('was…very', 'del')], labels);
        const dom = new DOMParser().parseFromString(html, 'text/html');
        dom.querySelectorAll('[data-proof-chip]').forEach((c) => c.remove());
        const essayText = Array.from(dom.querySelectorAll('p'))
            .slice(0, 2)
            .map((p) => p.textContent)
            .join('|');
        expect(essayText).toBe('The cat sat on teh mat.|It was very happy.');
        expect(dom.querySelectorAll('s[data-proof-cue]').length).toBe(2);
    });

    it('lists, never draws, a mark whose text no longer matches', () => {
        const stale = mark('teh', 'sp', { snippetHash: 'nope' });
        const { html, placed } = annotateEssayHtml(HTML, [stale], labels);
        expect(placed[0]).toMatchObject({ paragraph: null });
        expect(html).not.toContain('data-proof-cue');
        expect(html).toContain('Not placed');
    });

    it('escapes teacher notes', () => {
        const { html } = annotateEssayHtml(HTML, [mark('teh', 'sp', { note: '<img src=x onerror=1>' })], labels);
        expect(html).not.toContain('<img');
        expect(html).toContain('&lt;img');
    });

    it('survives the DOCX converter, codes and list included', () => {
        const { html } = annotateEssayHtml(HTML, [mark('cat', 'del'), mark('teh', 'sp')], labels);
        expect(htmlToDocxChildren(html).length).toBeGreaterThan(4);
    });
});

describe('marksForEssay', () => {
    it('keeps only the marks of one submission', () => {
        const a = mark('cat', 'del');
        const b = mark('teh', 'sp', { essayId: 'other' });
        expect(marksForEssay([a, b], 'sub-1')).toEqual([a]);
    });
});
