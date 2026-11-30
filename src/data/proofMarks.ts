import type { MarkOperation } from '../types';
import { getMarkGlyph, type MarkGlyph, type MarkGlyphId } from './markGlyphs';

/**
 * The symbol set: one entry per mark a teacher can place. A registry rather than a map of
 * components, so adding a symbol is one data edit plus five locale files (PM-02).
 *
 * Ids are deliberately the strings the glyph table uses: a stored mark, and a PM-01 proof code such
 * as `sp` or `del`, then resolves to a symbol without a second lookup table. They stay separate
 * types all the same — a glyph can be redrawn or renamed without rewriting saved marks.
 */
export type ProofMarkId =
    | 'del'
    | 'ins'
    | 'space'
    | 'closeup'
    | 'para'
    | 'tr'
    | 'sp'
    | 'query'
    | 'caps'
    | 'lc'
    | 'ital'
    | 'bf'
    | 'ul'
    | 'comma'
    | 'period'
    | 'apostrophe'
    | 'align-left'
    | 'align-center'
    | 'align-right';

/**
 * A palette group, in palette order. The family owns the in-text cue style (one cue per family);
 * the symbol owns the exact instruction, and the rail glyph plus the label carry that.
 */
export type ProofMarkFamily = 'delete' | 'insert' | 'replace' | 'type-style' | 'align' | 'advisory';

export const PROOF_MARK_FAMILIES: readonly ProofMarkFamily[] = [
    'delete',
    'insert',
    'replace',
    'type-style',
    'align',
    'advisory',
];

export interface ProofMark {
    id: ProofMarkId;
    glyph: MarkGlyphId;
    family: ProofMarkFamily;
    /** null means advisory: the mark asks the author to act, it never applies a change itself. */
    operation: MarkOperation | null;
    /** An instruction, not a glyph name — the glyph is the recognition aid, the label the meaning. */
    labelKey: `proofMarks.${ProofMarkId}.label`;
    /**
     * How accepting this symbol derives its text edit (PM-12). A symbol without one is either
     * formatting (PM-11) or advisory; derivation lives in the registry so adding a symbol is still
     * one data edit, and the planner never invents a rule from the symbol's name.
     */
    derive?: TextDerivation;
}

/**
 * What the teacher's mark means in text terms. `text` is the literal a punctuation or space mark
 * contributes when the mark itself carries none; `align` is the block value an alignment mark sets.
 */
export type TextDerivation =
    | { kind: 'delete' }
    | { kind: 'closeup' }
    | { kind: 'insert'; text?: string }
    | { kind: 'split-block' }
    | { kind: 'transpose' }
    | { kind: 'replace' }
    | { kind: 'align'; align: 'left' | 'center' | 'right' };

/*
 * Deliberately not ported from CMOS/ISO proofreading:
 * - hair space, letter spacing and equalise-space change tracking against a fixed measure, and a
 *   reflowable HTML document has no measure for them to correct;
 * - wrong fount, roman and small caps have no HTML equivalent — the type-style marks cover exactly
 *   what the editor can set;
 * - stet is a proofreader's self-cancel, not teacher feedback: rejecting a mark is the app's undo.
 */
export const PROOF_MARKS: Readonly<Record<ProofMarkId, ProofMark>> = {
    del: {
        id: 'del',
        glyph: 'del',
        family: 'delete',
        operation: 'deleteRange',
        labelKey: 'proofMarks.del.label',
        derive: { kind: 'delete' },
    },
    ins: {
        id: 'ins',
        glyph: 'ins',
        family: 'insert',
        operation: 'insertText',
        labelKey: 'proofMarks.ins.label',
        derive: { kind: 'insert' },
    },
    space: {
        id: 'space',
        glyph: 'space',
        family: 'insert',
        operation: 'insertText',
        labelKey: 'proofMarks.space.label',
        derive: { kind: 'insert', text: ' ' },
    },
    closeup: {
        id: 'closeup',
        glyph: 'closeup',
        family: 'delete',
        operation: 'deleteRange',
        labelKey: 'proofMarks.closeup.label',
        derive: { kind: 'closeup' },
    },
    para: {
        id: 'para',
        glyph: 'para',
        family: 'insert',
        operation: 'splitBlock',
        labelKey: 'proofMarks.para.label',
        derive: { kind: 'split-block' },
    },
    tr: {
        id: 'tr',
        glyph: 'tr',
        family: 'replace',
        operation: 'transposeRanges',
        labelKey: 'proofMarks.tr.label',
        derive: { kind: 'transpose' },
    },
    sp: {
        id: 'sp',
        glyph: 'sp',
        family: 'replace',
        operation: 'replaceRange',
        labelKey: 'proofMarks.sp.label',
        // The planner never guesses a spelling: without the teacher's replacement it is advisory.
        derive: { kind: 'replace' },
    },
    query: { id: 'query', glyph: 'query', family: 'advisory', operation: null, labelKey: 'proofMarks.query.label' },
    caps: {
        id: 'caps',
        glyph: 'caps',
        family: 'type-style',
        operation: 'setTextCase',
        labelKey: 'proofMarks.caps.label',
    },
    lc: { id: 'lc', glyph: 'lc', family: 'type-style', operation: 'setTextCase', labelKey: 'proofMarks.lc.label' },
    ital: { id: 'ital', glyph: 'ital', family: 'type-style', operation: 'setMark', labelKey: 'proofMarks.ital.label' },
    bf: { id: 'bf', glyph: 'bf', family: 'type-style', operation: 'setMark', labelKey: 'proofMarks.bf.label' },
    ul: { id: 'ul', glyph: 'ul', family: 'type-style', operation: 'setMark', labelKey: 'proofMarks.ul.label' },
    comma: {
        id: 'comma',
        glyph: 'comma',
        family: 'insert',
        operation: 'insertText',
        labelKey: 'proofMarks.comma.label',
        derive: { kind: 'insert', text: ',' },
    },
    period: {
        id: 'period',
        glyph: 'period',
        family: 'insert',
        operation: 'insertText',
        labelKey: 'proofMarks.period.label',
        derive: { kind: 'insert', text: '.' },
    },
    apostrophe: {
        id: 'apostrophe',
        glyph: 'apostrophe',
        family: 'insert',
        operation: 'insertText',
        labelKey: 'proofMarks.apostrophe.label',
        derive: { kind: 'insert', text: "'" },
    },
    'align-left': {
        id: 'align-left',
        glyph: 'align-left',
        family: 'align',
        operation: 'setBlockAttr',
        labelKey: 'proofMarks.align-left.label',
        derive: { kind: 'align', align: 'left' },
    },
    'align-center': {
        id: 'align-center',
        glyph: 'align-center',
        family: 'align',
        operation: 'setBlockAttr',
        labelKey: 'proofMarks.align-center.label',
        derive: { kind: 'align', align: 'center' },
    },
    'align-right': {
        id: 'align-right',
        glyph: 'align-right',
        family: 'align',
        operation: 'setBlockAttr',
        labelKey: 'proofMarks.align-right.label',
        derive: { kind: 'align', align: 'right' },
    },
};

export const PROOF_MARK_IDS = Object.keys(PROOF_MARKS) as ProofMarkId[];

/**
 * Alt + digit reaches a family in the palette, in palette order. The digit depends on the order of
 * `PROOF_MARK_FAMILIES`, so a new family takes the next free digit rather than renumbering.
 */
export const PROOF_MARK_FAMILY_SHORTCUTS: Readonly<Record<ProofMarkFamily, string>> = {
    delete: '1',
    insert: '2',
    replace: '3',
    'type-style': '4',
    align: '5',
    advisory: '6',
};

export function shortcutFor(family: ProofMarkFamily): string {
    return PROOF_MARK_FAMILY_SHORTCUTS[family];
}

export function familyForShortcut(key: string): ProofMarkFamily | null {
    return PROOF_MARK_FAMILIES.find((family) => PROOF_MARK_FAMILY_SHORTCUTS[family] === key) ?? null;
}

export function familyLabelKey(family: ProofMarkFamily): `proofMarks.families.${ProofMarkFamily}` {
    return `proofMarks.families.${family}`;
}

export interface ProofMarkFamilyGroup {
    family: ProofMarkFamily;
    symbols: ProofMark[];
}

const ADVISORY_FALLBACK = PROOF_MARKS.query;

/*
 * Mark ids arrive from storage and sync, so they are untrusted: they can name a symbol this build
 * dropped. Every accessor resolves through this one fallback instead of throwing or returning
 * undefined, and query is the honest answer - it asks the author, it never applies a change.
 */
export function getSymbol(id: string): ProofMark {
    return Object.prototype.hasOwnProperty.call(PROOF_MARKS, id) ? PROOF_MARKS[id as ProofMarkId] : ADVISORY_FALLBACK;
}

export function getGlyph(id: string): MarkGlyph {
    return getMarkGlyph(getSymbol(id).glyph);
}

export function operationFor(symbolId: string): MarkOperation | null {
    return getSymbol(symbolId).operation;
}

/** The palette contents in palette order, every declared family present even when it is empty. */
export function symbolsByFamily(): ProofMarkFamilyGroup[] {
    return PROOF_MARK_FAMILIES.map((family) => ({
        family,
        symbols: PROOF_MARK_IDS.map((id) => PROOF_MARKS[id]).filter((mark) => mark.family === family),
    }));
}
