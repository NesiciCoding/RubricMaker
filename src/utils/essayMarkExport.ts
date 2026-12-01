import { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { getTipTapExtensions } from '../components/Editor/tiptapExtensions';
import { getSymbol } from '../data/proofMarks';
import type { DocumentMark } from '../types';
import { resolveMarkRange } from './proofRail';

/** Print ink for a mark: 8.31:1 on white, the same floor the on-screen rail is held to. */
const MARK_INK = '#991b1b';

export interface EssayMarkLabels {
    /** Plain-language instruction for a registry symbol, e.g. "spelling: replace the word". */
    symbol: (symbolId: string) => string;
    heading: string;
    paragraph: (n: number) => string;
    unplaced: string;
}

export interface PlacedMark {
    mark: DocumentMark;
    /** 1-based block the mark sits in; null when its anchor no longer matches the essay. */
    paragraph: number | null;
    snippet: string;
}

/**
 * Text offset of a ProseMirror position counting only characters, the coordinate the exported DOM
 * shares with the document: TipTap serialises text in document order and leaf nodes add none.
 */
function textOffset(doc: PMNode, pos: number): number {
    return doc.textBetween(0, pos, '', '').length;
}

function textNodes(root: Element): Text[] {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) =>
            node.parentElement?.closest('[data-proof-chip]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    const nodes: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
    return nodes;
}

function blockIndex(body: Element, node: Node): number | null {
    let top: Node | null = node;
    while (top && top.parentNode !== body) top = top.parentNode;
    if (!top) return null;
    return Array.prototype.indexOf.call(body.children, top) + 1;
}

function wrapSegment(text: Text, start: number, end: number, family: string): HTMLElement {
    const doc = text.ownerDocument;
    const middle = start > 0 ? text.splitText(start) : text;
    if (end - start < middle.length) middle.splitText(end - start);
    const wrapper = doc.createElement(family === 'delete' ? 's' : 'u');
    wrapper.setAttribute('data-proof-cue', family);
    wrapper.setAttribute('style', `color:${MARK_INK}`);
    middle.parentNode?.insertBefore(wrapper, middle);
    wrapper.appendChild(middle);
    return wrapper;
}

function chip(doc: Document, code: string): HTMLElement {
    const el = doc.createElement('sup');
    el.setAttribute('data-proof-chip', '');
    el.setAttribute('style', `color:${MARK_INK}`);
    const strong = doc.createElement('b');
    strong.textContent = `[${code}]`;
    el.appendChild(strong);
    return el;
}

function escapeText(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function markLine(placed: PlacedMark, labels: EssayMarkLabels): string {
    const { mark, snippet } = placed;
    const parts = [`<strong>${escapeText(mark.symbolId)}</strong> — ${escapeText(labels.symbol(mark.symbolId))}`];
    if (snippet) parts.push(`“${escapeText(snippet)}”`);
    if (mark.payload?.text) parts.push(`→ “${escapeText(mark.payload.text)}”`);
    if (mark.note) parts.push(escapeText(mark.note));
    return `<li>${parts.join(' · ')}</li>`;
}

function listHtml(placed: PlacedMark[], labels: EssayMarkLabels): string {
    const groups = new Map<number | null, PlacedMark[]>();
    for (const p of placed) groups.set(p.paragraph, [...(groups.get(p.paragraph) ?? []), p]);
    const ordered = [...groups.keys()].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
    const body = ordered
        .map((key) => {
            const title = key === null ? labels.unplaced : labels.paragraph(key);
            return `<p><strong>${escapeText(title)}</strong></p><ul>${groups
                .get(key)!
                .map((p) => markLine(p, labels))
                .join('')}</ul>`;
        })
        .join('');
    return `<h2>${escapeText(labels.heading)}</h2>${body}`;
}

/**
 * The essay with its proofreading marks drawn as plain tags: strike for a deletion, underline for
 * everything else and a superscript `[code]` after the words — followed by a per-paragraph list of
 * what each mark asks. Deliberately layout-free (no rail geometry, no absolute positioning), so one
 * HTML string feeds the DOCX converter and the PDF print path alike and the style template still
 * applies. Rejected marks are left out; a mark whose anchor no longer matches the essay is listed,
 * never drawn on other words.
 */
export function annotateEssayHtml(
    html: string,
    marks: readonly DocumentMark[],
    labels: EssayMarkLabels
): { html: string; placed: PlacedMark[] } {
    const visible = marks.filter((m) => m.status !== 'rejected');
    if (visible.length === 0) return { html, placed: [] };

    const editor = new Editor({ content: html, extensions: getTipTapExtensions() });
    try {
        const pmDoc = editor.state.doc;
        const dom = new DOMParser().parseFromString(`<body>${editor.getHTML()}</body>`, 'text/html');
        const body = dom.body;

        const ordered = [...visible].sort((a, b) => a.anchor.from - b.anchor.from);
        const placed: PlacedMark[] = [];
        for (const mark of ordered) {
            const range = resolveMarkRange(pmDoc, mark);
            if (!range) {
                placed.push({ mark, paragraph: null, snippet: '' });
                continue;
            }
            const start = textOffset(pmDoc, range.from);
            const end = textOffset(pmDoc, range.to);
            const family = getSymbol(mark.symbolId).family;
            const snippet = pmDoc.textBetween(range.from, range.to, ' ', ' ');

            let cursor = 0;
            let first: Text | null = null;
            let last: HTMLElement | null = null;
            for (const node of textNodes(body)) {
                const length = node.length;
                const segStart = Math.max(start, cursor) - cursor;
                const segEnd = Math.min(end, cursor + length) - cursor;
                if (segEnd > segStart) {
                    first ??= node;
                    last = wrapSegment(node, segStart, segEnd, family);
                }
                cursor += length;
                if (cursor >= end) break;
            }
            if (!last || !first) {
                placed.push({ mark, paragraph: null, snippet });
                continue;
            }
            last.after(chip(dom, mark.symbolId));
            placed.push({ mark, paragraph: blockIndex(body, last), snippet });
        }

        const anyPlaced = placed.length > 0;
        return {
            html: body.innerHTML + (anyPlaced ? listHtml(placed, labels) : ''),
            placed,
        };
    } finally {
        editor.destroy();
    }
}

/** Marks that belong to one essay submission, in the order the review surface stores them. */
export function marksForEssay(marks: readonly DocumentMark[], essayId: string): DocumentMark[] {
    return marks.filter((m) => m.essayId === essayId);
}
