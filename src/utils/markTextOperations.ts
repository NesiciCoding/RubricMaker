import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { Mapping } from '@tiptap/pm/transform';
import type { DocumentMark } from '../types';
import { getSymbol } from '../data/proofMarks';
import { markAnchorState, type TextRange } from './proofRail';

/**
 * The reasons a text-operation mark cannot be applied. They are advisory rather than errors: the
 * teacher's mark stays as placed, the essay is untouched, and the panel says why nothing happened.
 * Guessing here is the one thing this module must never do — a wrong guess edits a student's essay.
 */
export type TextOperationAdvisory =
    | 'across-blocks'
    | 'needs-two-words'
    | 'no-whitespace'
    | 'no-replacement'
    | 'already-there'
    | 'already-applied'
    | 'no-block';

export type TextOperationPlanResult =
    | { ok: true; plan: TextOperationPlan }
    | { ok: false; reason: 'not-text-operation' | 'stale-anchor' }
    | { ok: false; reason: 'advisory'; advisory: TextOperationAdvisory };

/** `applyTextMark`'s own result: the plan it derived, plus the dispatched transaction's mapping. */
export type ApplyTextMarkResult =
    | { ok: true; plan: TextOperationPlan; mapping: Mapping }
    | { ok: false; reason: 'not-text-operation' | 'stale-anchor' }
    | { ok: false; reason: 'advisory'; advisory: TextOperationAdvisory };

export interface TextOperationPlan {
    kind: 'deleteRange' | 'replaceRange' | 'insertText' | 'transposeRanges' | 'splitBlock' | 'setBlockAttr';
    from: number;
    to: number;
    /** Text to write for replace and insert; a human-readable fallback for transpose. */
    text?: string;
    /** A deletion that takes the adjacent space with it, so the words do not leave a double space. */
    removesSpace?: boolean;
    align?: 'left' | 'center' | 'right';
    /**
     * The two swapped words' own ranges for `transposeRanges`, absolute positions in the document
     * the plan was derived against. Applying the swap replays each word's own slice (so its marks
     * — bold, italic, … — travel with it) instead of rewriting the span as plain text.
     */
    swap?: { word1: TextRange; sep: TextRange; word2: TextRange };
}

export interface MarkSuggestion {
    /** i18n key of the sentence shown in the panel. */
    key: string;
    values?: Record<string, string>;
    /** Set instead of a plan when the mark is advisory: the reason is itself a localised key. */
    reasonKey?: string;
}

export const ADVISORY_KEYS: Readonly<Record<TextOperationAdvisory, string>> = {
    'across-blocks': 'proofMarks.apply.reason.acrossBlocks',
    'needs-two-words': 'proofMarks.apply.reason.needsTwoWords',
    'no-whitespace': 'proofMarks.apply.reason.noWhitespace',
    'no-replacement': 'proofMarks.apply.reason.noReplacement',
    'already-there': 'proofMarks.apply.reason.alreadyThere',
    'already-applied': 'proofMarks.apply.reason.alreadyApplied',
    'no-block': 'proofMarks.apply.reason.noBlock',
};

const SUGGESTION_KEYS: Readonly<Record<TextOperationPlan['kind'], string>> = {
    deleteRange: 'proofMarks.apply.suggestion.delete',
    replaceRange: 'proofMarks.apply.suggestion.replace',
    insertText: 'proofMarks.apply.suggestion.insert',
    transposeRanges: 'proofMarks.apply.suggestion.transpose',
    splitBlock: 'proofMarks.apply.suggestion.split',
    setBlockAttr: 'proofMarks.apply.suggestion.align',
};

function advisory(reason: TextOperationAdvisory): { ok: false; reason: 'advisory'; advisory: TextOperationAdvisory } {
    return { ok: false, reason: 'advisory', advisory: reason };
}

/** The textblock a position sits in, with the position just before the block itself. */
function textblockAt(doc: PMNode, pos: number): { node: PMNode; start: number } | null {
    const $pos = doc.resolve(pos);
    for (let depth = $pos.depth; depth > 0; depth -= 1) {
        const node = $pos.node(depth);
        if (node.isTextblock) return { node, start: $pos.before(depth) };
    }
    return null;
}

function charAt(node: PMNode, offset: number): string {
    if (offset < 0 || offset >= node.content.size) return '';
    return node.textBetween(offset, offset + 1);
}

function whitespaceStart(node: PMNode, offset: number): number {
    let start = offset;
    while (start > 0 && /\s/.test(charAt(node, start - 1))) start -= 1;
    return start;
}

function whitespaceEnd(node: PMNode, offset: number): number {
    let end = offset;
    while (end < node.content.size && /\s/.test(charAt(node, end))) end += 1;
    return end;
}

/** A short read of the block around a range, so a close-up instruction names the words it joins. */
function contextAround(block: PMNode, localFrom: number, localTo: number): string {
    const from = Math.max(0, localFrom - 20);
    const to = Math.min(block.content.size, localTo + 20);
    return block.textBetween(from, to, ' ', ' ').trim();
}

/**
 * Derives the edit a mark asks for against the document it sits in, or refuses with a reason.
 * Every rule is deterministic: the same document and mark always produce the same plan, and a range
 * that does not fit the rule becomes advisory instead of a near-enough edit.
 */
export function planTextOperation(doc: PMNode, mark: DocumentMark): TextOperationPlanResult {
    const derive = getSymbol(mark.symbolId).derive;
    if (!derive) return { ok: false, reason: 'not-text-operation' };
    // The same guard PM-11 uses: never edit text whose stored snippet no longer matches the mark.
    if (markAnchorState(doc, mark) !== 'anchored') return { ok: false, reason: 'stale-anchor' };
    // `reject` only flips `status`; it never reverts the edit. Without this, accepting a mark the
    // teacher later rejected (without undoing the edit itself) could re-derive and re-apply the
    // operation against whatever text now happens to sit at the anchor — most dangerously a
    // duplicate word, where the hash above still reads as "anchored" by coincidence.
    if (mark.appliedEdit) return advisory('already-applied');

    const { from, to } = mark.anchor;
    const fromBlock = textblockAt(doc, from);
    const toBlock = textblockAt(doc, to);
    if (!fromBlock || !toBlock) return advisory('no-block');
    if (fromBlock.start !== toBlock.start) return advisory('across-blocks');

    const block = fromBlock.node;
    const localFrom = from - fromBlock.start - 1;
    const localTo = to - fromBlock.start - 1;

    switch (derive.kind) {
        case 'delete': {
            const after = charAt(block, localTo);
            const before = charAt(block, localFrom - 1);
            // Only a deletion that spans a whole token — starts right after a boundary, or ends
            // right before one — may take the adjacent space with it. A sub-word selection (e.g.
            // "lo" out of "Hello world") must never reach past its own range just because the next
            // character happens to be a space, or it would swallow a space that was never marked.
            const startsAtWordBoundary = localFrom === 0 || /\s/.test(before);
            const endsAtWordBoundary = localTo >= block.content.size || /\s/.test(after);
            if (after === ' ' && startsAtWordBoundary) {
                return { ok: true, plan: { kind: 'deleteRange', from, to: to + 1, removesSpace: true } };
            }
            if (before === ' ' && endsAtWordBoundary) {
                return { ok: true, plan: { kind: 'deleteRange', from: from - 1, to, removesSpace: true } };
            }
            return { ok: true, plan: { kind: 'deleteRange', from, to } };
        }

        case 'closeup': {
            const inside = block.textBetween(localFrom, localTo);
            const innerStart = inside.search(/\s/);
            if (innerStart >= 0) {
                let innerEnd = innerStart;
                while (innerEnd < inside.length && /\s/.test(inside[innerEnd]!)) innerEnd += 1;
                return {
                    ok: true,
                    plan: { kind: 'deleteRange', from: from + innerStart, to: from + innerEnd, removesSpace: true },
                };
            }
            if (localFrom > 0 && /\s/.test(charAt(block, localFrom - 1))) {
                return {
                    ok: true,
                    plan: {
                        kind: 'deleteRange',
                        from: fromBlock.start + 1 + whitespaceStart(block, localFrom),
                        to: from,
                    },
                };
            }
            if (localTo < block.content.size && /\s/.test(charAt(block, localTo))) {
                return {
                    ok: true,
                    plan: { kind: 'deleteRange', from: to, to: fromBlock.start + 1 + whitespaceEnd(block, localTo) },
                };
            }
            return advisory('no-whitespace');
        }

        case 'insert': {
            const value = (mark.payload?.text ?? '').trim() || derive.text;
            if (!value) return advisory('no-replacement');
            const existing = block.textBetween(localTo, Math.min(localTo + value.length, block.content.size));
            if (existing === value) return advisory('already-there');
            return { ok: true, plan: { kind: 'insertText', from: to, to, text: value } };
        }

        case 'replace': {
            const replacement = mark.payload?.text?.trim();
            if (!replacement) return advisory('no-replacement');
            if (replacement === block.textBetween(localFrom, localTo)) return advisory('already-there');
            return { ok: true, plan: { kind: 'replaceRange', from, to, text: replacement } };
        }

        case 'transpose': {
            const swap = /^(\s*)(\S+)(\s+)(\S+)(\s*)$/.exec(block.textBetween(localFrom, localTo));
            if (!swap) return advisory('needs-two-words');
            const lead = swap[1]!;
            const word1Text = swap[2]!;
            const sep = swap[3]!;
            const word2Text = swap[4]!;
            const word1From = from + lead.length;
            const word1To = word1From + word1Text.length;
            const sepTo = word1To + sep.length;
            const word2To = sepTo + word2Text.length;
            return {
                ok: true,
                plan: {
                    kind: 'transposeRanges',
                    // Only the two words and their separator are rewritten; the leading/trailing
                    // whitespace the mark's own range may include never moves.
                    from: word1From,
                    to: word2To,
                    text: `${word2Text}${sep}${word1Text}`,
                    swap: {
                        word1: { from: word1From, to: word1To },
                        sep: { from: word1To, to: sepTo },
                        word2: { from: sepTo, to: word2To },
                    },
                },
            };
        }

        case 'split-block': {
            // Splitting at the end of a block would only add an empty paragraph, and a second accept
            // would add another: the paragraph already ends where the mark asks it to.
            if (localTo >= block.content.size) return advisory('already-there');
            return { ok: true, plan: { kind: 'splitBlock', from: to, to } };
        }

        case 'align': {
            // A block type that never declared a `textAlign` attribute (e.g. a code block) would
            // silently do nothing on `setNodeMarkup` below while still reporting success, so the
            // UI would say "applied" for an alignment mark that never actually changed anything.
            if (!block.type.spec.attrs || !('textAlign' in block.type.spec.attrs)) return advisory('no-block');
            return {
                ok: true,
                plan: { kind: 'setBlockAttr', from: fromBlock.start, to: fromBlock.start, align: derive.align },
            };
        }
    }
}

/**
 * Applies one text-operation mark as a single transaction, so the editor's own undo and redo cover
 * it exactly like typed text. Refusals leave the document byte-for-byte unchanged.
 */
export function applyTextMark(editor: Editor, mark: DocumentMark): ApplyTextMarkResult {
    const result = planTextOperation(editor.state.doc, mark);
    if (!result.ok) return result;

    const { plan } = result;
    const { tr } = editor.state;

    switch (plan.kind) {
        case 'deleteRange':
            tr.delete(plan.from, plan.to);
            break;
        case 'replaceRange':
            tr.insertText(plan.text ?? '', plan.from, plan.to);
            break;
        case 'transposeRanges': {
            // Replayed as each word's own slice rather than `plan.text` as plain text, so bold,
            // italic and any other inline mark travel with the word instead of being dropped.
            if (!plan.swap) {
                tr.insertText(plan.text ?? '', plan.from, plan.to);
                break;
            }
            const { word1, sep, word2 } = plan.swap;
            const doc = editor.state.doc;
            const combined = doc
                .slice(word2.from, word2.to)
                .content.append(doc.slice(sep.from, sep.to).content)
                .append(doc.slice(word1.from, word1.to).content);
            tr.replaceWith(plan.from, plan.to, combined);
            break;
        }
        case 'insertText':
            tr.insertText(plan.text ?? '', plan.from);
            break;
        case 'splitBlock':
            tr.split(plan.from);
            break;
        case 'setBlockAttr': {
            const block = editor.state.doc.nodeAt(plan.from);
            if (!block?.isTextblock) return advisory('no-block');
            tr.setNodeMarkup(plan.from, undefined, { ...block.attrs, textAlign: plan.align });
            break;
        }
    }

    const mapping = tr.mapping;
    editor.view.dispatch(tr);
    return { ...result, mapping };
}

/** What the panel says accepting this mark would do, or why it will not do anything. */
export function suggestionFor(doc: PMNode, mark: DocumentMark): MarkSuggestion | null {
    const derive = getSymbol(mark.symbolId).derive;
    if (!derive) return null;

    const result = planTextOperation(doc, mark);
    if (!result.ok) {
        if (result.reason !== 'advisory') return null;
        return { key: 'proofMarks.apply.advisory', reasonKey: ADVISORY_KEYS[result.advisory] };
    }

    const { plan } = result;
    const marked = doc.textBetween(mark.anchor.from, mark.anchor.to, ' ', ' ').trim();

    if (plan.kind === 'deleteRange') {
        if (derive.kind === 'closeup') {
            const block = textblockAt(doc, mark.anchor.from);
            return {
                key: 'proofMarks.apply.suggestion.closeup',
                values: {
                    text: block
                        ? contextAround(
                              block.node,
                              mark.anchor.from - block.start - 1,
                              mark.anchor.to - block.start - 1
                          )
                        : marked,
                },
            };
        }
        return {
            key: plan.removesSpace ? 'proofMarks.apply.suggestion.deleteWithSpace' : SUGGESTION_KEYS.deleteRange,
            values: { text: marked },
        };
    }

    if (plan.kind === 'transposeRanges') {
        const swap = /^(\s*)(\S+)(\s+)(\S+)(\s*)$/.exec(marked);
        return {
            key: SUGGESTION_KEYS.transposeRanges,
            values: { first: swap?.[2] ?? '', second: swap?.[4] ?? '' },
        };
    }

    if (plan.kind === 'setBlockAttr') {
        const direction = plan.align === 'left' ? 'Left' : plan.align === 'center' ? 'Center' : 'Right';
        return { key: `${SUGGESTION_KEYS.setBlockAttr}${direction}` };
    }

    return {
        key: SUGGESTION_KEYS[plan.kind],
        values:
            plan.kind === 'replaceRange'
                ? { text: marked, replacement: plan.text ?? '' }
                : plan.kind === 'insertText'
                  ? { text: plan.text ?? '' }
                  : undefined,
    };
}
