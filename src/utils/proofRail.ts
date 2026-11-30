import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import type { DocumentMark } from '../types';

/**
 * Geometry for the margin rail, promoted unchanged from the Phase 0 spike. A mark's position is a
 * function of layout, font metrics, wrapping and zoom, so it is measured with `getClientRects()`
 * and never derived from its character offset.
 */

export interface TextRange {
    from: number;
    to: number;
}

/** Finds a plain-text needle inside the document and returns its absolute ProseMirror range. */
export function findTextRange(doc: PMNode, needle: string, occurrence = 0): TextRange | null {
    const blocks: { text: string; start: number }[] = [];
    doc.descendants((node, pos) => {
        if (node.isText && node.text) blocks.push({ text: node.text, start: pos });
        return true;
    });

    let seen = 0;
    for (const block of blocks) {
        let at = block.text.indexOf(needle);
        while (at !== -1) {
            if (seen === occurrence) return { from: block.start + at, to: block.start + at + needle.length };
            seen += 1;
            at = block.text.indexOf(needle, at + 1);
        }
    }
    return null;
}

/**
 * FNV-1a. Not a security hash: it only has to notice that the text under an anchor changed, which
 * is enough to drop a stale mark instead of drawing it over the wrong words.
 */
export function hashSnippet(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(36);
}

/** Why a stored anchor can no longer be drawn: it left the document, or the words under it changed. */
export type MarkAnchorState = 'anchored' | 'out-of-bounds' | 'text-changed';

/**
 * Validates a stored anchor before anything is drawn from it. Out-of-bounds and empty anchors are
 * refused the way `commentDecorationSpecs` refuses them; a mark whose `snippetHash` no longer
 * matches the text under it is refused too, because a mark drawn on the wrong words is worse than no
 * mark. (The snippet itself is not stored, so there is nothing to re-search for. Documents are
 * locked after submission, so a mismatch means the record was written against other content.)
 *
 * The distinction between "not anchored" and "not verified" is kept so the review surface can list
 * a stale mark with the reason instead of dropping it silently.
 */
export function markAnchorState(doc: PMNode, mark: Pick<DocumentMark, 'anchor' | 'snippetHash'>): MarkAnchorState {
    const { from, to } = mark.anchor;
    if (from < 0 || to > doc.content.size || from >= to) return 'out-of-bounds';
    if (mark.snippetHash) {
        const text = doc.textBetween(from, to, ' ', ' ');
        if (hashSnippet(text) !== mark.snippetHash) return 'text-changed';
    }
    return 'anchored';
}

/** The range to draw a mark on, or null when the anchor no longer matches this document. */
export function resolveMarkRange(doc: PMNode, mark: Pick<DocumentMark, 'anchor' | 'snippetHash'>): TextRange | null {
    return markAnchorState(doc, mark) === 'anchored' ? { from: mark.anchor.from, to: mark.anchor.to } : null;
}

export interface LineBox {
    /** Vertical centre of the range's first line box, in px from `origin.top`. */
    center: number;
    left: number;
    right: number;
    /** Number of distinct lines the range covers — a mark spanning lines needs a decision. */
    lines: number;
    /** Raw rect count, to show how noisy `getClientRects()` is at boundaries. */
    fragments: number;
}

/**
 * Fragments within this fraction of the line's own height are the same visual line. A superscript,
 * a footnote marker or a mixed-font span inside one otherwise-single-line range reports a `top` a
 * few px off from the rest of the line's fragments purely from font-metric/baseline differences,
 * even though nothing actually wrapped — exact equality (or integer rounding) over-counts those as
 * separate lines. A quarter of the line's own height comfortably absorbs that jitter while staying
 * well under a real line's pitch (lines are never packed tighter than their own height).
 */
const LINE_TOLERANCE_RATIO = 0.3;

/** Single-link clusters `tops` within `tolerance` of their neighbour and counts the clusters. */
function countVisualLines(tops: number[], tolerance: number): number {
    const sorted = [...tops].sort((a, b) => a - b);
    let count = 0;
    let previous: number | null = null;
    for (const top of sorted) {
        if (previous === null || top - previous > tolerance) count += 1;
        previous = top;
    }
    return count;
}

/** Measures where a document range actually sits relative to `origin`. */
export function firstLineBox(view: EditorView, range: TextRange, origin: DOMRect): LineBox | null {
    try {
        const start = view.domAtPos(range.from);
        const end = view.domAtPos(range.to);
        const domRange = document.createRange();
        domRange.setStart(start.node, start.offset);
        domRange.setEnd(end.node, end.offset);
        const rects = Array.from(domRange.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
        const first = rects[0];
        if (!first) return null;
        // `getClientRects()` can return more than one rect for a range that never wraps (inline
        // wrappers, boundary nodes), so "lines" is counted by distinct vertical positions, grouped
        // with a tolerance so sub-pixel/font-metric jitter within one visual line isn't miscounted.
        const lines = countVisualLines(
            rects.map((r) => r.top),
            Math.max(1, first.height * LINE_TOLERANCE_RATIO)
        );
        return {
            center: first.top - origin.top + first.height / 2,
            left: first.left - origin.left,
            right: first.right - origin.left,
            lines,
            fragments: rects.length,
        };
    } catch {
        // Range construction throws if a position resolved into a node it cannot address.
        return null;
    }
}

export interface RailTarget {
    id: string;
    /** Where the mark's line actually is, in rail-local px. */
    center: number;
    /** Distinct lines the anchored range covers; anything above 1 anchors to its first line. */
    lines?: number;
}

export interface RailOptions {
    chipHeight: number;
    gap: number;
    minTop: number;
    maxTop: number;
}

export interface RailSlot {
    id: string;
    center: number;
    top: number;
    /** How far the chip was pushed down from its own line to avoid the chip above it. */
    drift: number;
    stacked: boolean;
    /** True when the chip had to be clamped at the bottom and no longer fits cleanly. */
    overflow: boolean;
}

/**
 * Collision stacking, kept pure so it can be reasoned about and checked without a browser.
 * Chips keep document order, sit at their line when there is room, and are pushed down by
 * `chipHeight + gap` when the line above already has a chip.
 */
export function stackRail(targets: RailTarget[], options: RailOptions): RailSlot[] {
    const ordered = [...targets].sort((a, b) => a.center - b.center || a.id.localeCompare(b.id));
    const slots: RailSlot[] = [];
    let previousBottom = Number.NEGATIVE_INFINITY;

    for (const target of ordered) {
        const desired = target.center - options.chipHeight / 2;
        const pushed = Math.max(desired, previousBottom + options.gap, options.minTop);
        const top = Math.min(pushed, options.maxTop);
        slots.push({
            id: target.id,
            center: target.center,
            top,
            drift: top - desired,
            stacked: top - desired > 0.5,
            overflow: top < pushed - 0.5,
        });
        previousBottom = top + options.chipHeight;
    }

    return slots;
}

export interface LineGroup {
    /** 1-based line index in the rail, top to bottom. */
    line: number;
    ids: string[];
    /** The group's line position, taken from its first mark. */
    center: number;
}

/**
 * Folds marks that sit on the same visual line into one rail entry. `tolerance` is in rail px; a
 * line-height of 28 px means anything within a few px is the same line even when the words differ
 * in font size.
 */
export function groupByLine(targets: RailTarget[], tolerance = 8): LineGroup[] {
    const sorted = [...targets].sort((a, b) => a.center - b.center || a.id.localeCompare(b.id));
    const groups: LineGroup[] = [];

    for (const target of sorted) {
        const last = groups[groups.length - 1];
        if (last && Math.abs(target.center - last.center) <= tolerance) {
            last.ids.push(target.id);
        } else {
            groups.push({ line: groups.length + 1, ids: [target.id], center: target.center });
        }
    }

    return groups;
}

/** True when any two chips overlap, which stacking must never allow. */
export function hasOverlap(slots: RailSlot[], chipHeight: number, gap: number): boolean {
    const ordered = [...slots].sort((a, b) => a.top - b.top);
    for (let i = 1; i < ordered.length; i += 1) {
        const previous = ordered[i - 1];
        const current = ordered[i];
        if (previous && current && current.top < previous.top + chipHeight + gap - 0.01) return true;
    }
    return false;
}

export interface RailRow extends RailSlot {
    /** 1-based visual line, top to bottom. */
    line: number;
    ids: string[];
    /** True when any mark in the group spans more than one line. */
    multiLine: boolean;
}

/** Group → stack → one row per line, the exact pipeline Phase 0 measured. */
export function planRail(targets: RailTarget[], options: RailOptions, tolerance = 8): RailRow[] {
    const groups = groupByLine(targets, tolerance);
    const byLine = new Map(groups.map((group) => [group.line, group]));
    const byId = new Map(targets.map((target) => [target.id, target]));

    return stackRail(
        groups.map((group) => ({ id: String(group.line), center: group.center })),
        options
    ).map((slot) => {
        const group = byLine.get(Number(slot.id));
        const ids = group?.ids ?? [];
        return {
            ...slot,
            line: group?.line ?? 0,
            ids,
            multiLine: ids.some((id) => (byId.get(id)?.lines ?? 1) > 1),
        };
    });
}

/** Below this page width the reveal panel becomes a bottom sheet rather than a side panel. */
export const PANEL_SHEET_MAX_WIDTH = 640;

/**
 * Below this container width the margin rail stops being drawn and the marks are listed below the
 * text instead: a chip column that eats the only readable column is worse than a list.
 */
export const COMPACT_RAIL_MAX_WIDTH = 900;

/** The A4 page box the review surface paints (`EssayEditor`'s page `minHeight`). It grows with content. */
export const A4_PAGE_HEIGHT = 1123;

/** Phase 0's line pitch: a 20 px chip plus a 4 px gap under one 28 px line. */
export const RAIL_LINE_PITCH = 28;

/**
 * Sheets are counted with a tolerance so a sub-pixel overhang (rounding, a border) never reports a
 * second sheet, which would drop a whole document into the list for no reason.
 */
export const SHEET_COUNT_TOLERANCE = 2;

/**
 * How many A4 sheets the measured content box spans. A `sheetHeight` of 0 means "not a paged
 * surface" - the compact editor column - which is always one page.
 */
export function countSheets(contentHeight: number, sheetHeight = A4_PAGE_HEIGHT): number {
    if (!Number.isFinite(contentHeight) || contentHeight <= 0 || sheetHeight <= 0) return 1;
    return Math.max(1, Math.ceil((contentHeight - SHEET_COUNT_TOLERANCE) / sheetHeight));
}

/** Whole chip rows a rail of this height can hold, at the measured line pitch. */
export function railLineCapacity(railHeight: number): number {
    if (!Number.isFinite(railHeight) || railHeight <= 0) return 0;
    return Math.floor(railHeight / RAIL_LINE_PITCH);
}

/**
 * Whether the marks belong below the text rather than in the margin. `pageMode` is `null` before the
 * editor has reported, in which case only the width can decide.
 *
 * A document spanning more than one sheet is listed too: the rail is measured against the page box,
 * which grows with content, so chips on a third sheet would sit thousands of pixels below a rail
 * container sized for one. The row-count guard is belt-and-braces - one chip per line already keeps
 * rows under the capacity - but a future stacking change should surface as a list rather than as
 * overlapping chips. `availableLines` of 0 means "not measured yet", which must not decide.
 */
export function shouldUseCompactRail({
    width,
    pageMode,
    hasMarks,
    sheetCount = 1,
    rowCount = 0,
    availableLines = 0,
}: {
    width: number;
    pageMode: boolean | null;
    hasMarks: boolean;
    sheetCount?: number;
    rowCount?: number;
    availableLines?: number;
}): boolean {
    if (!hasMarks) return false;
    if (sheetCount > 1) return true;
    if (availableLines > 0 && rowCount > availableLines) return true;
    return pageMode === false || (width > 0 && width < COMPACT_RAIL_MAX_WIDTH);
}

export interface PanelAnchor {
    top: number;
    left: number;
    width: number;
    height: number;
}

export interface PanelSize {
    width: number;
    height: number;
}

export interface PanelBounds {
    top: number;
    left: number;
    right: number;
    bottom: number;
    width: number;
}

export interface PanelPlacement {
    /** `right`/`left` is the side of the chip the panel sits on; `sheet` spans the page bottom. */
    side: 'right' | 'left' | 'sheet';
    left: number;
    top: number;
    width: number;
}

/**
 * Places the reveal panel: right of the chip, flipped left when the page edge is in the way, clamped
 * inside the page vertically, and as a full-width bottom sheet on a narrow page.
 *
 * All coordinates are rail-local px, exactly like the chips; `bounds` is the page in the same space.
 */
export function placePanel(
    anchor: PanelAnchor,
    panel: PanelSize,
    bounds: PanelBounds,
    options: { gap?: number; margin?: number } = {}
): PanelPlacement {
    const gap = options.gap ?? 8;
    const margin = options.margin ?? 8;
    const minTop = bounds.top + margin;
    const maxTop = Math.max(minTop, bounds.bottom - margin - panel.height);
    const top = Math.min(Math.max(anchor.top, minTop), maxTop);

    if (bounds.width < PANEL_SHEET_MAX_WIDTH) {
        // A bottom sheet pins to the bottom of the page regardless of where the mark sits —
        // using the same anchor-relative clamp as the side panel left it floating beside the
        // mark instead, which defeats the point of converting to a sheet.
        return {
            side: 'sheet',
            left: bounds.left + margin,
            top: maxTop,
            width: Math.max(0, bounds.width - margin * 2),
        };
    }

    const rightLeft = anchor.left + anchor.width + gap;
    if (rightLeft + panel.width <= bounds.right - margin) {
        return { side: 'right', left: rightLeft, top, width: panel.width };
    }

    const flipped = anchor.left - gap - panel.width;
    return { side: 'left', left: Math.max(bounds.left + margin, flipped), top, width: panel.width };
}
