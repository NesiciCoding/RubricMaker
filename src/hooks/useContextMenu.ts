import { useCallback, useMemo, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';

export interface ContextMenuItem {
    key: string;
    label: string;
    icon?: ReactNode;
    onSelect: () => void;
    disabled?: boolean;
    danger?: boolean;
    /**
     * Marks the item as one choice of many: it renders a check mark when true and carries
     * `menuitemradio` semantics, so the current choice is announced instead of only coloured.
     * Leave undefined for plain actions.
     */
    checked?: boolean;
}

interface MenuState {
    open: boolean;
    point: { x: number; y: number } | null;
    items: ContextMenuItem[];
    label?: string;
    invoker: HTMLElement | null;
}

const TEXT_ENTRY = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Text-entry controls keep the browser's own menu — paste, spellcheck, Look up, dictation. A surface
 * whose editable control has no native menu to lose opts back in with `data-context-menu` on an
 * ancestor (the score sheet's cell inputs).
 */
export function keepsNativeMenu(target: EventTarget | null): boolean {
    const el = target instanceof Element ? target : null;
    const entry = el?.closest(TEXT_ENTRY) ?? null;
    return entry !== null && entry.closest('[data-context-menu]') === null;
}

/** Shift+F10 and the Menu key report 0,0 — anchor those to the element that had focus. */
export function contextMenuPoint(event: MouseEvent): { x: number; y: number } {
    if (event.clientX !== 0 || event.clientY !== 0) return { x: event.clientX, y: event.clientY };
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: rect.left, y: rect.bottom };
}

/**
 * Right-click state for one surface: `open` is an `onContextMenu` handler, `menuProps` renders the
 * menu once. Listening for `contextmenu` (never `mousedown`) is what makes Shift+F10 and the
 * keyboard Menu key work for free.
 */
export function useContextMenu() {
    const [state, setState] = useState<MenuState>({
        open: false,
        point: null,
        items: [],
        invoker: null,
    });

    const open = useCallback(
        (
            event: MouseEvent,
            items: ContextMenuItem[],
            label?: string,
            /**
             * The element focus should return to when the menu closes, when the click target is a
             * trigger that does not outlive the menu — the score sheet's ⋯ button, for instance.
             */
            invokerOverride?: HTMLElement | null
        ) => {
            if (!items.length || keepsNativeMenu(event.target)) return;
            event.preventDefault();
            const target = event.target instanceof Element ? event.target : null;
            const invoker =
                invokerOverride ??
                target?.closest<HTMLElement>('input, button, [tabindex]') ??
                (event.currentTarget as HTMLElement | null);
            setState({ open: true, point: contextMenuPoint(event), items, label, invoker });
        },
        []
    );

    const close = useCallback(() => setState((s) => (s.open ? { ...s, open: false } : s)), []);

    const anchorRef = useMemo<RefObject<HTMLElement | null>>(() => ({ current: state.invoker }), [state.invoker]);

    return {
        open,
        close,
        menuProps: {
            open: state.open,
            point: state.point,
            items: state.items,
            ariaLabel: state.label,
            onClose: close,
            anchorRef,
        },
    };
}
