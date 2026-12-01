import { getSchema } from '@tiptap/core';
import { DOMParser as PMDOMParser, DOMSerializer, Schema } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import i18n from '../i18n';
import { getTipTapExtensions } from '../components/Editor/tiptapExtensions';
import { getSymbol, type ProofMarkFamily } from '../data/proofMarks';
import type { DocumentMark } from '../types';
import { resolveMarkRange } from './proofRail';

/** The ink the cues share on paper; matches `--page-mark-ink` on the review surface. */
const CUE_INK = '#991b1b';

export interface MarkListItem {
    /** 1-based top-level paragraph the mark starts in, the same number the on-screen list groups by. */
    block: number;
    symbolId: string;
    glyph: string;
    /** The localised instruction for the symbol, e.g. "replace the word". */
    label: string;
    snippet: string;
    replacement: string | null;
    note: string | null;
}

export interface MarkedEssay {
    html: string;
    listByParagraph: MarkListItem[];
}

/** Tags the DOCX and print exporters already understand, so a cue needs no new rendering path. */
const CUE_TAG: Record<ProofMarkFamily, 's' | 'u' | 'span'> = {
    delete: 's',
    insert: 'u',
    replace: 'u',
    'type-style': 'span',
    align: 'span',
    advisory: 'span',
};

let cachedSchema: Schema | null = null;

/**
 * The editor's schema plus an overlap-friendly cue mark and an inline chip node. Neither changes
 * ProseMirror positions, so a stored anchor resolves identically here and in the editor.
 */
function exportSchema(): Schema {
    if (cachedSchema) return cachedSchema;
    const base = getSchema(getTipTapExtensions());
    cachedSchema = new Schema({
        nodes: base.spec.nodes.addToEnd('proofChip', {
            group: 'inline',
            inline: true,
            atom: true,
            selectable: false,
            attrs: { text: { default: '' } },
            toDOM: (node) => ['sup', { class: 'proof-cue-chip', style: `color:${CUE_INK}` }, String(node.attrs.text)],
        }),
        marks: base.spec.marks.addToEnd('proofCue', {
            excludes: '',
            attrs: { tag: { default: 'span' }, family: { default: 'advisory' } },
            toDOM: (mark) => [
                String(mark.attrs.tag),
                { class: `proof-cue proof-cue-${String(mark.attrs.family)}`, style: `color:${CUE_INK}` },
                0,
            ],
        }),
    });
    return cachedSchema;
}

/**
 * Burns the proofreading marks of one essay into its HTML as inline cues (strike, underline, a
 * superscript chip) and returns the per-paragraph instruction list that goes beneath it. A mark whose
 * anchor is out of bounds or whose snippet hash no longer matches is dropped, never drawn on other
 * words — the same rule the margin rail applies. Rejected marks are left out: the teacher withdrew
 * them. With nothing to draw the input HTML comes back untouched.
 */
export function buildMarkedEssay({
    html,
    marks,
}: {
    html: string;
    marks: readonly DocumentMark[];
    dir?: 'ltr' | 'rtl';
}): MarkedEssay {
    const candidates = marks.filter((mark) => mark.status !== 'rejected');
    if (candidates.length === 0) return { html, listByParagraph: [] };

    const schema = exportSchema();
    const body = new window.DOMParser().parseFromString(html, 'text/html').body;
    const doc = PMDOMParser.fromSchema(schema).parse(body);

    const resolved = candidates
        .flatMap((mark) => {
            const range = resolveMarkRange(doc, mark);
            return range ? [{ mark, range }] : [];
        })
        .sort((a, b) => a.range.from - b.range.from || a.range.to - b.range.to);
    if (resolved.length === 0) return { html, listByParagraph: [] };

    const cueType = schema.marks.proofCue;
    const chipType = schema.nodes.proofChip;
    const tr = new Transform(doc);
    for (const { mark, range } of resolved) {
        const symbol = getSymbol(mark.symbolId);
        tr.addMark(range.from, range.to, cueType.create({ tag: CUE_TAG[symbol.family], family: symbol.family }));
    }
    // Descending, so each insert leaves the positions still to be used untouched; equal ends are
    // inserted last-first because an insert at the same spot lands before the one placed earlier.
    for (const { mark, range } of [...resolved].sort(
        (a, b) => b.range.to - a.range.to || b.range.from - a.range.from
    )) {
        try {
            tr.insert(range.to, chipType.create({ text: getSymbol(mark.symbolId).glyph }));
        } catch {
            // A position that cannot hold an inline node keeps its cue and loses only the chip.
        }
    }

    const holder = document.createElement('div');
    holder.appendChild(DOMSerializer.fromSchema(schema).serializeFragment(tr.doc.content));

    const listByParagraph = resolved.map(({ mark, range }) => {
        const symbol = getSymbol(mark.symbolId);
        return {
            block: doc.resolve(range.from).index(0) + 1,
            symbolId: mark.symbolId,
            glyph: symbol.glyph,
            label: i18n.t(symbol.labelKey),
            snippet: doc.textBetween(range.from, range.to, ' ', ' '),
            replacement: mark.payload?.text ?? null,
            note: mark.note ?? null,
        };
    });
    listByParagraph.sort((a, b) => a.block - b.block);

    return { html: holder.innerHTML, listByParagraph };
}

/** One list line, worded like the printed `ProofMarkList`: `recieve → receive — spelling…`. */
export function formatMarkLine(item: MarkListItem): string {
    const subject = [item.snippet, item.replacement].filter(Boolean).join(' → ');
    return `${item.glyph}  ${subject ? `${subject} — ` : ''}${item.label}${item.note ? ` (${item.note})` : ''}`;
}

export function markListTitle(count: number): string {
    return i18n.t('proofMarks.list.title', { count });
}

export function markListParagraphLabel(block: number): string {
    return i18n.t('proofMarks.list.paragraph', { index: block });
}

/** Groups consecutive items by paragraph, in reading order. */
export function groupMarkList(items: readonly MarkListItem[]): { block: number; items: MarkListItem[] }[] {
    const groups: { block: number; items: MarkListItem[] }[] = [];
    for (const item of items) {
        const last = groups[groups.length - 1];
        if (last && last.block === item.block) last.items.push(item);
        else groups.push({ block: item.block, items: [item] });
    }
    return groups;
}
