import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import type { DocumentMark } from '../../types';
import { getSymbol } from '../../data/proofMarks';
import MarkGlyph from './MarkGlyph';
import type { ProofRailRow } from './useProofRail';
import { placePanel, type PanelAnchor, type PanelBounds, type PanelPlacement } from '../../utils/proofRail';

const ESTIMATED_WIDTH = 260;

export interface ProofMarkPopoverProps {
    row: ProofRailRow;
    /** The chip the panel opens from, in rail-local px. */
    anchor: PanelAnchor;
    /** The page, in rail-local px — the panel may not leave it. */
    bounds: PanelBounds;
    dir: 'ltr' | 'rtl';
    titleId: string;
    /** Text currently under a mark's anchor, read from the editor; null when it no longer resolves. */
    snippetFor?: (mark: DocumentMark) => string | null;
    /**
     * `restoreFocus` is false when the dismissal already moved focus somewhere else (outside
     * click, or Tab carrying focus past the panel) — forcing it back to the chip in that case
     * would fight the interaction that just happened, trapping a keyboard user who tabbed
     * forward instead of letting them continue. It defaults to true (Escape, the Close button).
     */
    onClose: (options?: { restoreFocus?: boolean }) => void;
    /**
     * Resolves the chip that opened this panel, given `triggerId`. It sits outside
     * `Dialog.Content`, so Radix's own outside-dismiss would otherwise fire on the chip's
     * `pointerdown` and close the panel a beat before the chip's `click` handler runs its own
     * open/close toggle — on a chip that's already open, that reopens the panel the toggle just
     * tried to close. Radix's documented fix is to ignore an outside interaction that targets
     * the trigger, and let the trigger's own click handler decide.
     *
     * A function rather than the element itself: the element lives in a ref map one level up, and
     * resolving it here (inside an event handler, never during render) keeps this component from
     * reading that ref as part of its own render output.
     */
    getTrigger?: (id: string) => HTMLElement | null;
    triggerId?: string;
}

/**
 * The marks on one rail line, opened from a chip. A Radix dialog with the line as its accessible
 * name and a list of instructions (symbol, what the teacher means, and the word as written → the
 * replacement).
 *
 * Radix owns the ARIA, Escape and outside-click handling, so the panel is one of the shared dialog
 * primitives rather than another hand-rolled overlay. Being non-modal, focus is not trapped inside
 * it — Tab carries a keyboard user past it like any other popover, and that is left to happen; only
 * Escape and Close return focus to the chip, since those are the only paths that don't already put
 * it somewhere the user chose. A click anywhere else on the page dismisses it too, like the menus it
 * sits beside. It renders in the rail rather than through a portal, because its placement is
 * measured in the rail's coordinate space.
 *
 * Nothing here writes to the document: the panel only reads the anchor's text, so the essay HTML
 * stays free of marks.
 */
export default function ProofMarkPopover({
    row,
    anchor,
    bounds,
    dir,
    titleId,
    snippetFor,
    onClose,
    getTrigger,
    triggerId,
}: ProofMarkPopoverProps) {
    const { t } = useTranslation();
    const panelRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    // Set by an outside pointerdown or a focus that lands outside the panel (Tab carrying focus
    // past the Close button) — either way the browser already put focus somewhere on its own, so
    // the close that follows must not override it.
    const outsideInteractionRef = useRef(false);
    const [placement, setPlacement] = useState<PanelPlacement>(() =>
        placePanel(anchor, { width: ESTIMATED_WIDTH, height: 0 }, bounds)
    );

    // Measure once the panel exists: its height decides how far up the page it can sit.
    useLayoutEffect(() => {
        const panel = panelRef.current;
        if (!panel) return;
        setPlacement(
            placePanel(anchor, { width: panel.offsetWidth || ESTIMATED_WIDTH, height: panel.offsetHeight }, bounds)
        );
    }, [anchor, bounds]);

    useEffect(() => {
        closeRef.current?.focus();
    }, []);

    return (
        <Dialog.Root
            open
            modal={false}
            onOpenChange={(open) => {
                if (open) return;
                onClose(outsideInteractionRef.current ? { restoreFocus: false } : undefined);
            }}
        >
            <Dialog.Content
                ref={panelRef}
                aria-labelledby={titleId}
                data-testid="proof-mark-panel"
                data-side={placement.side}
                onClick={(event) => event.stopPropagation()}
                onPointerDownOutside={(event) => {
                    const trigger = triggerId !== undefined ? getTrigger?.(triggerId) : null;
                    if (trigger && event.target instanceof Node && trigger.contains(event.target)) {
                        // The chip's own click handles the toggle; don't let Radix's
                        // outside-dismiss race it (see the `getTrigger` prop doc above).
                        event.preventDefault();
                        return;
                    }
                    outsideInteractionRef.current = true;
                }}
                onFocusOutside={() => {
                    outsideInteractionRef.current = true;
                }}
                style={{
                    position: 'absolute',
                    top: placement.top,
                    left: placement.left,
                    width: placement.width,
                    // A long note or a line with many marks can grow past the page; cap it to the
                    // viewport (minus a margin) and let it scroll internally, the way other panels
                    // in the app (e.g. DropdownMenu, the question/test modals) cap their height.
                    maxHeight: 'calc(100vh - 32px)',
                    overflowY: 'auto',
                    zIndex: 6,
                    pointerEvents: 'auto',
                    background: '#ffffff',
                    color: '#2a261f',
                    border: '1px solid rgba(42, 38, 31, 0.18)',
                    borderRadius: 6,
                    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
                    padding: '10px 12px',
                    fontFamily: 'Inter, system-ui, sans-serif',
                    fontSize: 12,
                    lineHeight: 1.4,
                }}
            >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 6 }}>
                    <Dialog.Title asChild>
                        <h3 id={titleId} style={{ margin: 0, fontSize: 12, fontWeight: 600, flex: 1 }}>
                            {t('proofMarks.panel.title', { count: row.marks.length, line: row.line })}
                        </h3>
                    </Dialog.Title>
                    <button
                        ref={closeRef}
                        type="button"
                        onClick={() => onClose()}
                        aria-label={t('proofMarks.panel.close')}
                        title={t('proofMarks.panel.close')}
                        style={{
                            border: 'none',
                            background: 'transparent',
                            cursor: 'pointer',
                            fontSize: 14,
                            lineHeight: 1,
                            padding: 2,
                            color: 'inherit',
                        }}
                    >
                        ×
                    </button>
                </div>

                <ul aria-label={t('proofMarks.panel.listLabel')} style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                    {row.marks.map((mark) => {
                        const symbol = getSymbol(mark.symbolId);
                        const instruction = t(symbol.labelKey);
                        const current = snippetFor?.(mark) ?? null;
                        const replacement = mark.payload?.text ?? null;
                        return (
                            <li
                                key={mark.id}
                                data-mark-id={mark.id}
                                style={{ display: 'flex', alignItems: 'flex-start', gap: 6, padding: '4px 0' }}
                            >
                                <span
                                    aria-hidden="true"
                                    style={{
                                        display: 'inline-flex',
                                        marginTop: 1,
                                        color: 'var(--page-mark-ink, #991b1b)',
                                    }}
                                >
                                    <MarkGlyph id={symbol.glyph} dir={dir} size={14} />
                                </span>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                    <span style={{ fontFamily: 'monospace' }}>{symbol.glyph}</span>
                                    {' — '}
                                    {instruction}
                                    {(current || replacement) && (
                                        <span style={{ display: 'block', fontFamily: 'Georgia, serif' }}>
                                            {current}
                                            {current && replacement ? ' → ' : ''}
                                            {replacement}
                                        </span>
                                    )}
                                    {mark.note && (
                                        <span style={{ display: 'block', fontStyle: 'italic' }}>{mark.note}</span>
                                    )}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            </Dialog.Content>
        </Dialog.Root>
    );
}
